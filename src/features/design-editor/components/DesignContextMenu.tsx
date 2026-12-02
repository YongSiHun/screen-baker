import { useShallow } from 'zustand/react/shallow';
import { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDesign } from '../stores/useDesign';
import type { DesignSession } from '../services/session';

export function DesignContextMenu({
  point,
  close,
  session,
}: {
  point: { x: number; y: number };
  close: () => void;
  session: DesignSession;
}) {
  const state = useDesign(
    useShallow((s) => ({ selected: s.selected, select: s.select })),
  );
  const menu = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState(point);
  useLayoutEffect(() => {
    const element = menu.current!;
    const rect = element.getBoundingClientRect();
    setPosition({
      x: Math.max(8, Math.min(point.x, innerWidth - rect.width - 8)),
      y: Math.max(8, Math.min(point.y, innerHeight - rect.height - 8)),
    });
    const outside = (event: Event) => {
      const elsewhere = !element.contains(event.target as Node);

      if (elsewhere) {
        close();
      }
    };

    const keydown = (event: KeyboardEvent) => {
      const escape = event.key === 'Escape';

      if (escape) {
        close();
      }
    };

    const documents = [document, session.document].filter(
      Boolean,
    ) as Document[];
    documents.forEach((document) => {
      document.addEventListener('pointerdown', outside, true);
      document.addEventListener('keydown', keydown, true);
    });

    return () =>
      documents.forEach((document) => {
        document.removeEventListener('pointerdown', outside, true);
        document.removeEventListener('keydown', keydown, true);
      });
  }, [point, close, session]);
  const run = (action: () => void) => {
    action();
    close();
  };

  return createPortal(
    <div
      ref={menu}
      className="design-context"
      style={{ left: position.x, top: position.y }}
    >
      <button onClick={() => run(() => session.copy(state.selected))}>
        복사 <small>Ctrl+C</small>
      </button>
      <button
        disabled={!session.clipboard || !session.canEdit()}
        onClick={() =>
          run(() => state.select(session.paste(state.selected[0])))
        }
      >
        붙여넣기 <small>Ctrl+V</small>
      </button>
      <button
        disabled={!session.canEdit()}
        onClick={() =>
          run(() => {
            const cut = session.cut(state.selected);

            if (cut) {
              state.select([]);
            }
          })
        }
      >
        잘라내기 <small>Ctrl+X</small>
      </button>
      <button
        disabled={!session.canEdit()}
        onClick={() =>
          run(() => {
            session.remove(state.selected);
            state.select([]);
          })
        }
      >
        삭제 <small>Delete</small>
      </button>
    </div>,
    document.querySelector('.design-editor') || document.body,
  );
}
