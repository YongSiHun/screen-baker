import type { DesignSession } from './session';

/** Edit the rendered text, excluding temporary editor attributes from history. */
export function editInlineText(
  element: HTMLElement,
  session: DesignSession,
  point?: { x: number; y: number },
) {
  const unsupported =
    !session.canEdit() ||
    ['body', 'img', 'input', 'svg', 'path', 'hr', 'br'].includes(
      element.localName,
    );

  if (unsupported) {
    return () => {};
  }

  const original = [...element.childNodes].map((node) => node.cloneNode(true));
  const previous = element.getAttribute('contenteditable');
  let finished = false;
  const document = element.ownerDocument;
  const view = document.defaultView as Window & typeof globalThis;
  const sheet = new view.CSSStyleSheet();
  sheet.replaceSync(`
    [data-sb-text-edit], [data-sb-text-edit] * {
      caret-color: #2563eb !important;
      cursor: text !important;
      user-select: text !important;
      -webkit-user-select: text !important;
    }
  `);
  // Constructed sheets stay out of history, exports and collaboration snapshots.
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  session.begin(true);
  const clean = () => {
    element.removeAttribute('contenteditable');
    element.removeAttribute('data-sb-text-edit');
  };

  const beforeInput = (event: InputEvent) => {
    const locked = !session.canEdit();

    if (locked) {
      event.preventDefault();

      return;
    }
  };

  const input = () => {
    session.edit(() => {});
  };

  const finish = () => {
    if (finished) {
      return;
    }

    finished = true;
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
      (current) => current !== sheet,
    );
    clean();
    element.removeEventListener('beforeinput', beforeInput);
    element.removeEventListener('input', input);
    element.removeEventListener('keydown', keydown);
    element.removeEventListener('blur', finish);
    session.end();

    const hadEditableAttribute = previous !== null;

    if (hadEditableAttribute) {
      element.setAttribute('contenteditable', previous);
    }
  };

  const keydown = (event: KeyboardEvent) => {
    const cancel = event.key === 'Escape';
    const submit =
      event.key === 'Enter' && !event.shiftKey && !event.isComposing;

    if (cancel) {
      element.replaceChildren(...original);
    }

    const complete = cancel || submit;

    if (complete) {
      event.preventDefault();
      event.stopPropagation();
      finish();
      element.blur();
    }
  };

  element.setAttribute('contenteditable', 'plaintext-only');
  element.setAttribute('data-sb-text-edit', '');
  element.addEventListener('beforeinput', beforeInput);
  element.addEventListener('input', input);
  element.addEventListener('keydown', keydown);
  element.addEventListener('blur', finish);
  view.focus();
  element.focus({ preventScroll: true });
  const selection = element.ownerDocument.getSelection();
  const range = caretRange(element, point);
  selection?.removeAllRanges();
  selection?.addRange(range);

  return finish;
}

function caretRange(element: HTMLElement, point?: { x: number; y: number }) {
  const document = element.ownerDocument;
  const clicked = point && document.caretRangeFromPoint?.(point.x, point.y);
  const inside = clicked && element.contains(clicked.startContainer);

  if (inside) {
    clicked.collapse(true);

    return clicked;
  }

  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);

  return range;
}
