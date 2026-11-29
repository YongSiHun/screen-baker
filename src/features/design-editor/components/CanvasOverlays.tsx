import type { OverlayProps } from '../types/canvas';
import { useShallow } from 'zustand/react/shallow';
import { useDesign } from '../stores/useDesign';
export function CanvasOverlays({
  boxes,
  hover,
  resizeStart,
  session,
}: OverlayProps) {
  const state = useDesign(
    useShallow((s) => ({
      preview: s.preview,
      width: s.width,
      height: s.height,
      selected: s.selected,
    })),
  );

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
    </div>
  );
}
