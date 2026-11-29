import { NODE_ATTRIBUTE } from '../constants/security';
export const nodeId = (element: Element) =>
  element.getAttribute(NODE_ATTRIBUTE) || '';
export const elementById = (document: Document, id: string) =>
  document.querySelector<HTMLElement>(
    `[${NODE_ATTRIBUTE}="${CSS.escape(id)}"]`,
  );
export const selectedElements = (document: Document, ids: string[]) =>
  ids
    .map((id) => elementById(document, id))
    .filter((element): element is HTMLElement => Boolean(element));
export function serialize(document: Document) {
  const editing = document.querySelector('[data-sb-text-edit]');
  const root = editing
    ? (document.documentElement.cloneNode(true) as HTMLElement)
    : document.documentElement;
  root.querySelectorAll('[data-sb-text-edit]').forEach(cleanTextEditor);

  return '<!DOCTYPE html>\n' + root.outerHTML;
}

export function cleanTextEditor(element: Element) {
  element.removeAttribute('contenteditable');
  element.removeAttribute('data-sb-text-edit');
}

export function setText(element: HTMLElement, value: string) {
  const input = element.localName === 'input';

  if (input) {
    element.setAttribute('value', value);

    return;
  }

  const nodes = [...element.childNodes].filter(
    (node) => node.nodeType === Node.TEXT_NODE,
  );
  const first = nodes[0];

  if (first) {
    first.textContent = value;
    nodes.slice(1).forEach((node) => {
      node.textContent = '';
    });

    return;
  }

  element.prepend(element.ownerDocument.createTextNode(value));
}

export function directText(element: HTMLElement) {
  const input = element.localName === 'input';

  if (input) {
    return element.getAttribute('value') || '';
  }

  return [...element.childNodes]
    .filter((node) => node.nodeType === Node.TEXT_NODE)
    .map((node) => node.textContent)
    .join('');
}

export function toggleVisibility(document: Document, id: string) {
  const element = elementById(document, id);
  const missingElement = !element;

  if (missingElement) {
    return;
  }

  const hidden = element.style.display === 'none';
  const previous = element.style.display;
  element.style.display = hidden
    ? element.getAttribute('data-sb-display') || ''
    : 'none';
  element.setAttribute('data-sb-display', hidden ? '' : previous);
}
