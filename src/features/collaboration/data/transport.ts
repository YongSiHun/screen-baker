import type {
  ClientMessage,
  CreateRoom,
  CreatedRoom,
  RoomLink,
  ServerMessage,
} from '../protocol';
import type { TransportFactory, Transport } from '../types/transport';
/** 환경변수에서 협업 API 주소를 구성한다. */
const base = () =>
  (import.meta.env.VITE_COLLABORATION_API_URL || location.origin).replace(
    /\/$/,
    '',
  ) + '/api/collaboration/rooms';
/** 생성자 전용 토큰으로 서버의 방과 저장 데이터를 삭제한다. */
async function endRoom(room: RoomLink, ownerToken: string) {
  const response = await fetch(
    base() + '/' + encodeURIComponent(room.roomId) + '/end',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ownerToken }),
      signal: AbortSignal.timeout(12000),
    },
  );
  const failed = !response.ok;

  if (failed) {
    const result = await response.json();
    throw new Error(
      result.message || '공유를 종료하지 못했습니다. 다시 시도해 주세요.',
    );
  }
}

/** 공유방 생성 요청을 처리한다. */
async function createRoom(body: CreateRoom): Promise<CreatedRoom> {
  const response = await fetch(base(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  const result = await response.json();
  const failed = !response.ok;

  if (failed) {
    throw new Error(result.message || '공유 세션을 만들지 못했습니다.');
  }

  return result;
}

class NativeConnection implements Transport {
  private socket: WebSocket | null = null;
  private abort = new AbortController();
  /** 필요한 포트와 자원을 연결한다. */
  constructor(
    private room: RoomLink,
    private clientId: string,
    private receive: (message: ServerMessage) => void,
    private disconnected: () => void,
  ) {
    void this.join();
  }
  /** 공유 토큰을 확인하고 협업에 참여한다. */
  private async join() {
    try {
      const response = await fetch(
        base() + '/' + encodeURIComponent(this.room.roomId) + '/join',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: this.room.token }),
          signal: this.abort.signal,
        },
      );
      const result = await response.json();
      const stopped = this.abort.signal.aborted;

      if (stopped) {
        return;
      }

      const failed = !response.ok;

      if (failed) {
        this.receive({
          type: 'error',
          code: result.code,
          message: result.message,
        });

        return;
      }

      this.open();
    } catch {
      this.reportDisconnect();
    }
  }
  /** 취소되지 않은 연결 실패를 알린다. */
  private reportDisconnect() {
    const active = !this.abort.signal.aborted;

    if (active) {
      this.disconnected();
    }
  }
  /** 인증 메시지와 함께 WebSocket을 연다. */
  private open() {
    const url = new URL(
      base() + '/' + encodeURIComponent(this.room.roomId) + '/ws',
    );
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(url);
    this.socket = socket;
    socket.onopen = () =>
      this.send({
        type: 'authenticate',
        token: this.room.token,
        clientId: this.clientId,
      });
    socket.onmessage = (event) => this.message(event.data);
    socket.onclose = this.disconnected;
    socket.onerror = () => socket.close();
  }
  /** 받은 메시지를 검증하고 처리한다. */
  private message(data: string) {
    try {
      this.receive(JSON.parse(data));
    } catch {
      this.socket?.close(1002, 'Invalid server message');
    }
  }
  /** 연결된 통신 경로로 메시지를 전송한다. */
  send(message: ClientMessage) {
    const ready = this.socket?.readyState === WebSocket.OPEN;
    const socketUnavailable = !ready;

    if (socketUnavailable) {
      throw new Error('Socket not ready');
    }

    this.socket!.send(JSON.stringify(message));
  }
  /** 통신 자원과 참여 상태를 해제한다. */
  close() {
    this.abort.abort();
    const socket = this.socket;
    const socketMissing = !socket;

    if (socketMissing) {
      return;
    }

    socket.onclose = null;
    socket.close();
  }
}
export const websocketTransport: TransportFactory = {
  create: createRoom,
  end: endRoom,
  connect: (room, clientId, receive, disconnected) =>
    new NativeConnection(room, clientId, receive, disconnected),
};
/** 환경 설정에 맞는 통신 구현체를 선택한다. */
export async function transportFactory(): Promise<TransportFactory> {
  const mock =
    import.meta.env.DEV && import.meta.env.VITE_COLLABORATION_MOCK === 'true';

  if (mock) {
    return (await import('./mock')).mockTransport;
  }

  return websocketTransport;
}
