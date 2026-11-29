export interface SqlCursor<T> extends Iterable<T> {
  toArray(): T[];
}
export interface RoomStorage {
  sql: {
    exec<T = Record<string, unknown>>(
      query: string,
      ...bindings: (string | number | null)[]
    ): SqlCursor<T>;
  };
  transactionSync<T>(callback: () => T): T;
  setAlarm(time: number): Promise<void>;
  deleteAll(): Promise<void>;
}
export interface RoomSocket extends WebSocket {
  serializeAttachment(value: unknown): void;
  deserializeAttachment(): unknown;
}
export interface RoomContext {
  storage: RoomStorage;
  acceptWebSocket(socket: RoomSocket): void;
  setWebSocketAutoResponse?(pair: unknown): void;
  getWebSockets(): RoomSocket[];
  blockConcurrencyWhile<T>(callback: () => Promise<T>): Promise<T>;
}
export interface RoomNamespace {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}
export interface CollaborationEnv {
  COLLABORATION_ROOMS?: RoomNamespace;
  COLLABORATION_ALLOWED_ORIGINS?: string;
}
export declare const WebSocketPair: {
  new (): { 0: RoomSocket; 1: RoomSocket };
};
