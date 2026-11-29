import { create } from 'zustand';
import { initialCollaborationState } from '../types/state';
import type { CollaborationState } from '../types/state';
export const useCollaboration = create<CollaborationState>(
  initialCollaborationState,
);
