import { useLayoutEffect } from 'react';
import type { RefObject } from 'react';

/** Keep the document centered when its viewport, zoom, or surrounding panels change. */
export function useCanvasCenter(
  stage: RefObject<HTMLDivElement | null>,
  source: string,
  width: number,
  height: number,
) {
  useLayoutEffect(() => {
    const viewport = stage.current;
    const missingViewport = !viewport;

    if (missingViewport) {
      return;
    }

    const center = () => {
      viewport.scrollLeft = (viewport.scrollWidth - viewport.clientWidth) / 2;
      viewport.scrollTop = (viewport.scrollHeight - viewport.clientHeight) / 2;
    };

    center();
    const observer = new ResizeObserver(center);
    observer.observe(viewport);

    return () => observer.disconnect();
  }, [stage, source, width, height]);
}
