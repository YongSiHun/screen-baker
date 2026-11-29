import type { TransportFactory } from '../types/transport';
import type {
  CreateRoom,
  RoomLink,
  Participant,
  ServerMessage,
  DocumentState,
  ClientMessage,
} from '../protocol';
import {
  applyChanges,
  difference,
  participant,
  validateChanges,
  validateDocument,
} from '../protocol';
// Development only. IndexedDB acts as the authoritative room, serialized by Web Locks.
// BroadcastChannel carries committed data across tabs; no project autosave in standalone mode.
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const request = indexedDB.open('screen-baker-collaboration-mock', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('rooms');
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
type MockRoom = {
  token: string;
  ownerToken: string;
  filename: string;
  document: DocumentState;
  version: number;
  receipts?: string[];
};
/** Mock 방 상태를 IndexedDB에서 읽거나 쓴다. */
async function roomData(id: string, value?: MockRoom): Promise<MockRoom> {
  const db = await database;

  return new Promise((resolve, reject) => {
    const tx = db.transaction('rooms', value ? 'readwrite' : 'readonly');
    const store = tx.objectStore('rooms');
    const request = value ? store.put(value, id) : store.get(id);
    tx.oncomplete = () => resolve(value || request.result);
    tx.onerror = () => reject(tx.error);
  });
}

export const mockTransport: TransportFactory = {
  /** 현재 편집 상태로 공유 세션을 생성한다. */
  async create(body: CreateRoom) {
    validateDocument(body.document);
    const room = {
      roomId: crypto.randomUUID(),
      token: crypto.randomUUID() + crypto.randomUUID(),
      ownerToken: [...crypto.getRandomValues(new Uint8Array(32))]
        .map((b) => b.toString(16).padStart(2, '0'))
        .join(''),
    };
    await roomData(room.roomId, {
      token: room.token,
      ownerToken: room.ownerToken,
      filename: body.filename,
      document: body.document,
      version: 0,
    });

    return room;
  },
  /** 개발 모드에서도 생성자만 저장 데이터를 삭제할 수 있다. */
  async end(room, ownerToken) {
    await navigator.locks.request('sb-room-' + room.roomId, async () => {
      const data = await roomData(room.roomId);
      const denied = !data || data.ownerToken !== ownerToken;

      if (denied) {
        throw new Error('공유를 만든 사람만 종료할 수 있습니다.');
      }

      const db = await database;
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction('rooms', 'readwrite');
        tx.objectStore('rooms').delete(room.roomId);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      const channel = new BroadcastChannel('screen-baker-room-' + room.roomId);
      channel.postMessage({ message: { type: 'ended' } });
      channel.close();
    });
  },
  /** 공유방의 통신 연결을 시작한다. */
  connect(room, clientId, receive, disconnected) {
    return new MockConnection(room, clientId, receive, disconnected);
  },
};
class MockConnection {
  channel: BroadcastChannel;
  peers = new Map<string, { person: Participant; seen: number }>();
  timer: ReturnType<typeof setInterval>;
  closed = false;
  person: Participant;
  /** 필요한 포트와 자원을 연결한다. */
  constructor(
    private room: RoomLink,
    clientId: string,
    private receive: (m: ServerMessage) => void,
    private disconnected: () => void,
  ) {
    this.person = participant(clientId);
    this.channel = new BroadcastChannel('screen-baker-room-' + room.roomId);
    this.channel.onmessage = ({ data }) => this.incoming(data);
    this.timer = setInterval(() => this.announce(), 2000);
    void this.start();
  }
  /** Mock 방을 검증하고 최신 상태를 전달한다. */
  async start() {
    const data = await roomData(this.room.roomId);

    const connectionClosed = this.closed;

    if (connectionClosed) {
      return;
    }

    const invalid = !data || data.token !== this.room.token;

    if (invalid) {
      this.receive({
        type: 'error',
        code: 'ROOM_NOT_FOUND',
        message: '편집방이 없거나 공유 링크가 올바르지 않습니다.',
      });

      return;
    }

    this.receive({
      type: 'snapshot',
      filename: data.filename,
      document: data.document,
      version: data.version,
      participants: [this.person],
    });
    this.announce();
  }
  /** 탭에서 받은 확정 변경과 접속 정보를 분기한다. */
  incoming(data: {
    message?: ServerMessage;
    person?: Participant;
    leave?: string;
  }) {
    const hasMessage = data.message;

    if (hasMessage) {
      this.receive(data.message!);

      return;
    }

    const hasParticipant = data.person;

    if (hasParticipant) {
      this.peers.set(data.person!.id, {
        person: data.person!,
        seen: Date.now(),
      });
    }

    const hasDeparture = data.leave;

    if (hasDeparture) {
      this.peers.delete(data.leave!);
    }

    this.publish();
  }
  /** 활성 참여자 목록을 UI에 전달한다. */
  publish() {
    const participants = [
      this.person,
      ...[...this.peers.values()]
        .filter((peer) => Date.now() - peer.seen < 6500)
        .map((peer) => peer.person),
    ];
    const used: string[] = [];
    participants
      .sort((a, b) => a.id.localeCompare(b.id))
      .forEach((person) => {
        person.color = participant(person.id, used).color;
        used.push(person.color);
      });
    this.receive({ type: 'participants', participants });
  }
  /** 현재 참여자의 접속 정보를 다른 탭에 알린다. */
  announce() {
    this.channel.postMessage({ person: this.person });
    this.publish();
  }
  /** 연결된 통신 경로로 메시지를 전송한다. */
  send(message: ClientMessage) {
    const heartbeat = message.type === 'ping';

    if (heartbeat) {
      this.receive({ type: 'pong' });

      return;
    }

    const presenceUpdate = message.type === 'presence';

    if (presenceUpdate) {
      this.person = { ...this.person, ...message };
      this.announce();

      return;
    }

    const documentEdit = message.type === 'edit';

    if (documentEdit) {
      void this.edit(message);
    }
  }
  /** 방의 순서에 따라 변경을 확정한다. */
  async edit(message: Extract<ClientMessage, { type: 'edit' }>) {
    await navigator.locks
      .request('sb-room-' + this.room.roomId, async () => {
        const data = await roomData(this.room.roomId);
        validateChanges(message.changes);
        const key = this.person.id + ':' + message.mutationId;
        const duplicate = data.receipts?.includes(key);

        if (duplicate) {
          this.receive({ type: 'ack', mutationId: message.mutationId });

          return;
        }

        const next = applyChanges(data.document, message.changes);
        validateDocument(next);
        const changes = difference(data.document, next);
        data.receipts = [...(data.receipts || []), key];
        data.document = next;
        const changed = changes.length > 0;

        if (changed) {
          data.version++;
        }

        await roomData(this.room.roomId, data);
        const unchanged = !changed;

        if (unchanged) {
          this.receive({ type: 'ack', mutationId: message.mutationId });

          return;
        }

        const commit: ServerMessage = {
          ...message,
          type: 'commit',
          clientId: this.person.id,
          version: data.version,
        };
        this.receive(commit);
        this.channel.postMessage({ message: commit });
      })
      .catch(() => this.disconnected());
  }
  /** 통신 자원과 참여 상태를 해제한다. */
  close() {
    const alreadyClosed = this.closed;

    if (alreadyClosed) {
      return;
    }

    this.closed = true;
    clearInterval(this.timer);
    this.channel.postMessage({ leave: this.person.id });
    this.channel.close();
  }
}
