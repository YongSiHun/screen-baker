import { canMoveElement } from '../services/selectability';
import { useDesign } from '../stores/useDesign';
import { elementById } from '../services/document';
import {
  dropFlow,
  movePosition,
  prepareMovement,
  localDelta,
  svgChild,
} from '../services/movement';
import type { DesignSession } from '../services/session';
export function pointerSelection(
  selected: string[],
  id: string,
  multi: boolean,
) {
  const singleSelection = !multi;

  if (singleSelection) {
    return selected.includes(id) ? selected : [id];
  }

  return selected.includes(id)
    ? selected.filter((item) => item !== id)
    : [...selected, id];
}

export function editablePointer(event: PointerEvent) {
  return !useDesign.getState().preview && event.button === 0;
}

function textEditor(target: EventTarget | null) {
  return (target as Element | null)?.closest('[data-sb-text-edit]');
}

export function preparePointer(event: PointerEvent, finishText: () => void) {
  const selecting = !textEditor(event.target);

  if (selecting) {
    finishText();
    event.preventDefault();
  }
}

export function startPan(
  event: PointerEvent,
  document: Document,
  stage: HTMLDivElement | null,
) {
  const missing = !stage;

  if (missing) {
    return;
  }

  event.preventDefault();
  const target = event.target as Element;
  const capture =
    event.isTrusted && target.hasPointerCapture(event.pointerId) === false;

  if (capture) {
    target.setPointerCapture(event.pointerId);
  }

  const x = event.screenX;
  const y = event.screenY;
  const left = stage.scrollLeft;
  const top = stage.scrollTop;
  const move = (next: PointerEvent) => {
    stage.scrollLeft = left - next.screenX + x;
    stage.scrollTop = top - next.screenY + y;
  };

  const up = () => {
    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);
  };

  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up, { once: true });
  document.addEventListener('pointercancel', up, { once: true });
}

export function startDrag(
  event: PointerEvent,
  document: Document,
  session: DesignSession,
  ids: string[],
  onClick: (event: PointerEvent) => void,
  onStart: () => void,
) {
  const element = elementById(document, ids[0]);
  const unavailable = !element || !canMoveElement(element);

  if (unavailable) {
    return;
  }

  const positioned = freelyPositioned(element);
  const reorder = event.altKey && !positioned && canReorder(element);
  let lastX = event.clientX;
  let lastY = event.clientY;
  let moved = false;
  const trusted = event.isTrusted;

  if (trusted) {
    element.setPointerCapture(event.pointerId);
  }

  const startX = lastX;
  const startY = lastY;
  let frame = 0;
  let pending: PointerEvent | null = null;
  const applyMove = (next: PointerEvent) => {
    const small =
      !moved &&
      Math.abs(next.clientX - startX) + Math.abs(next.clientY - startY) <= 4;

    if (small) {
      return;
    }

    const starting = !moved;

    if (starting) {
      onStart();
      session.begin(true);
      prepareDrag(session, ids, reorder);
      moved = true;
    }

    const moveFreely = !reorder;

    if (moveFreely) {
      const delta = localDelta(
        element,
        next.clientX - lastX,
        next.clientY - lastY,
        false,
      );
      movePosition(session, ids, delta.x, delta.y, useDesign.getState());
    }

    const inFlow = reorder;

    if (inFlow) {
      dropFlow(
        session,
        ids,
        document.elementFromPoint(next.clientX, next.clientY),
        next.clientX,
        next.clientY,
        useDesign.getState(),
      );
    }

    lastX = next.clientX;
    lastY = next.clientY;
  };

  const move = (next: PointerEvent) => {
    pending = next;

    const unscheduled = !frame;

    if (unscheduled) {
      frame = requestAnimationFrame(() => {
        frame = 0;
        applyMove(pending!);
      });
    }
  };

  const up = (next: PointerEvent) => {
    cancelAnimationFrame(frame);
    const released = next.type === 'pointerup';

    const flush = released && pending !== null;

    if (flush) {
      applyMove(next);
    }

    document.removeEventListener('pointermove', move);
    document.removeEventListener('pointerup', up);
    document.removeEventListener('pointercancel', up);

    if (moved) {
      session.end();

      return;
    }

    if (released) {
      onClick(next);
    }
  };

  document.addEventListener('pointermove', move);
  document.addEventListener('pointerup', up, { once: true });
  document.addEventListener('pointercancel', up, { once: true });
}

function prepareDrag(session: DesignSession, ids: string[], reorder: boolean) {
  const moveFreely = !reorder;

  if (moveFreely) {
    prepareMovement(session, ids, useDesign.getState());
  }
}

function canReorder(element: HTMLElement) {
  const parent = element.parentElement;
  const cannotReorder = !parent || parent.children.length < 2;

  if (cannotReorder) {
    return false;
  }

  const display =
    element.ownerDocument.defaultView!.getComputedStyle(parent).display;

  return /flex|grid/.test(display);
}

export function modifier(event: MouseEvent) {
  return event.ctrlKey || event.metaKey;
}

function freelyPositioned(element: Element) {
  const position =
    element.ownerDocument.defaultView!.getComputedStyle(element).position;

  return (
    svgChild(element) ||
    ['absolute', 'fixed', 'relative', 'sticky'].includes(position)
  );
}
