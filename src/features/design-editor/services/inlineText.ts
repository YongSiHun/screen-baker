import { serialize } from './document';
import type { DesignSession } from './session';

/** Edit the rendered text, excluding temporary editor attributes from history. */
export function editInlineText(element: HTMLElement, session: DesignSession) {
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
  let snapshot = serialize(element.ownerDocument);
  let finished = false;
  session.begin();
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

    snapshot = serialize(element.ownerDocument);
  };

  const input = () => {
    session.edit(() => {}, snapshot);
    snapshot = serialize(element.ownerDocument);
  };

  const finish = () => {
    if (finished) {
      return;
    }

    finished = true;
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
  element.focus();
  const selection = element.ownerDocument.getSelection();
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  selection?.removeAllRanges();
  selection?.addRange(range);

  return finish;
}
