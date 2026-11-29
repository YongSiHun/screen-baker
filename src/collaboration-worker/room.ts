import { RoomRepository } from './repository';
import type { Metadata } from './repository';
import type {
  Change,
  CreateRoom,
  Participant,
  ServerMessage,
} from '../features/collaboration/protocol';
import {
  applyChanges,
  difference,
  participant,
  RETENTION_MS,
  validateChanges,
  validateDocument,
  MAX_DOCUMENT_BYTES,
} from '../features/collaboration/protocol';
import type { RoomContext, RoomSocket } from './platform';

declare const WebSocketRequestResponsePair: {
  new (request: string, response: string): unknown;
};
declare const WebSocketPair: { new (): { 0: RoomSocket; 1: RoomSocket } };
type Attachment = { participant?: Participant };
/** 캐시하지 않는 JSON 응답을 생성한다. */
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

/** 원본 토큰 대신 저장할 SHA-256 해시를 만든다. */
export async function tokenHash(token: string) {
  const bytes = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(token),
  );

  return [...new Uint8Array(bytes)]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export class CollaborationRoom {
  private repository: RoomRepository;
  /** 필요한 포트와 자원을 연결한다. */
  constructor(private ctx: RoomContext) {
    this.repository = new RoomRepository(ctx.storage);
    this.automaticHeartbeat();
  }

  /** Hibernation을 깨우지 않는 heartbeat 응답을 등록한다. */
  private automaticHeartbeat() {
    const available = typeof WebSocketRequestResponsePair !== 'undefined';

    if (available) {
      this.ctx.setWebSocketAutoResponse?.(
        new WebSocketRequestResponsePair('{"type":"ping"}', '{"type":"pong"}'),
      );
    }
  }
  /** 방 생성과 참여·WebSocket 요청을 분기한다. */
  async fetch(request: Request): Promise<Response> {
    const initialization = isInitialization(request);

    if (initialization) {
      return this.initialize(request);
    }

    const metadata = this.repository.metadata();

    const roomMissing = !metadata;

    if (roomMissing) {
      return json(
        { code: 'ROOM_NOT_FOUND', message: '편집방이 없거나 만료되었습니다.' },
        404,
      );
    }

    const expired = Date.now() >= metadata.updatedAt + RETENTION_MS;

    if (expired) {
      await this.expire();

      return json(
        {
          code: 'ROOM_EXPIRED',
          message: '마지막 수정 후 30일이 지나 편집방이 삭제되었습니다.',
        },
        410,
      );
    }

    return this.routeRoomRequest(request, metadata);
  }
  /** 인증이 필요한 방 단위 동작을 분기한다. */
  private routeRoomRequest(request: Request, metadata: Metadata) {
    const url = new URL(request.url);
    const joining = request.method === 'POST' && url.pathname.endsWith('/join');

    if (joining) {
      return this.join(request, metadata);
    }

    const ending = request.method === 'POST' && url.pathname.endsWith('/end');

    if (ending) {
      return this.end(request, metadata);
    }

    return this.upgrade(request);
  }
  /** 생성자 전용 토큰을 검증하고 방과 연결을 즉시 종료한다. */
  private async end(request: Request, metadata: Metadata) {
    const body = (await request.json()) as { ownerToken?: unknown };
    const valid =
      typeof body.ownerToken === 'string' &&
      /^[a-f0-9]{64}$/.test(body.ownerToken);
    const hash = valid ? await tokenHash(body.ownerToken as string) : '';
    const denied = !metadata.ownerTokenHash || hash !== metadata.ownerTokenHash;

    if (denied) {
      return json(
        {
          code: 'OWNER_REQUIRED',
          message: '공유를 만든 사람만 종료할 수 있습니다.',
        },
        403,
      );
    }

    await this.ctx.blockConcurrencyWhile(() => this.repository.clear());
    this.broadcast({ type: 'ended' });
    this.ctx
      .getWebSockets()
      .forEach((socket) => socket.close(1008, 'Room ended'));

    return json({ ended: true });
  }
  /** 공유 토큰을 확인하고 협업에 참여한다. */
  private async join(request: Request, metadata: Metadata) {
    const body = (await request.json()) as { token: string };
    const valid = typeof body.token === 'string' && body.token.length < 200;
    const invalidToken = !valid;

    if (invalidToken) {
      return json(
        {
          code: 'INVALID_TOKEN',
          message: '공유 링크의 토큰이 올바르지 않습니다.',
        },
        403,
      );
    }

    const hash = await tokenHash(body.token);
    const matches = hash === metadata.tokenHash;
    const tokenMismatch = !matches;

    if (tokenMismatch) {
      return json(
        { code: 'INVALID_TOKEN', message: '공유 링크가 올바르지 않습니다.' },
        403,
      );
    }

    return json({ protocol: 1 });
  }
  /** Hibernation WebSocket 연결을 수락한다. */
  private upgrade(request: Request) {
    const upgrade =
      request.headers.get('Upgrade')?.toLowerCase() === 'websocket';

    const upgradeMissing = !upgrade;

    if (upgradeMissing) {
      return json(
        { code: 'WEBSOCKET_REQUIRED', message: 'WebSocket 연결이 필요합니다.' },
        426,
      );
    }

    const full = this.ctx.getWebSockets().length >= 50;

    if (full) {
      return json(
        { code: 'ROOM_FULL', message: '최대 접속자 수를 초과했습니다.' },
        429,
      );
    }

    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    pair[1].serializeAttachment({});

    return new Response(null, {
      status: 101,
      webSocket: pair[0],
    } as ResponseInit);
  }
  /** 초기 문서와 30일 만료 예약을 생성한다. */
  private async initialize(request: Request) {
    const existing = this.repository.metadata();

    if (existing) {
      return json({ code: 'ROOM_EXISTS' }, 409);
    }

    const body = (await request.json()) as CreateRoom & {
      tokenHash: string;
      ownerTokenHash?: string;
    };
    validateDocument(body.document);
    const now = Date.now();
    const metadata: Metadata = {
      filename: String(body.filename).slice(0, 255),
      tokenHash: body.tokenHash,
      ownerTokenHash: body.ownerTokenHash,
      version: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.repository.transaction(() => {
      this.repository.writeMetadata(metadata);
      this.repository.persist({}, body.document);
    });
    await this.repository.schedule(now + RETENTION_MS);

    return json({ version: 0, createdAt: now }, 201);
  }

  /** WebSocket 메시지 오류를 클라이언트에 알린다. */
  async webSocketMessage(socket: RoomSocket, raw: string | ArrayBuffer) {
    try {
      await this.message(socket, raw);
    } catch (error) {
      this.send(socket, {
        type: 'error',
        code: 'INVALID_MESSAGE',
        message: `변경 사항을 처리하지 못했습니다: ${(error as Error).message}`,
      });
    }
  }
  /** 받은 메시지를 검증하고 처리한다. */
  private async message(socket: RoomSocket, raw: string | ArrayBuffer) {
    const valid = validMessageSize(raw);

    const invalidMessageSize = !valid;

    if (invalidMessageSize) {
      socket.close(1009, 'Message limit');

      return;
    }

    const message = JSON.parse(raw as string);

    const authentication = message.type === 'authenticate';

    if (authentication) {
      await this.authenticate(socket, message);

      return;
    }

    const attachment = socket.deserializeAttachment() as Attachment;

    const unauthenticated = !attachment.participant;

    if (unauthenticated) {
      socket.close(1008, 'Authentication required');

      return;
    }

    const metadata = this.repository.metadata();

    const roomExpired =
      !metadata || Date.now() >= metadata.updatedAt + RETENTION_MS;

    if (roomExpired) {
      await this.expire();

      return;
    }

    this.dispatch(socket, attachment.participant!, metadata, message);
  }
  /** 인증된 편집·참여자·heartbeat 메시지를 처리한다. */
  private dispatch(
    socket: RoomSocket,
    person: Participant,
    metadata: Metadata,
    message: import('../features/collaboration/protocol').ClientMessage,
  ) {
    switch (message.type) {
      case 'presence':
        this.presence(socket, { participant: person }, message);

        return;
      case 'edit':
        this.edit(socket, person, metadata, message);

        return;
      case 'ping':
        socket.send(JSON.stringify({ type: 'pong' }));

        return;
      default:
        throw new Error('UNKNOWN_MESSAGE');
    }
  }
  /** 공유 토큰을 검증하고 최신 문서를 전달한다. */
  private async authenticate(
    socket: RoomSocket,
    message: { token: string; clientId: string },
  ) {
    const valid =
      typeof message.token === 'string' &&
      message.token.length < 200 &&
      /^[\w-]{16,80}$/.test(message.clientId);

    const invalidCredentials = !valid;

    if (invalidCredentials) {
      socket.close(1008, 'Invalid credentials');

      return;
    }

    const hash = await tokenHash(message.token);
    const metadata = this.repository.metadata();

    const unauthorized = !metadata || hash !== metadata.tokenHash;

    if (unauthorized) {
      this.send(socket, {
        type: 'error',
        code: 'INVALID_TOKEN',
        message: '공유 링크가 올바르지 않거나 만료되었습니다.',
      });
      socket.close(1008, 'Invalid token');

      return;
    }

    const person = participant(
      message.clientId,
      this.participants().map((person) => person.color),
    );
    socket.serializeAttachment({ participant: person });
    this.send(socket, {
      type: 'snapshot',
      document: this.repository.document(),
      filename: metadata.filename,
      version: metadata.version,
      participants: this.participants(),
    });
    this.broadcast({ type: 'participants', participants: this.participants() });
  }
  /** 방의 순서에 따라 변경을 확정한다. */
  private edit(
    socket: RoomSocket,
    person: Participant,
    metadata: Metadata,
    message: { mutationId: string; baseVersion: number; changes: Change[] },
  ) {
    const valid = validEditVersion(message, metadata.version);

    const invalidVersion = !valid;

    if (invalidVersion) {
      throw new Error('INVALID_VERSION');
    }

    const duplicate = this.repository.mutation(person.id, message.mutationId);

    if (duplicate) {
      socket.send(duplicate);

      return;
    }

    validateChanges(message.changes);
    const before = this.repository.document();
    const after = applyChanges(before, message.changes);
    validateDocument(after);
    const changes = difference(before, after);
    const changed = changes.length > 0;

    if (changed) {
      metadata.version++;
      metadata.updatedAt = Date.now();
    }

    const result: ServerMessage = {
      type: 'commit',
      mutationId: message.mutationId,
      clientId: person.id,
      version: metadata.version,
      changes,
    };
    this.repository.transaction(() => {
      if (changed) {
        this.repository.persist(before, after);
        this.repository.writeMetadata(metadata);
      }

      this.repository.remember(person.id, message.mutationId);
    });

    if (changed) {
      void this.repository.schedule(metadata.updatedAt + RETENTION_MS);
      this.broadcast(result);

      return;
    }

    this.send(socket, { type: 'ack', mutationId: message.mutationId });
  }
  /** 커서와 선택의 최신 값을 제한된 빈도로 전송한다. */
  private presence(
    socket: RoomSocket,
    attachment: Attachment,
    message: { cursor: Participant['cursor']; selected: string[] },
  ) {
    const validSelection = validSelectionIds(message.selected);
    const cursor = message.cursor;
    const validCursor = validCursorPosition(cursor);

    const invalidPresence = !validSelection || !validCursor;

    if (invalidPresence) {
      throw new Error('INVALID_PRESENCE');
    }

    socket.serializeAttachment({
      participant: {
        ...attachment.participant,
        selected: message.selected,
        cursor,
      },
    });
    this.broadcast({ type: 'participants', participants: this.participants() });
  }
  /** Hibernation attachment에서 참여자를 복원한다. */
  private participants() {
    return this.ctx
      .getWebSockets()
      .map(
        (socket) => (socket.deserializeAttachment() as Attachment).participant,
      )
      .filter((person): person is Participant => Boolean(person));
  }
  /** 연결된 통신 경로로 메시지를 전송한다. */
  private send(socket: RoomSocket, message: ServerMessage) {
    try {
      socket.send(JSON.stringify(message));
    } catch {
      socket.close(1011, 'Send failed');
    }
  }
  /** 인증된 모든 참여자에게 메시지를 전달한다. */
  private broadcast(message: ServerMessage) {
    this.ctx
      .getWebSockets()
      .filter(
        (socket) => (socket.deserializeAttachment() as Attachment).participant,
      )
      .forEach((socket) => this.send(socket, message));
  }
  /** 접속 종료를 정리하고 참여자 수를 갱신한다. */
  webSocketClose(socket: RoomSocket, code: number) {
    const standard = [1000, 1001, 1008, 1009, 1011, 1012, 1013].includes(code);
    socket.close(standard ? code : 1000);
    this.broadcast({ type: 'participants', participants: this.participants() });
  }
  /** 오류가 난 WebSocket을 종료한다. */
  webSocketError(socket: RoomSocket) {
    socket.close(1011, 'Socket error');
  }
  /** 최신 수정 시각을 다시 확인해 만료를 처리한다. */
  async alarm() {
    const metadata = this.repository.metadata();

    const alreadyDeleted = !metadata;

    if (alreadyDeleted) {
      return;
    }

    const expiresAt = metadata.updatedAt + RETENTION_MS;

    const extendedExpiry = Date.now() < expiresAt;

    if (extendedExpiry) {
      await this.repository.schedule(expiresAt);

      return;
    }

    await this.expire();
  }
  /** 만료를 알리고 연결과 SQLite 데이터를 제거한다. */
  private async expire() {
    this.broadcast({
      type: 'error',
      code: 'ROOM_EXPIRED',
      message:
        '마지막 수정 후 30일이 지나 편집방과 서버 데이터가 삭제되었습니다. 현재 화면은 HTML로 내보내거나 방에서 나가 계속 편집할 수 있습니다.',
    });
    this.ctx
      .getWebSockets()
      .forEach((socket) => socket.close(1008, 'Room expired'));
    await this.repository.clear();
  }
}

/** 변경 식별자와 기준 버전을 확인한다. */
function validEditVersion(
  message: { mutationId: string; baseVersion: number },
  version: number,
) {
  return (
    /^[\w-]{16,80}$/.test(message.mutationId) &&
    Number.isSafeInteger(message.baseVersion) &&
    message.baseVersion >= 0 &&
    message.baseVersion <= version
  );
}

/** 선택 목록의 개수와 식별자를 확인한다. */
function validSelectionIds(ids: string[]) {
  return Array.isArray(ids) && ids.length <= 100 && ids.every(validSelectionId);
}

/** 단일 선택 식별자의 크기를 확인한다. */
function validSelectionId(id: string) {
  return typeof id === 'string' && id.length < 100;
}

/** 커서 좌표의 허용 범위를 확인한다. */
function validCursorPosition(cursor: Participant['cursor']) {
  return (
    cursor === null ||
    (cursor && validCoordinate(cursor.x) && validCoordinate(cursor.y))
  );
}

/** 유한한 편집 영역 좌표인지 확인한다. */
function validCoordinate(value: number) {
  return Number.isFinite(value) && Math.abs(value) < 1e7;
}

/** WebSocket 메시지 타입과 바이트 수를 확인한다. */
function validMessageSize(raw: string | ArrayBuffer) {
  return (
    typeof raw === 'string' &&
    new TextEncoder().encode(raw).length <= MAX_DOCUMENT_BYTES
  );
}

/** 내부 초기화 요청인지 확인한다. */
function isInitialization(request: Request) {
  return (
    request.method === 'POST' &&
    new URL(request.url).pathname.endsWith('/initialize')
  );
}
