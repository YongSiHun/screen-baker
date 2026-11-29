import type {
  ClientMessage,
  CreateRoom,
  RoomLink,
  ServerMessage,
} from '../protocol';
export interface Transport {
  send(message: ClientMessage): void;
  close(): void;
}
export interface TransportFactory {
  create(body: CreateRoom): Promise<RoomLink>;
  connect(
    room: RoomLink,
    clientId: string,
    receive: (message: ServerMessage) => void,
    disconnected: () => void,
  ): Transport;
}
