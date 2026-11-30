import { updateVariable } from './properties';
import { isDesignElement } from './selectability';
import {
  applyStyle,
  cloneNodes,
  directText,
  elementById,
  exportHtml,
  nodeId,
  renewIdentifiers,
  selectedElements,
  serialize,
  scopedStyle,
  setText,
  topElements,
  toggleVisibility,
} from './document';
import type { EditScope } from './document';
import { identify, MAX_BYTES, parseHtml, safeCss } from './security';

export class DesignSession {
  document: Document | null = null;
  canEdit = () => true;
  onChange: (final: boolean) => void = () => {};
  collaboration = false;
  hasUnconfirmedChanges = () => false;
  original = '';
  private dirtyCache: boolean | null = null;
  source = '';
  filename = '';
  past: string[] = [];
  future: string[] = [];
  clipboard = '';
  checkpoint: string | null = null;
  private interactive = false;
  onPreview: () => void = () => {};
  notify: () => void;
  constructor(notify: () => void) {
    this.notify = notify;
  }
  /** 현재 편집 방식의 미저장 변경 여부를 확인한다. */
  get dirty() {
    this.dirtyCache ??= Boolean(
      this.document && serialize(this.document) !== this.original,
    );

    return this.dirtyCache;
  }
  open(source: string, filename: string) {
    const result = parseHtml(source);
    this.dirtyCache = null;
    this.source = result.html;
    this.original = result.html;
    this.filename = filename;
    this.past = [];
    this.future = [];
    this.document = null;
    this.checkpoint = null;
    this.interactive = false;
    this.clipboard = '';

    return result;
  }
  attach(document: Document) {
    this.document = document;
    this.dirtyCache = null;
    this.notify();
  }
  begin(interactive = false) {
    this.checkpoint ??= this.document ? serialize(this.document) : null;
    this.interactive ||= interactive;
  }
  /** 편집 트랜잭션을 마치고 마지막 변경을 전송한다. */
  end() {
    this.finishInteractive();
    const before = this.checkpoint;
    this.dirtyCache = null;
    this.onChange(true);
    this.checkpoint = null;

    if (before) {
      this.record(before);
    }

    this.notify();
  }
  private finishInteractive() {
    const inactive = !this.interactive;

    if (inactive) {
      return;
    }

    this.interactive = false;

    try {
      this.validate();
    } catch (error) {
      const before = this.checkpoint ?? this.original;
      this.checkpoint = null;
      this.restore(before);
      throw error;
    }
  }
  record(before: string) {
    const changed = this.document && before !== serialize(this.document!);

    const unchanged = !changed;

    if (unchanged) {
      return;
    }

    this.past.push(before);
    this.future = [];

    while (
      this.past.length > 60 ||
      this.past.reduce((size, entry) => size + entry.length, 0) >
        24 * 1024 * 1024
    ) {
      this.past.shift();
    }
  }
  /** 허용된 로컬 편집을 검증하고 변경을 알린다. */
  edit(action: (document: Document) => void, snapshot?: string) {
    const isThisCanEdit1 = !this.canEdit();

    if (isThisCanEdit1) {
      return;
    }

    const document = this.document;

    const missingDocument = !document;

    if (missingDocument) {
      return;
    }

    const before = this.editSnapshot(document, snapshot);
    this.dirtyCache = null;

    try {
      this.applyEdit(action, document);
    } catch (error) {
      this.restore(before);
      throw error;
    }

    const standaloneEdit = !this.checkpoint;

    if (standaloneEdit) {
      this.record(before);
    }

    this.publishEdit();
    this.onChange(!this.checkpoint);
  }
  private applyEdit(action: (document: Document) => void, document: Document) {
    action(document);
    const validateImmediately = !this.interactive;

    if (validateImmediately) {
      this.dirtyCache = this.validate() !== this.original;
    }
  }
  private editSnapshot(document: Document, snapshot?: string) {
    const transaction = this.interactive ? this.checkpoint : null;

    return snapshot ?? transaction ?? serialize(document);
  }
  private publishEdit() {
    const previewOnly = this.interactive;

    if (previewOnly) {
      this.onPreview();

      return;
    }

    this.notify();
  }
  validate() {
    const html = this.document ? serialize(this.document) : '';
    const tooLarge =
      this.document &&
      (this.document.querySelectorAll('*').length > 10000 ||
        new Blob([html]).size > MAX_BYTES);

    if (tooLarge) {
      throw new Error('문서 또는 요소 수 제한을 초과합니다.');
    }

    return html;
  }
  restore(html: string) {
    const parsed = new DOMParser().parseFromString(html, 'text/html');
    const document = this.document;

    const missingDocument = !document;

    if (missingDocument) {
      return;
    }

    this.dirtyCache = null;
    document.head.replaceChildren(
      ...[...parsed.head.childNodes].map((node) =>
        document.importNode(node, true),
      ),
    );
    document.body.replaceWith(document.importNode(parsed.body, true));
    [...document.documentElement.attributes].forEach((attribute) =>
      document.documentElement.removeAttribute(attribute.name),
    );
    [...parsed.documentElement.attributes].forEach((attribute) =>
      document.documentElement.setAttribute(attribute.name, attribute.value),
    );
    this.notify();
  }
  /** 단독 편집의 이전 문서 상태를 복원한다. */
  undo() {
    const isThisCanEditThisCollaboration2 =
      !this.canEdit() || this.collaboration;

    if (isThisCanEditThisCollaboration2) {
      return;
    }

    const value = this.past.pop();

    const canUndo = value && this.document;

    if (canUndo) {
      this.future.push(serialize(this.document!));
      this.restore(value);
    }
  }
  /** 단독 편집에서 취소한 변경을 다시 적용한다. */
  redo() {
    const isThisCanEditThisCollaboration3 =
      !this.canEdit() || this.collaboration;

    if (isThisCanEditThisCollaboration3) {
      return;
    }

    const value = this.future.pop();

    const canRedo = value && this.document;

    if (canRedo) {
      this.past.push(serialize(this.document!));
      this.restore(value);
    }
  }
  reset() {
    this.edit(() => this.restore(this.original));
  }
  style(ids: string[], property: string, value: string, scope: EditScope) {
    this.edit((document) => applyStyle(document, ids, property, value, scope));
  }
  text(id: string, value: string) {
    this.edit((document) => {
      const element = elementById(document, id);

      if (element) {
        setText(element, value);
      }
    });
  }
  visibility(id: string) {
    this.edit((document) => toggleVisibility(document, id));
  }
  rename(id: string, name: string) {
    this.edit((document) =>
      elementById(document, id)?.setAttribute('data-sb-name', name),
    );
  }
  remove(ids: string[]) {
    this.edit((document) =>
      topElements(document, ids).forEach((element) => element.remove()),
    );
  }
  duplicate(ids: string[]) {
    let result: string[] = [];
    this.edit((document) => {
      result = cloneNodes(document, ids);
    });

    return result;
  }
  copy(ids: string[]) {
    const missingDocument = !this.document;

    if (missingDocument) {
      return;
    }

    this.clipboard = topElements(this.document!, ids)
      .map((element) => element.outerHTML)
      .join('');
  }
  cut(ids: string[]) {
    const blocked = !this.document || !this.canEdit();

    if (blocked) {
      return false;
    }

    this.copy(ids);
    this.remove(ids);

    return true;
  }
  selectAll() {
    return this.document
      ? [...this.document.body.children]
          .filter(isDesignElement)
          .map(nodeId)
          .filter(Boolean)
      : [];
  }
  group(ids: string[]) {
    let result: string[] = [];
    this.edit((document) => {
      const elements = topElements(document, ids);
      const parent = elements[0]?.parentElement;
      const valid =
        parent && elements.every((element) => element.parentElement === parent);

      if (valid) {
        const group = document.createElement('div');
        group.setAttribute('data-sb-name', '그룹');
        elements[0].before(group);
        group.append(...elements);
        identify(document);
        result = [nodeId(group)];
      }
    });

    return result.length ? result : ids;
  }
  paste(parentId?: string) {
    const empty = !this.clipboard;

    if (empty) {
      return [];
    }

    let ids: string[] = [];
    this.edit((document) => {
      const parsed = new DOMParser().parseFromString(
        this.clipboard,
        'text/html',
      );
      const nodes = [...parsed.body.children].map((node) =>
        document.importNode(node, true),
      );

      const parent = this.container(document, parentId);
      nodes.forEach((node) => parent.append(node));
      renewIdentifiers(document, nodes);
      ids = nodes.map(nodeId);
    });

    return ids;
  }
  container(document: Document, id?: string) {
    const element = id ? elementById(document, id) : null;
    const acceptsChildren =
      element &&
      !['img', 'input', 'hr', 'br', 'svg', 'path'].includes(element.localName);

    return acceptsChildren ? element : document.body;
  }
  add(tag: string, parentId?: string) {
    let id = '';
    this.edit((document) => {
      const svg = tag === 'svg';
      const element = svg
        ? document.createElementNS('http://www.w3.org/2000/svg', 'svg')
        : document.createElement(tag);
      this.initialize(element);
      this.container(document, parentId).append(element);
      identify(document);
      id = nodeId(element);
    });

    return id;
  }
  initialize(element: Element) {
    const tag = element.localName;
    const text: Record<string, string> = {
      div: '새 컨테이너',
      h1: '새 제목',
      h2: '새 제목',
      h3: '새 제목',
      h4: '새 제목',
      h5: '새 제목',
      h6: '새 제목',
      p: '새 텍스트',
      span: '새 텍스트',
      button: '버튼',
    };
    element.textContent = text[tag] || '';

    const isContainer = tag === 'div';

    if (isContainer) {
      element.setAttribute(
        'style',
        'padding:24px;min-height:80px;background:#f1f5f9',
      );
    }

    const isImage = tag === 'img';

    if (isImage) {
      element.setAttribute('alt', '이미지를 업로드해 주세요');
      element.setAttribute(
        'style',
        'width:200px;height:160px;object-fit:cover;background:#e2e8f0',
      );
    }

    const isInput = tag === 'input';

    if (isInput) {
      element.setAttribute('placeholder', '텍스트 입력');
    }

    const isSvg = tag === 'svg';

    if (isSvg) {
      this.initializeSvg(element);
    }
  }
  initializeSvg(element: Element) {
    element.setAttribute('viewBox', '0 0 24 24');
    element.setAttribute('width', '32');
    element.setAttribute('height', '32');
    element.innerHTML =
      '<path fill="currentColor" d="m12 2 3 6 7 1-5 5 1 8-6-4-6 4 1-8-5-5 7-1z"/>';
  }
  reorder(ids: string[], direction: number) {
    this.edit((document) =>
      topElements(document, ids).forEach((element) => {
        const sibling =
          direction < 0
            ? element.previousElementSibling
            : element.nextElementSibling;

        const missingSibling = !sibling;

        if (missingSibling) {
          return;
        }

        const moveEarlier = direction < 0;

        if (moveEarlier) {
          sibling.before(element);

          return;
        }

        sibling.after(element);
      }),
    );
  }
  reparent(ids: string[], parentId: string) {
    this.edit((document) => {
      const parent = this.container(document, parentId);
      const valid = topElements(document, ids).filter(
        (element) => element !== parent && !element.contains(parent),
      );
      valid.forEach((element) => parent.append(element));
    });
  }
  variable(name: string, value: string) {
    const valid = /^--[\w-]+$/.test(name) && safeCss(value);

    const invalidVariable = !valid;

    if (invalidVariable) {
      throw new Error('유효한 CSS 변수 값을 입력해 주세요.');
    }

    this.edit((document) => updateVariable(document, name, value));
  }
  html() {
    return this.document ? exportHtml(this.document) : '';
  }
  free(ids: string[], scope: EditScope) {
    this.edit((document) =>
      selectedElements(document, ids).forEach((element) => {
        const alreadyFree = element.hasAttribute('data-sb-free');

        if (alreadyFree) {
          return;
        }

        const individual = { ...scope, scope: 'element' as const };
        const previous = scopedStyle(document, nodeId(element), individual);
        const properties = [
          'position',
          'left',
          'top',
          'width',
          'height',
          'margin-top',
          'margin-right',
          'margin-bottom',
          'margin-left',
          'box-sizing',
        ];
        element.setAttribute(
          'data-sb-free',
          JSON.stringify({
            scope: individual,
            values: Object.fromEntries(
              properties.map((property) => [
                property,
                previous.getPropertyValue(property),
              ]),
            ),
          }),
        );
        const rect = element.getBoundingClientRect();
        const parent = element.offsetParent as HTMLElement | null;
        const origin = parent?.getBoundingClientRect() || { left: 0, top: 0 };
        const values = {
          position: 'absolute',
          left: `${rect.left - origin.left + (parent?.scrollLeft || 0)}px`,
          top: `${rect.top - origin.top + (parent?.scrollTop || 0)}px`,
          width: `${rect.width}px`,
          height: `${rect.height}px`,
          margin: '0',
          'box-sizing': 'border-box',
        };
        Object.entries(values).forEach(([property, value]) =>
          applyStyle(document, [nodeId(element)], property, value, {
            ...scope,
            scope: 'element',
          }),
        );
      }),
    );
  }
  restoreLayout(ids: string[]) {
    this.edit((document) =>
      selectedElements(document, ids).forEach((element) => {
        const saved = element.getAttribute('data-sb-free');

        const missingLayout = !saved;

        if (missingLayout) {
          return;
        }

        const { scope, values } = JSON.parse(saved) as {
          scope: EditScope;
          values: Record<string, string>;
        };
        applyStyle(document, [nodeId(element)], 'margin', '', scope);
        Object.entries(values).forEach(([property, value]) =>
          applyStyle(document, [nodeId(element)], property, value, scope),
        );
        element.removeAttribute('data-sb-free');
      }),
    );
  }
  editableText(id: string) {
    const element = this.document && elementById(this.document, id);

    return element ? directText(element) : '';
  }
}
