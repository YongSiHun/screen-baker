import { applyStyle, elementById, nodeId, topElements } from './document';
import type { EditScope } from './document';
import type { DesignSession } from './session';

export function svgChild(element: Element) {
  return element.parentElement?.namespaceURI === 'http://www.w3.org/2000/svg';
}

function moveSvg(
  document: Document,
  element: HTMLElement,
  dx: number,
  dy: number,
  scope: EditScope,
) {
  const computed = document.defaultView!.getComputedStyle(element);
  const values = computed.translate.split(' ');
  const [x, y] = values.map((value) => parseFloat(value) || 0);
  applyStyle(
    document,
    [nodeId(element)],
    'translate',
    `${x + dx}px ${(y || 0) + dy}px`,
    { ...scope, scope: 'element' },
  );
}

export function movePosition(
  session: DesignSession,
  ids: string[],
  dx: number,
  dy: number,
  scope: EditScope,
) {
  session.edit((document) =>
    topElements(document, ids).forEach((element) => {
      const shape = svgChild(element);

      if (shape) {
        moveSvg(document, element, dx, dy, scope);

        return;
      }

      const computed = document.defaultView!.getComputedStyle(element);
      const positioned = ['absolute', 'fixed', 'relative', 'sticky'].includes(
        computed.position,
      );

      const inDocumentFlow = !positioned;

      if (inDocumentFlow) {
        return;
      }

      const left = positionOffset(
        computed.left,
        computed.right,
        computed.position,
      );
      const top = positionOffset(
        computed.top,
        computed.bottom,
        computed.position,
      );
      applyStyle(document, [nodeId(element)], 'left', `${left + dx}px`, {
        ...scope,
        scope: 'element',
      });
      applyStyle(document, [nodeId(element)], 'top', `${top + dy}px`, {
        ...scope,
        scope: 'element',
      });
    }),
  );
}

function gridDrop(
  session: DesignSession,
  ids: string[],
  parent: HTMLElement,
  x: number,
  y: number,
  scope: EditScope,
) {
  const computed = parent.ownerDocument.defaultView!.getComputedStyle(parent);
  const rect = parent.getBoundingClientRect();
  const columns = computed.gridTemplateColumns.split(' ').length;
  const rows = Math.max(1, computed.gridTemplateRows.split(' ').length);
  const column = String(
    Math.max(
      1,
      Math.min(
        columns,
        Math.floor((x - rect.left) / (rect.width / columns)) + 1,
      ),
    ),
  );
  const row = String(
    Math.max(
      1,
      Math.min(rows, Math.floor((y - rect.top) / (rect.height / rows)) + 1),
    ),
  );
  const individual = { ...scope, scope: 'element' as const };
  session.edit((document) => {
    applyStyle(document, ids, 'grid-column', column, individual);
    applyStyle(document, ids, 'grid-row', row, individual);
  });
}

/** Resolve nested content and empty container space to a sibling drop target. */
function flowTarget(
  element: HTMLElement,
  target: Element | null,
  x: number,
  y: number,
) {
  const parent = element.parentElement;

  while (target && target.parentElement !== parent && target !== parent) {
    target = target.parentElement;
  }

  const overSibling = target !== parent;

  if (overSibling) {
    return target;
  }

  const siblings = [...parent!.children].filter((child) => child !== element);
  const distance = (child: Element) => {
    const rect = child.getBoundingClientRect();

    return Math.hypot(
      Math.max(rect.left - x, 0, x - rect.right),
      Math.max(rect.top - y, 0, y - rect.bottom),
    );
  };

  return siblings.sort((a, b) => distance(a) - distance(b))[0] || null;
}

function blockedFlowTarget(
  element: Element,
  target: Element | null,
  ids: string[],
) {
  return !target || target === element || ids.includes(nodeId(target));
}

export function dropFlow(
  session: DesignSession,
  ids: string[],
  target: Element | null,
  x: number,
  y: number,
  scope: EditScope,
) {
  const document = session.document;
  const missingDocument = !document;

  if (missingDocument) {
    return;
  }

  const element = elementById(document, ids[0]);
  const invalidSelection = !element?.parentElement;

  if (invalidSelection) {
    return;
  }

  const parent = element!.parentElement!;
  const computed = document.defaultView!.getComputedStyle(parent);
  const grid = computed.display === 'grid';

  if (grid) {
    gridDrop(session, ids, parent, x, y, scope);

    return;
  }

  target = flowTarget(element!, target, x, y);
  const invalidTarget = blockedFlowTarget(element!, target, ids);

  if (invalidTarget) {
    return;
  }

  placeFlow(session, ids, element!.parentElement!, target!, x, y);
}

function insertionAfter(
  parent: HTMLElement,
  target: Element,
  x: number,
  y: number,
) {
  const computed = parent.ownerDocument.defaultView!.getComputedStyle(parent);
  const rect = target.getBoundingClientRect();
  const horizontal =
    computed.display.includes('flex') &&
    computed.flexDirection.startsWith('row');
  const reversed = computed.flexDirection.endsWith('reverse');
  const trailing = horizontal
    ? x > rect.left + rect.width / 2
    : y > rect.top + rect.height / 2;

  return reversed ? !trailing : trailing;
}

function placeFlow(
  session: DesignSession,
  ids: string[],
  parent: HTMLElement,
  target: Element,
  x: number,
  y: number,
) {
  const after = insertionAfter(parent, target, x, y);
  const elements = topElements(parent.ownerDocument, ids).filter(
    (item) => item.parentElement === parent,
  );
  const alreadyPlaced = after
    ? target.nextElementSibling === elements[0]
    : target.previousElementSibling === elements.at(-1);

  if (alreadyPlaced) {
    return;
  }

  session.edit(() => {
    if (after) {
      target.after(...elements);

      return;
    }

    target.before(...elements);
  });
}

export function localDelta(
  element: Element,
  dx: number,
  dy: number,
  includeSelf = true,
) {
  const shape = svgChild(element);

  if (shape) {
    const parent = element.parentElement as unknown as SVGGraphicsElement;
    const inverse = parent.getScreenCTM()!.inverse();

    return {
      x: dx * inverse.a + dy * inverse.c,
      y: dx * inverse.b + dy * inverse.d,
    };
  }

  let matrix = new DOMMatrix();
  let current: Element | null = includeSelf ? element : element.parentElement;

  while (current) {
    const transform =
      current.ownerDocument.defaultView!.getComputedStyle(current).transform;
    const transformed = transform !== 'none';

    if (transformed) {
      matrix = new DOMMatrix(transform).multiply(matrix);
    }

    current = current.parentElement;
  }

  const inverse = matrix.inverse();

  return {
    x: dx * inverse.a + dy * inverse.c,
    y: dx * inverse.b + dy * inverse.d,
  };
}

function positionOffset(leading: string, trailing: string, position: string) {
  const offset = parseFloat(leading);
  const relative = position === 'relative' && !Number.isFinite(offset);

  return relative ? -(parseFloat(trailing) || 0) : offset || 0;
}
