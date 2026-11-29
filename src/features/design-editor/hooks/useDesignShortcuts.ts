import { useEffect } from 'react';
import { useDesign } from '../stores/useDesign';
import { elementById, nodeId } from '../services/document';
import { movePosition } from '../services/movement';
import type { DesignSession } from '../services/session';
export function typingTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null;

  return Boolean(
    element?.closest(
      'input,textarea,select,[contenteditable="true"],[contenteditable="plaintext-only"]',
    ),
  );
}

function command(event: KeyboardEvent, session: DesignSession) {
  const state = useDesign.getState();
  const key = event.key.toLowerCase();
  const commands: Record<string, () => void> = {
    z: () => (event.shiftKey ? session.redo() : session.undo()),
    y: () => session.redo(),
    a: () => state.select(session.selectAll()),
    g: () => state.select(session.group(state.selected)),
    x: () => {
      const cut = session.cut(state.selected);

      if (cut) {
        state.select([]);
      }
    },
    c: () => session.copy(state.selected),
    v: () => state.select(session.paste(state.selected[0])),
    d: () => state.select(session.duplicate(state.selected)),
  };
  const action = commands[key];

  if (action) {
    event.preventDefault();
    action();
  }
}

function arrowDelta(event: KeyboardEvent) {
  const step = event.shiftKey ? 10 : 1;
  const directions: Record<string, [number, number]> = {
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
  };

  return directions[event.key];
}

function arrows(event: KeyboardEvent, session: DesignSession) {
  const state = useDesign.getState();
  const document = session.document;
  const missingDocument = !document;

  if (missingDocument) {
    return;
  }

  const element = elementById(document, state.selected[0] || '');
  const missingElement = !element;

  if (missingElement) {
    return;
  }

  event.preventDefault();
  const position = document.defaultView!.getComputedStyle(element).position;
  const free = ['absolute', 'fixed'].includes(position);
  const [x, y] = arrowDelta(event);

  if (free) {
    movePosition(session, state.selected, x, y, state);

    return;
  }

  session.reorder(state.selected, Math.sign(x + y));
}

function ignoreShortcut(event: KeyboardEvent) {
  return (
    event.defaultPrevented ||
    event.isComposing ||
    event.altKey ||
    typingTarget(event.target) ||
    useDesign.getState().preview
  );
}

function finishHistoryEdit(event: KeyboardEvent, finishEditing: () => void) {
  const history =
    (event.ctrlKey || event.metaKey) &&
    ['z', 'y'].includes(event.key.toLowerCase());
  const editor = (event.target as Element | null)?.closest(
    '[data-sb-text-edit]',
  );
  const editingHistory = history && editor && !useDesign.getState().preview;

  if (editingHistory) {
    finishEditing();
  }
}

export function handleShortcut(
  event: KeyboardEvent,
  session: DesignSession,
  finishEditing = () => {},
) {
  finishHistoryEdit(event, finishEditing);
  const state = useDesign.getState();
  const ignoreEditorShortcut = ignoreShortcut(event);

  if (ignoreEditorShortcut) {
    return;
  }

  const hasCommandModifier = event.ctrlKey || event.metaKey;

  if (hasCommandModifier) {
    command(event, session);

    return;
  }

  const isArrowKey = event.key.startsWith('Arrow');

  if (isArrowKey) {
    arrows(event, session);

    return;
  }

  const actions: Record<string, () => void> = {
    Delete: () => {
      session.remove(state.selected);
      state.select([]);
    },
    Backspace: () => {
      session.remove(state.selected);
      state.select([]);
    },
    Escape: () => {
      const element =
        session.document &&
        elementById(session.document, state.selected[0] || '');
      const parent = element?.parentElement;
      state.select(
        parent?.hasAttribute('data-sb-node') ? [nodeId(parent)] : [],
      );
    },
  };
  const action = actions[event.key];

  if (action) {
    event.preventDefault();
    action();
  }
}

export function useDesignShortcuts(session: DesignSession) {
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => handleShortcut(event, session);
    window.addEventListener('keydown', keydown);

    return () => window.removeEventListener('keydown', keydown);
  }, [session]);
}
