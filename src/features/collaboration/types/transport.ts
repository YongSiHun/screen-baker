import type {
  ClientMessage,
  CreateRoom,
  CreatedRoom,
  RoomLink,
  ServerMessage,
} from '../protocol';
export interface Transport {
  send(message: ClientMessage): void;
  close(): void;
}
export interface TransportFactory {
  create(body: CreateRoom): Promise<CreatedRoom>;
  end(room: RoomLink, ownerToken: string): Promise<void>;
  connect(
    room: RoomLink,
    clientId: string,
    receive: (message: ServerMessage) => void,
    disconnected: () => void,
  ): Transport;
}
