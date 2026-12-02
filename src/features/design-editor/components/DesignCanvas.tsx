import { canMoveElement, isDesignElement } from '../services/selectability';
import { memo } from 'react';
import { CanvasOverlays } from './CanvasOverlays';
import type { Box, CanvasProps } from '../types/canvas';
import {
  editablePointer,
  preparePointer,
  pointerSelection,
  startDrag,
  startPan,
  modifier,
} from '../hooks/canvasPointer';
import { useShallow } from 'zustand/react/shallow';
import { CollaborationOverlay } from '../../collaboration/components/Collaboration';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useDesign } from '../stores/useDesign';
import {
  applyStyle,
  elementById,
  nodeId,
  selectedElements,
  directText,
} from '../services/document';
import { localDelta } from '../services/movement';
import { useCanvasCenter } from '../hooks/useCanvasCenter';
import { DesignContextMenu } from './DesignContextMenu';
import { handleShortcut, typingTarget } from '../hooks/useDesignShortcuts';
import { editInlineText } from '../services/inlineText';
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

function targetElement(event: Event, hover = false) {
  const element = (event.target as Element | null)?.closest<HTMLElement>(
    '[data-sb-node]',
  );

  const target =
    element?.closest<HTMLElement>('svg[aria-hidden="true"],svg.icon') ??
    element;
  const selectable = hover ? canHover : canMoveElement;

  return target && selectable(target) ? target : null;
}

function canHover(target: Element) {
  return target !== target.ownerDocument.body && isDesignElement(target);
}

/** 격리된 편집 화면과 협업 오버레이를 연결한다. */
function DesignCanvasView({ session, source, collaboration }: CanvasProps) {
  const state = useDesign(
    useShallow((s) => ({
      revision: s.revision,
      selected: s.selected,
      width: s.width,
      height: s.height,
      update: s.update,
      zoom: s.zoom,
      select: s.select,
      preview: s.preview,
    })),
  );
  const stage = useRef<HTMLDivElement>(null);
  const iframe = useRef<HTMLIFrameElement>(null);
  useCanvasCenter(
    stage,
    source,
    state.width * state.zoom,
    state.height * state.zoom,
  );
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
      const element = targetElement(event, true);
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

      finishText();
      const frame = iframe.current!.getBoundingClientRect();
      const zoom = useDesign.getState().zoom;
      setMenu({
        x: frame.left + event.clientX * zoom,
        y: frame.top + event.clientY * zoom,
      });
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
        handleShortcut(event, session, finishText);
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
    const unsubscribe = useDesign.subscribe((next, previous) => {
      const geometryChanged =
        next.revision !== previous.revision ||
        next.selected !== previous.selected ||
        next.width !== previous.width ||
        next.height !== previous.height;

      if (geometryChanged) {
        schedule();
      }
    });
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
        const panWorkspace =
          (space && event.button === 0) || event.button === 1;

        if (panWorkspace) {
          startPan(event.nativeEvent, window.document, stage.current);

          return;
        }

        const clickedWorkspace =
          event.target === event.currentTarget ||
          (event.target as Element).classList.contains('canvas-workspace');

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
      <div className="canvas-workspace">
        <div
          className="canvas-footprint"
          style={{
            width: state.width * state.zoom,
            height: state.height * state.zoom,
          }}
        >
          <div className="canvas-size">
            {state.width} × {state.height} · {Math.round(state.zoom * 100)}%{' '}
            {state.preview && '· 미리보기'}
          </div>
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
            <CollaborationOverlay
              session={session}
              controller={collaboration}
            />
            <CanvasOverlays
              boxes={boxes}
              hover={hover}
              resizeStart={resizeStart}
              session={session}
            />
          </div>
        </div>
      </div>
      {menu && !state.preview && (
        <DesignContextMenu
          point={menu}
          close={() => setMenu(null)}
          session={session}
        />
      )}
    </main>
  );
}

export const DesignCanvas = memo(DesignCanvasView);
