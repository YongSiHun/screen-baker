import type { Participant, RoomLink } from '../protocol';
export type ConnectionStatus =
  'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed';
export type CollaborationState = {
  status: ConnectionStatus;
  room: RoomLink | null;
  participants: Participant[];
  error: string;
  pending: boolean;
  version: number;
};
export type CollaborationPorts = {
  onState: (patch: Partial<CollaborationState>) => void;
  selected: () => string[];
  refresh: () => void;
};
/** 서버와 분리된 초기 협업 UI 상태를 만든다. */
export function initialCollaborationState(): CollaborationState {
  return {
    status: 'idle',
    room: null,
    participants: [],
    error: '',
    pending: false,
    version: 0,
  };
}
