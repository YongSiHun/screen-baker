import {
  currentInvitation,
  copyInvitation,
  writeRoomLink,
  clearRoomLink,
  unlockToken,
} from '../data/invitation';
import {
  applyChanges,
  difference,
  renderDocument,
  validateDocument,
} from '../protocol';
import type {
  Change,
  DocumentState,
  Participant,
  RoomLink,
  ServerMessage,
} from '../protocol';
import type { Transport, TransportFactory } from '../types/transport';
import { transportFactory } from '../data/transport';
import {
  readOwnership,
  removeOwnership,
  saveOwnership,
} from '../data/ownership';
import { captureDocument, restoreDocument } from './document';
import type { CollaborationState, CollaborationPorts } from '../types/state';
import { initialCollaborationState } from '../types/state';

import type { DesignSession } from '../../design-editor/services/session';
import { parseHtml } from '../../design-editor/services/security';
export class CollaborationSession {
  readonly clientId = crypto.randomUUID();
  private factory: TransportFactory | null = null;
  private transport: Transport | null = null;
  private room: RoomLink | null = null;
  private ownerToken = '';
  private authoritative: DocumentState = {};
  private visible: DocumentState = {};
  private queued: Change[] = [];
  private pending = new Map<string, Change[]>();
  private retry = 0;
  private stopped = false;
  private applying = false;
  private timer?: ReturnType<typeof setTimeout>;
  private reconnectTimer?: ReturnType<typeof setTimeout>;
  private connectionTimer?: ReturnType<typeof setTimeout>;
  private presenceTimer?: ReturnType<typeof setTimeout>;
  private state = initialCollaborationState();
  private heartbeat?: ReturnType<typeof setInterval>;
  private lastMessage = Date.now();
  private latestPresence: {
    cursor: Participant['cursor'];
    selected: string[];
  } = { cursor: null, selected: [] };
  /** 필요한 포트와 자원을 연결한다. */
  constructor(
    private session: DesignSession,
    private setSource: (source: string) => void,
    private ports: CollaborationPorts,
  ) {
    session.canEdit = () =>
      !session.collaboration || this.state.status === 'connected';
    session.onChange = (final) => this.changed(final);
    session.hasUnconfirmedChanges = () => this.state.pending;
  }
  /** 협업 상태 변경을 UI 포트에 전달한다. */
  private update(patch: Partial<CollaborationState>) {
    this.state = { ...this.state, ...patch };
    this.ports.onState(patch);
  }
  /** 현재 편집 상태로 공유 세션을 생성한다. */
  private invitationPassword = '';
  async create(password = this.invitationPassword) {
    this.invitationPassword = password;
    const document = this.session.document;

    const documentMissing = !document;

    if (documentMissing) {
      return;
    }

    this.session.collaboration = true;
    this.update({ status: 'connecting', error: '' });

    try {
      this.prepareSheet(document);
      this.factory = await transportFactory();
      const created = await this.factory.create({
        protocol: 1,
        filename: this.session.filename,
        document: captureDocument(document),
      });
      this.ownerToken = created.ownerToken;
      this.room = { roomId: created.roomId, token: created.token };
      saveOwnership(this.room.roomId, this.ownerToken);
      await this.setLink(this.room, password);
      this.invitationPassword = '';
      this.connect();
    } catch (error) {
      this.fail((error as Error).message);
    }
  }
  /** 동시 첫 편집에 사용할 공통 CSS 계층을 준비한다. */
  private prepareSheet(document: Document) {
    document.documentElement.setAttribute('data-sb-collaboration', '');
    const exists = document.querySelector('style[data-sb-edits]');
    exists?.setAttribute('data-sb-node', 'sb-collaboration-edits');

    if (exists) {
      return;
    }

    const style = document.createElement('style');
    style.setAttribute('data-sb-edits', '');
    style.setAttribute('data-sb-node', 'sb-collaboration-edits');
    style.textContent = '@layer baker-collaboration {}';
    document.head.insertBefore(style, document.head.querySelector('style'));
  }
  /** 공유 토큰을 확인하고 협업에 참여한다. */
  async joinProtected(roomId: string, locked: string, password: string) {
    const token = await unlockToken(locked, password);
    await this.join({ roomId, token });
  }
  cancelInvitation() {
    clearRoomLink();
  }
  async join(room: RoomLink) {
    this.room = room;
    this.ownerToken = readOwnership(room.roomId);
    this.session.collaboration = true;
    this.update({ room, status: 'connecting', error: '' });

    try {
      this.factory = await transportFactory();
      this.connect();
    } catch (error) {
      this.fail((error as Error).message);
    }
  }
  /** 현재 URL에 방 식별자와 비밀 토큰을 반영한다. */
  private async setLink(room: RoomLink, password: string) {
    await writeRoomLink(room, password);
    this.update({ room });
  }
  /** 공유방의 통신 연결을 시작한다. */
  private connect() {
    const connectionUnavailable = this.stopped || !this.room || !this.factory;

    if (connectionUnavailable) {
      return;
    }

    this.transport?.close();
    this.transport = this.factory!.connect(
      this.room!,
      this.clientId,
      (message) => this.receive(message),
      () => this.disconnected(),
    );
    this.connectionTimer = setTimeout(() => this.disconnected(), 12000);
  }
  /** 서버 메시지 처리 오류를 연결 상태로 알린다. */
  private receive(message: ServerMessage) {
    const disposed = this.stopped;

    if (disposed) {
      return;
    }

    try {
      this.handle(message);
    } catch {
      this.fail(
        '서버의 편집 데이터를 검증하지 못했습니다. 다시 연결해 주세요.',
      );
    }
  }
  /** 서버 메시지 종류에 맞는 처리를 선택한다. */
  private handle(message: ServerMessage) {
    this.lastMessage = Date.now();
    switch (message.type) {
      case 'pong':
        return;
      case 'ended':
        this.sharingEnded();

        return;
      case 'ack':
        this.pending.delete(message.mutationId);
        this.publishPending();

        return;
      case 'snapshot':
        this.snapshot(message);

        return;
      case 'commit':
        this.commit(message);

        return;
      case 'participants':
        this.update({ participants: message.participants });

        return;
      case 'error':
        this.fail(message.message);

        return;
    }
  }
  /** 미확정 변경의 존재를 UI에 알린다. */
  private publishPending() {
    this.update({ pending: this.pending.size > 0 || this.queued.length > 0 });
  }
  /** 로컬 변경을 전송할 수 있는지 확인한다. */
  private canPublish() {
    return (
      this.session.collaboration &&
      !this.applying &&
      this.session.canEdit() &&
      this.session.document
    );
  }
  /** 최신 서버 상태를 적용하고 편집 잠금을 해제한다. */
  private snapshot(message: Extract<ServerMessage, { type: 'snapshot' }>) {
    validateDocument(message.document);
    clearTimeout(this.connectionTimer);
    this.retry = 0;
    clearInterval(this.heartbeat);
    this.heartbeat = setInterval(() => this.ping(), 15000);
    this.authoritative = message.document;
    this.queued = [];
    this.pending.clear();
    this.session.filename = message.filename;
    this.apply(message.document);
    this.update({
      status: 'connected',
      error: '',
      participants: message.participants,
      pending: false,
      version: message.version,
    });
  }
  /** 서버 순서대로 확정 변경과 대기 변경을 합친다. */
  private commit(message: Extract<ServerMessage, { type: 'commit' }>) {
    const version = this.state.version;

    const alreadyApplied = message.version <= version;

    if (alreadyApplied) {
      return;
    }

    const versionGap = message.version !== version + 1;

    if (versionGap) {
      this.disconnected();

      return;
    }

    this.authoritative = applyChanges(this.authoritative, message.changes);

    const ownCommit = message.clientId === this.clientId;

    if (ownCommit) {
      this.pending.delete(message.mutationId);
    }

    const changes = [...this.pending.values()].flat().concat(this.queued);
    const visible = applyChanges(this.authoritative, changes);
    const modified = difference(this.visible, visible).length > 0;

    if (modified) {
      this.apply(visible);
    }

    this.update({
      version: message.version,
      pending: this.pending.size > 0 || this.queued.length > 0,
    });
  }
  /** 원격 상태를 재전송 없이 문서에 적용한다. */
  private apply(state: DocumentState) {
    this.applying = true;

    try {
      const attached = this.session.document;

      if (attached) {
        restoreDocument(this.session, state);
      } else {
        const source = parseHtml(renderDocument(state), true).html;
        this.session.source = source;
        this.session.original = source;
        this.setSource(source);
      }

      this.visible = state;
      this.session.checkpoint = null;
    } finally {
      this.applying = false;
    }
  }
  /** 로컬 변경을 모으고 최종 변경을 즉시 전송한다. */
  private changed(final: boolean) {
    const allowed = this.canPublish();

    const publishingDisabled = !allowed;

    if (publishingDisabled) {
      return;
    }

    this.prepareSheet(this.session.document!);
    const next = captureDocument(this.session.document!);
    this.queued.push(...difference(this.visible, next));
    this.visible = next;
    this.update({ pending: this.queued.length > 0 || this.pending.size > 0 });

    if (final) {
      this.flush();

      return;
    }

    const flushNotScheduled = !this.timer;

    if (flushNotScheduled) {
      this.timer = setTimeout(() => this.flush(), 75);
    }
  }
  /** 대기 중인 필드 변경을 서버로 전송한다. */
  flush() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const ready = this.queued.length > 0 && this.state.status === 'connected';

    const flushUnavailable = !ready;

    if (flushUnavailable) {
      return;
    }

    const changes = this.queued;
    this.queued = [];
    const mutationId = crypto.randomUUID();
    this.pending.set(mutationId, changes);

    try {
      this.transport?.send({
        type: 'edit',
        mutationId,
        baseVersion: this.state.version,
        changes,
      });
    } catch {
      this.disconnected();
    }
  }
  /** 커서와 선택의 최신 값을 제한된 빈도로 전송한다. */
  presence(cursor: Participant['cursor'], selected = this.ports.selected()) {
    this.latestPresence = { cursor, selected };
    const presenceScheduled = this.presenceTimer;

    if (presenceScheduled) {
      return;
    }

    this.presenceTimer = setTimeout(() => {
      this.presenceTimer = undefined;
      const connected = this.state.status === 'connected';

      if (connected) {
        this.transport?.send({ type: 'presence', ...this.latestPresence });
      }
    }, 50);
  }
  /** 연결 생존 여부를 확인하고 필요하면 복구한다. */
  private ping() {
    const stale = Date.now() - this.lastMessage > 45000;

    if (stale) {
      this.disconnected();

      return;
    }

    try {
      this.transport?.send({ type: 'ping' });
    } catch {
      this.disconnected();
    }
  }
  /** 편집을 잠그고 지수 백오프로 재연결한다. */
  private disconnected() {
    const retryUnavailable = this.stopped || this.reconnectTimer;

    if (retryUnavailable) {
      return;
    }

    this.transport?.close();
    this.transport = null;
    clearInterval(this.heartbeat);
    clearTimeout(this.connectionTimer);
    clearTimeout(this.timer);
    this.timer = undefined;
    this.update({
      status: 'reconnecting',
      participants: [],
      error:
        '연결이 끊겨 편집을 일시 중지했습니다. 재연결 시 서버의 최신 상태를 불러옵니다. 미확정 변경은 복구되지 않을 수 있습니다.',
    });
    const delay =
      Math.min(30000, 500 * 2 ** this.retry++) + Math.random() * 400;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = undefined;
      this.connect();
    }, delay);
  }
  /** 연결 자원을 해제하고 실패 원인을 알린다. */
  private fail(error: string) {
    this.clearConnection();
    this.update({ status: 'failed', error });
  }
  /** 실패한 생성 또는 연결을 다시 시도한다. */
  retryConnection() {
    this.retry = 0;
    const creating = !this.room;

    if (creating) {
      void this.create();

      return;
    }

    this.update({ status: 'connecting', error: '' });
    this.connect();
  }
  /** 현재 세션의 전체 초대 URL을 제공한다. */
  invitationUrl() {
    return currentInvitation();
  }
  /** 현재 세션의 전체 초대 URL을 복사한다. */
  copyInvitation() {
    return copyInvitation();
  }
  /** 현재 탭이 공유 종료 권한을 갖는지 확인한다. */
  canEnd() {
    return Boolean(this.room && this.ownerToken && this.factory);
  }
  /** 서버 삭제 성공 후에만 단독 편집으로 돌아간다. */
  async end() {
    const unavailable = !this.room || !this.ownerToken || !this.factory;

    if (unavailable) {
      throw new Error('공유를 만든 사람만 종료할 수 있습니다.');
    }

    const room = this.room!;
    await this.factory!.end(room, this.ownerToken);
    removeOwnership(room.roomId);
    this.sharingEnded();
  }
  /** 서버의 종료 알림을 처리하고 현재 화면은 단독 편집으로 보존한다. */
  private sharingEnded() {
    const roomId = this.room?.roomId;

    if (roomId) {
      removeOwnership(roomId);
    }

    this.leave();
    this.update({
      error:
        '공유가 종료되어 서버 데이터와 초대 링크가 삭제되었습니다. 현재 화면은 단독으로 계속 편집할 수 있습니다.',
    });
  }
  /** 공유 URL을 제거하고 단독 편집으로 돌아간다. */
  leave() {
    this.clearConnection();
    this.room = null;
    this.ownerToken = '';
    this.queued = [];
    this.pending.clear();
    this.session.collaboration = false;
    this.session.canEdit = () =>
      !this.session.collaboration || this.state.status === 'connected';
    this.session.onChange = (final) => this.changed(final);

    clearRoomLink();
    this.update({
      status: 'idle',
      room: null,
      participants: [],
      error: '',
      pending: false,
    });
    this.ports.refresh();
  }
  /** 페이지 종료 시 협업 자원을 해제한다. */
  dispose() {
    this.stopped = true;

    this.clearConnection();
  }
  /** 타이머와 통신 연결을 안전하게 정리한다. */
  private clearConnection() {
    clearInterval(this.heartbeat);
    clearTimeout(this.timer);
    clearTimeout(this.reconnectTimer);
    clearTimeout(this.connectionTimer);
    clearTimeout(this.presenceTimer);
    this.transport?.close();
    this.reconnectTimer = undefined;
    this.timer = undefined;
  }
}
