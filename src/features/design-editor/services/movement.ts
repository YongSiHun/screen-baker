import { applyStyle, elementById, nodeId, selectedElements } from './document';
import type { EditScope } from './document';
import type { DesignSession } from './session';
export function movePosition(
  session: DesignSession,
  ids: string[],
  dx: number,
  dy: number,
  scope: EditScope,
) {
  session.edit((document) =>
    selectedElements(document, ids).forEach((element) => {
      const computed = document.defaultView!.getComputedStyle(element);
      const positioned = ['absolute', 'fixed', 'relative', 'sticky'].includes(
        computed.position,
      );

      const inDocumentFlow = !positioned;

      if (inDocumentFlow) {
        return;
      }

      const left = parseFloat(computed.left) || 0;
      const top = parseFloat(computed.top) || 0;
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
  session.begin();
  session.style(
    ids,
    'grid-column',
    String(
      Math.max(
        1,
        Math.min(
          columns,
          Math.floor((x - rect.left) / (rect.width / columns)) + 1,
        ),
      ),
    ),
    scope,
  );
  session.style(
    ids,
    'grid-row',
    String(
      Math.max(
        1,
        Math.min(rows, Math.floor((y - rect.top) / (rect.height / rows)) + 1),
      ),
    ),
    scope,
  );
  session.end();
}

function validDrop(
  element: HTMLElement | null,
  target: Element | null,
): boolean {
  return Boolean(
    element &&
    target &&
    element !== target &&
    !element.contains(target) &&
    target.parentElement === element.parentElement,
  );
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
  const valid = validDrop(element, target);
  const invalidSelection = !valid;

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

  const rect = target!.getBoundingClientRect();
  const horizontal =
    computed.display.includes('flex') &&
    computed.flexDirection.startsWith('row');
  const after = horizontal
    ? x > rect.left + rect.width / 2
    : y > rect.top + rect.height / 2;
  session.edit(() => {
    if (after) {
      target!.after(element!);

      return;
    }

    target!.before(element!);
  });
}

export function localDelta(element: Element, dx: number, dy: number) {
  let matrix = new DOMMatrix();
  let current: Element | null = element;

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
