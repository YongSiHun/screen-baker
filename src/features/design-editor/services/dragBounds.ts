/** Retain a handle-sized area inside the viewport and clipping parents. */
export function visibleDragDelta(element: Element, dx: number, dy: number) {
  const document = element.ownerDocument;
  const bounds = {
    left: 0,
    top: 0,
    right: document.documentElement.clientWidth,
    bottom: document.documentElement.clientHeight,
  };
  let parent = element.parentElement;

  while (parent) {
    intersectClip(parent, bounds);
    parent = parent.parentElement;
  }

  const rect = element.getBoundingClientRect();
  const visibleX = Math.min(16, rect.width);
  const visibleY = Math.min(16, rect.height);

  return {
    x: clampDelta(
      dx,
      bounds.left + visibleX - rect.right,
      bounds.right - visibleX - rect.left,
    ),
    y: clampDelta(
      dy,
      bounds.top + visibleY - rect.bottom,
      bounds.bottom - visibleY - rect.top,
    ),
  };
}

function clampDelta(delta: number, min: number, max: number) {
  return Math.max(Math.min(0, min), Math.min(Math.max(0, max), delta));
}

function intersectClip(
  element: Element,
  bounds: { left: number; top: number; right: number; bottom: number },
) {
  const computed = element.ownerDocument.defaultView!.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  const clipsX = /hidden|clip|auto|scroll/.test(computed.overflowX);
  const clipsY = /hidden|clip|auto|scroll/.test(computed.overflowY);

  if (clipsX) {
    bounds.left = Math.max(bounds.left, rect.left);
    bounds.right = Math.min(bounds.right, rect.right);
  }

  if (clipsY) {
    bounds.top = Math.max(bounds.top, rect.top);
    bounds.bottom = Math.min(bounds.bottom, rect.bottom);
  }
}
