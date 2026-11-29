import { CollaborationOverlay } from '../../collaboration/components/Collaboration';
import type { CollaborationSession } from '../../collaboration/services/session';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDesign } from '../stores/useDesign';
import {
  applyStyle,
  elementById,
  nodeId,
  selectedElements,
  directText,
} from '../services/document';
import { dropFlow, movePosition, localDelta } from '../services/movement';
import { handleShortcut, typingTarget } from '../hooks/useDesignShortcuts';
import { editInlineText } from '../services/inlineText';
import type { DesignSession } from '../services/session';
type Box = { id: string; x: number; y: number; width: number; height: number };
function box(element: Element): Box {
  const rect = element.getBoundingClientRect();

  return {
    id: nodeId(element),
    x: rect.left,
    y: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function targetElement(event: Event) {
  return (
    (event.target as Element | null)?.closest<HTMLElement>('[data-sb-node]') ||
    null
  );
}

/** 격리된 편집 화면과 협업 오버레이를 연결한다. */
export function DesignCanvas({
  session,
  source,
  collaboration,
}: {
  session: DesignSession;
  source: string;
  collaboration: CollaborationSession | null;
}) {
  const state = useDesign();
  const stage = useRef<HTMLDivElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  const [document, setDocument] = useState<Document | null>(null);
  const [boxes, setBoxes] = useState<Box[]>([]);
  const [hover, setHover] = useState<Box | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const [space, setSpace] = useState(false);
  const redraw = useCallback(() => {
    const current = useDesign.getState();
    const document = session.document;
    setBoxes(
      document ? selectedElements(document, current.selected).map(box) : [],
    );
    setHover((previous) => {
      const element =
        previous && document && elementById(document, previous.id);

      return element ? box(element) : null;
    });
  }, [session]);
  useEffect(() => {
    redraw();
  }, [redraw, state.revision, state.selected, state.width, state.height]);
  useEffect(() => {
    const missingDocument = !document;

    if (missingDocument) {
      return;
    }

    let frame = 0;
    let spaceDown = false;
    let finishText = () => {};

    let hoveredId = '';
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(redraw);
    };

    session.onPreview = schedule;

    const observer = new MutationObserver(schedule);
    observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    const resize = new ResizeObserver(schedule);
    resize.observe(document.documentElement);
    const over = (event: PointerEvent) => {
      collaboration?.presence({
        x: event.clientX + document.defaultView!.scrollX,
        y: event.clientY + document.defaultView!.scrollY,
      });
      const element = targetElement(event);
      const id = element ? nodeId(element) : '';

      const changed = id !== hoveredId;

      if (changed) {
        hoveredId = id;
        setHover(element ? box(element) : null);
      }
    };

    /** 편집 문서를 벗어났을 때 원격 커서를 숨긴다. */
    const leave = (event: Event) => {
      const outsideDocument =
        event.target === document || event.target === document.documentElement;

      if (outsideDocument) {
        collaboration?.presence(null);
      }
    };

    const click = (event: MouseEvent) => {
      const selecting = !typingTarget(event.target);

      if (selecting) {
        event.preventDefault();
      }
    };

    const double = (event: MouseEvent) => {
      const element = targetElement(event);

      const cannotEditText =
        !element || useDesign.getState().preview || typingTarget(event.target);

      if (cannotEditText) {
        return;
      }

      event.preventDefault();
      finishText();
      finishText = editInlineText(element, session, {
        x: event.clientX,
        y: event.clientY,
      });
    };

    const context = (event: MouseEvent) => {
      event.preventDefault();
      const element = targetElement(event);

      if (element) {
        useDesign.getState().select([nodeId(element)]);
      }

      setMenu({ x: event.clientX, y: event.clientY });
    };

    const editTextOnClick = (element: HTMLElement, event: PointerEvent) => {
      const alreadyEditing = Boolean(element.closest('[data-sb-text-edit]'));

      if (alreadyEditing) {
        return;
      }

      const hasText = Boolean(directText(element).trim());

      if (hasText) {
        finishText();
        finishText = editInlineText(element, session, {
          x: event.clientX,
          y: event.clientY,
        });
      }
    };

    const wheel = (event: WheelEvent) => {
      const hasZoomModifier = event.ctrlKey || event.metaKey;

      if (hasZoomModifier) {
        event.preventDefault();
        const state = useDesign.getState();
        state.update({
          zoom: Math.max(0.1, Math.min(2, state.zoom - event.deltaY * 0.002)),
        });
      }
    };

    const keydown = (event: KeyboardEvent) => {
      const pan = event.code === 'Space' && !typingTarget(event.target);

      if (pan) {
        event.preventDefault();
        spaceDown = true;
        setSpace(true);
      }

      const fromFrame = event.currentTarget === document;

      if (fromFrame) {
        handleShortcut(event, session);
      }
    };

    const keyup = (event: KeyboardEvent) => {
      const isSpaceKey = event.code === 'Space';

      if (isSpaceKey) {
        spaceDown = false;
        setSpace(false);
      }
    };

    const down = (event: PointerEvent) => {
      const current = useDesign.getState();

      const shouldPan = spaceDown || event.button === 1;

      if (shouldPan) {
        startPan(event, document, stage.current);

        return;
      }

      const ignorePointer = !editablePointer(event);

      if (ignorePointer) {
        return;
      }

      preparePointer(event, finishText);
      setMenu(null);
      const element = targetElement(event);

      const missingElement = !element;

      if (missingElement) {
        return;
      }

      const id = nodeId(element);
      const multi = modifier(event);
      const selected = pointerSelection(current.selected, id, multi);
      current.select(selected);

      const singleSelection = !multi;

      if (singleSelection) {
        startDrag(
          event,
          document,
          session,
          selected,
          (next) => editTextOnClick(element, next),
          () => {
            finishText();
            document.getSelection()?.removeAllRanges();
          },
        );
      }
    };

    const listeners: [string, EventListener][] = [
      ['pointermove', over as EventListener],
      ['pointerleave', leave],
      ['pointerdown', down as EventListener],
      ['click', click as EventListener],
      ['dblclick', double as EventListener],
      ['contextmenu', context as EventListener],
      ['keydown', keydown as EventListener],
      ['keyup', keyup as EventListener],
      ['wheel', wheel as EventListener],
      ['scroll', schedule],
    ];
    listeners.forEach(([type, listener]) =>
      document.addEventListener(type, listener, {
        capture: true,
        passive: false,
      }),
    );
    window.addEventListener('keydown', keydown);
    window.addEventListener('keyup', keyup);
    const unsubscribe = useDesign.subscribe(schedule);
    document.fonts.ready.then(schedule);

    return () => {
      listeners.forEach(([type, listener]) =>
        document.removeEventListener(type, listener, true),
      );
      window.removeEventListener('keydown', keydown);
      window.removeEventListener('keyup', keyup);
      finishText();
      session.onPreview = () => {};

      observer.disconnect();
      resize.disconnect();
      unsubscribe();
      cancelAnimationFrame(frame);
    };
  }, [document, redraw, session, collaboration]);
  const resizeStart = (
    event: React.PointerEvent,
    id: string,
    corner: string,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    const element = document && elementById(document, id);

    const cannotResize = !element || !document;

    if (cannotResize) {
      return;
    }

    const rect = element.getBoundingClientRect();
    const original = {
      width: element.offsetWidth || rect.width,
      height: element.offsetHeight || rect.height,
    };
    const x = event.clientX;
    const y = event.clientY;
    const current = useDesign.getState();
    iframe.current?.style.setProperty('pointer-events', 'none');
    session.begin(true);
    const move = (next: PointerEvent) => {
      const delta = localDelta(
        element,
        (next.clientX - x) / current.zoom,
        (next.clientY - y) / current.zoom,
      );
      const dx = delta.x;
      const dy = delta.y;
      session.edit((document) => {
        applyStyle(document, [id], 'box-sizing', 'border-box', {
          ...current,
          scope: 'element',
        });
        applyStyle(
          document,
          [id],
          'width',
          `${Math.max(1, original.width + (corner.includes('w') ? -dx : dx))}px`,
          { ...current, scope: 'element' },
        );
        const ratio = next.shiftKey ? original.height / original.width : null;
        const height = ratio
          ? (original.width + dx) * ratio
          : original.height + (corner.includes('n') ? -dy : dy);
        applyStyle(document, [id], 'height', `${Math.max(1, height)}px`, {
          ...current,
          scope: 'element',
        });
      });
    };

    const up = () => {
      iframe.current?.style.removeProperty('pointer-events');
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      session.end();
    };

    event.currentTarget.setPointerCapture(event.pointerId);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    window.addEventListener('pointercancel', up, { once: true });
  };

  return (
    <main
      className={'design-stage ' + (space ? 'panning' : '')}
      ref={stage}
      aria-label="디자인 편집 화면"
      onPointerDown={(event) => {
        const panWorkspace = space && event.button === 0;

        if (panWorkspace) {
          startPan(event.nativeEvent, window.document, stage.current);

          return;
        }

        const clickedWorkspace = event.target === event.currentTarget;

        if (clickedWorkspace) {
          state.select([]);
        }
      }}
      onWheel={(event) => {
        const hasZoomModifier = event.ctrlKey || event.metaKey;

        if (hasZoomModifier) {
          event.preventDefault();
          state.update({
            zoom: Math.max(0.1, Math.min(2, state.zoom - event.deltaY * 0.002)),
          });
        }
      }}
    >
      <div className="canvas-size">
        {state.width} × {state.height} · {Math.round(state.zoom * 100)}%{' '}
        {state.preview && '· 미리보기'}
      </div>
      <div
        className="canvas-footprint"
        style={{
          width: state.width * state.zoom,
          height: state.height * state.zoom,
        }}
      >
        <div
          className="canvas-document"
          style={{
            width: state.width,
            height: state.height,
            transform: `scale(${state.zoom})`,
          }}
        >
          <iframe
            ref={iframe}
            title="업로드한 HTML 디자인"
            sandbox="allow-same-origin"
            srcDoc={source}
            style={{ width: state.width, height: state.height }}
            onLoad={() => {
              const document = iframe.current?.contentDocument;

              if (document) {
                session.attach(document);
                setDocument(document);
                redraw();
              }
            }}
          />
          <CollaborationOverlay session={session} controller={collaboration} />
          <CanvasOverlays
            boxes={boxes}
            hover={hover}
            menu={menu}
            setMenu={setMenu}
            resizeStart={resizeStart}
            session={session}
          />
        </div>
      </div>
    </main>
  );
}

type OverlayProps = {
  boxes: Box[];
  hover: Box | null;
  menu: { x: number; y: number } | null;
  setMenu: (value: { x: number; y: number } | null) => void;
  resizeStart: (event: React.PointerEvent, id: string, corner: string) => void;
  session: DesignSession;
};
function CanvasOverlays({
  boxes,
  hover,
  menu,
  setMenu,
  resizeStart,
  session,
}: OverlayProps) {
  const state = useDesign();

  const previewing = state.preview;

  if (previewing) {
    return null;
  }

  return (
    <div
      className="canvas-overlays"
      style={{ width: state.width, height: state.height }}
    >
      {hover && !state.selected.includes(hover.id) && (
        <div
          className="hover-box"
          style={{
            left: hover.x,
            top: hover.y,
            width: hover.width,
            height: hover.height,
          }}
        />
      )}
      {boxes.map((rect) => (
        <div
          className="selection-box"
          key={rect.id}
          style={{
            left: rect.x,
            top: rect.y,
            width: rect.width,
            height: rect.height,
          }}
        >
          <span>
            {Math.round(rect.width)} × {Math.round(rect.height)}
          </span>
          {['nw', 'ne', 'sw', 'se'].map((corner) => (
            <button
              key={corner}
              aria-label={`${corner} 크기 조절`}
              disabled={!session.canEdit()}
              className={'resize-handle ' + corner}
              onPointerDown={(event) => resizeStart(event, rect.id, corner)}
            />
          ))}
        </div>
      ))}
      {menu && (
        <div className="design-context" style={{ left: menu.x, top: menu.y }}>
          <button
            onClick={() => {
              session.copy(state.selected);
              setMenu(null);
            }}
          >
            복사 <small>⌘/Ctrl+C</small>
          </button>
          <button
            disabled={!session.clipboard}
            onClick={() => {
              state.select(session.paste(state.selected[0]));
              setMenu(null);
            }}
          >
            붙여넣기 <small>⌘/Ctrl+V</small>
          </button>
          <button
            onClick={() => {
              state.select(session.duplicate(state.selected));
              setMenu(null);
            }}
          >
            복제 <small>⌘/Ctrl+D</small>
          </button>
          <button
            onClick={() => {
              session.remove(state.selected);
              state.select([]);
              setMenu(null);
            }}
          >
            삭제 <small>Delete</small>
          </button>
        </div>
      )}
    </div>
  );
}

function pointerSelection(selected: string[], id: string, multi: boolean) {
  const singleSelection = !multi;

  if (singleSelection) {
    return selected.includes(id) ? selected : [id];
  }

  return selected.includes(id)
    ? selected.filter((item) => item !== id)
    : [...selected, id];
}

function editablePointer(event: PointerEvent) {
  return (
    !useDesign.getState().preview &&
    event.button === 0 &&
    (!typingTarget(event.target) || Boolean(textEditor(event.target)))
  );
}

function textEditor(target: EventTarget | null) {
  return (target as Element | null)?.closest('[data-sb-text-edit]');
}

function preparePointer(event: PointerEvent, finishText: () => void) {
  const selecting = !textEditor(event.target);

  if (selecting) {
    finishText();
    event.preventDefault();
  }
}

function startPan(
  event: PointerEvent,
  document: Document,
  stage: HTMLDivElement | null,
) {
  const missing = !stage;

  if (missing) {
    return;
  }

  event.preventDefault();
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

function startDrag(
  event: PointerEvent,
  document: Document,
  session: DesignSession,
  ids: string[],
  onClick: (event: PointerEvent) => void,
  onStart: () => void,
) {
  const element = elementById(document, ids[0]);
  const unavailable = !element || element === document.body;

  if (unavailable) {
    return;
  }

  const positioned = ['absolute', 'fixed', 'relative', 'sticky'].includes(
    document.defaultView!.getComputedStyle(element).position,
  );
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
      prepareDrag(session, ids, positioned, reorder);
      moved = true;
    }

    const moveFreely = !reorder;

    if (moveFreely) {
      const delta = localDelta(
        element,
        next.clientX - lastX,
        next.clientY - lastY,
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

function prepareDrag(
  session: DesignSession,
  ids: string[],
  positioned: boolean,
  reorder: boolean,
) {
  const needsPosition = !positioned && !reorder;

  if (needsPosition) {
    session.edit((document) => {
      applyStyle(document, ids, 'position', 'relative', {
        ...useDesign.getState(),
        scope: 'element',
      });
    });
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

function modifier(event: MouseEvent) {
  return event.ctrlKey || event.metaKey;
}
