import { useEffect, useState } from 'react';
import type { DesignSession } from '../../design-editor/services/session';
import { useDesign } from '../../design-editor/stores/useDesign';
import { useCollaboration } from '../stores/useCollaboration';
import { initialCollaborationState } from '../types/state';
import { CollaborationSession } from '../services/session';
/** 편집기 생명주기와 협업 서비스를 연결한다. */
export function useCollaborationSession(
  session: DesignSession,
  setSource: (source: string) => void,
) {
  const [controller, setController] = useState<CollaborationSession | null>(
    null,
  );
  useEffect(() => {
    useCollaboration.setState(initialCollaborationState());
    const next = new CollaborationSession(session, setSource, {
      onState: (patch) => useCollaboration.setState(patch),
      selected: () => useDesign.getState().selected,
      refresh: () => useDesign.getState().refresh(),
    });
    setController(next);
    const unsubscribe = useDesign.subscribe((state, previous) => {
      const selectionChanged = state.selected !== previous.selected;

      if (selectionChanged) {
        next.presence(null, state.selected);
      }
    });
    const roomId = new URL(location.href).searchParams.get('room');
    const token = new URLSearchParams(location.hash.slice(1)).get('token');

    const openInvitation =
      roomId && !new URLSearchParams(location.hash.slice(1)).has('locked');

    if (openInvitation) {
      void next.join({ roomId, token: token || '' });
    }

    return () => {
      unsubscribe();
      next.dispose();
    };
  }, [session, setSource]);

  return controller;
}
