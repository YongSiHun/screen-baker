/** Resources stay in the document without becoming movable layers. */
const resources =
  'style,title,meta,link,defs,linearGradient,radialGradient,stop,clipPath,mask,pattern,symbol,marker,filter';

export function isDesignElement(element: Element): boolean {
  return (
    !element.closest(resources) &&
    !element.parentElement?.closest('svg[aria-hidden="true"],svg.icon')
  );
}

export function canMoveElement(element: Element): boolean {
  const root =
    element === element.ownerDocument.body ||
    element === element.ownerDocument.documentElement;
  const movable = !root && isDesignElement(element);

  return movable && hasVisibleBox(element);
}

function hasVisibleBox(element: Element) {
  const computed = element.ownerDocument.defaultView!.getComputedStyle(element);
  const rect = element.getBoundingClientRect();

  const visibleBox =
    computed.display !== 'contents' &&
    computed.visibility !== 'hidden' &&
    rect.width > 0 &&
    rect.height > 0;

  return visibleBox;
}

/** Anchored and inline elements move without rewriting their size or offsets. */
export function needsTranslation(element: Element): boolean {
  const view = element.ownerDocument.defaultView!;
  const computed = view.getComputedStyle(element);
  const anchored = ['absolute', 'fixed', 'sticky'].includes(computed.position);
  const inline = computed.display === 'inline';
  const translated = computed.translate !== 'none';

  return anchored || inline || translated;
}
