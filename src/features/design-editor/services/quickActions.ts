import {
  applyStyle,
  nodeId,
  selectedElements,
  type EditScope,
} from './document';
import type { DesignSession } from './session';

/** Apply one design action as a single undoable change, preserving edit scope. */
export function applyStyles(
  session: DesignSession,
  ids: string[],
  values: Record<string, string>,
  scope: EditScope,
) {
  session.edit((document) => {
    for (const [property, value] of Object.entries(values)) {
      applyStyle(document, ids, property, value, scope);
    }
  });
}

/** Match rendered sizes to the first selected element without changing layout mode. */
export function matchSize(
  session: DesignSession,
  ids: string[],
  dimension: 'width' | 'height',
  scope: EditScope,
) {
  const elements = session.document
    ? selectedElements(session.document, ids)
    : [];
  const insufficient = elements.length < 2;

  if (insufficient) {
    return;
  }

  const reference = elements[0].getBoundingClientRect()[dimension];
  applyStyles(
    session,
    elements.map(nodeId),
    {
      'box-sizing': 'border-box',
      [dimension]: `${reference}px`,
    },
    scope,
  );
}

const APPEARANCE = [
  'color',
  'background-color',
  'background-image',
  'background-size',
  'background-position',
  'background-repeat',
  'font-family',
  'font-size',
  'font-weight',
  'line-height',
  'letter-spacing',
  'text-align',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-radius',
  'box-shadow',
  'opacity',
];

export function copyAppearance(element: HTMLElement) {
  const computed = element.ownerDocument.defaultView!.getComputedStyle(element);

  return Object.fromEntries(
    APPEARANCE.map((property) => [
      property,
      computed.getPropertyValue(property),
    ]),
  );
}
