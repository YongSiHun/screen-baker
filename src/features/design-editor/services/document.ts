import { NODE_ATTRIBUTE, safeCss } from './security';
export type EditScope = {
  scope: 'element' | 'class';
  className: string;
  responsive: boolean;
  width: number;
  media?: string;
};
export type Layer = {
  id: string;
  name: string;
  tag: string;
  depth: number;
  parent: string | null;
  hidden: boolean;
};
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

function cleanTextEditor(element: Element) {
  element.removeAttribute('contenteditable');
  element.removeAttribute('data-sb-text-edit');
}

export function layerName(element: Element) {
  return (
    element.getAttribute('data-sb-name') ||
    [
      element.localName,
      element.id && '#' + element.id,
      element
        .getAttribute('class')
        ?.split(/\s+/)
        .slice(0, 2)
        .map((name) => '.' + name)
        .join(''),
      element.textContent?.trim().slice(0, 28),
    ]
      .filter(Boolean)
      .join(' ')
  );
}

function depthOf(element: Element) {
  let depth = 0;
  let parent = element.parentElement;

  while (parent && parent !== element.ownerDocument.body) {
    depth++;
    parent = parent.parentElement;
  }

  return element === element.ownerDocument.body ? 0 : depth + 1;
}

export function layers(document: Document): Layer[] {
  return [
    document.body,
    ...document.body.querySelectorAll<HTMLElement>('*'),
  ].map((element) => ({
    id: nodeId(element),
    name: layerName(element),
    tag: element.localName,
    depth: depthOf(element),
    parent: element.parentElement?.getAttribute(NODE_ATTRIBUTE) || null,
    hidden: element.style?.display === 'none',
  }));
}

/** 협업에서도 동일한 식별자를 유지할 편집 스타일시트를 준비한다. */
function editSheet(document: Document) {
  let style = document.head.querySelector<HTMLStyleElement>(
    'style[data-sb-edits]',
  );

  const missingEditSheet = !style;

  if (missingEditSheet) {
    style = document.createElement('style');
    style.setAttribute('data-sb-edits', '');
    const shared = document.documentElement.hasAttribute(
      'data-sb-collaboration',
    );

    initializeEditSheet(style, shared);
    document.head.insertBefore(style, document.head.querySelector('style'));
  }

  return style!;
}

/** 편집 방식에 맞는 공통 스타일 식별자를 초기화한다. */
function initializeEditSheet(style: HTMLStyleElement, shared: boolean) {
  if (shared) {
    style.setAttribute(NODE_ATTRIBUTE, 'sb-collaboration-edits');
  }

  style.textContent =
    '@layer ' +
    (shared ? 'baker-collaboration' : 'baker-' + crypto.randomUUID()) +
    ' {}';
}

function getRule(sheet: CSSGroupingRule, selector: string) {
  const existing = [...sheet.cssRules].find(
    (rule) => (rule as CSSStyleRule).selectorText === selector,
  ) as CSSStyleRule | undefined;

  if (existing) {
    return existing;
  }

  const firstMedia = [...sheet.cssRules].findIndex((rule) => rule.type === 4);
  const insertion = firstMedia < 0 ? sheet.cssRules.length : firstMedia;
  const index = sheet.insertRule(`${selector} {}`, insertion);

  return sheet.cssRules[index] as CSSStyleRule;
}

function responsiveGroup(sheet: CSSGroupingRule, media: string) {
  const existing = [...sheet.cssRules].find(
    (rule) => rule.type === 4 && (rule as CSSMediaRule).conditionText === media,
  ) as CSSMediaRule | undefined;

  if (existing) {
    return existing;
  }

  const index = sheet.insertRule(`@media ${media} {}`, sheet.cssRules.length);

  return sheet.cssRules[index] as CSSMediaRule;
}

function validateStyle(property: string, value: string) {
  const invalid =
    !safeCss(value) || (value !== '' && !CSS.supports(property, value));

  if (invalid) {
    throw new Error('유효한 CSS 값 또는 내장 리소스를 입력해 주세요.');
  }
}

function styleSelectors(document: Document, ids: string[], scope: EditScope) {
  const elements = selectedElements(document, ids);
  const shared = scope.scope === 'class';
  const individualScope = !shared;

  if (individualScope) {
    return elements.map(
      (element) => `[${NODE_ATTRIBUTE}="${nodeId(element)}"]`,
    );
  }

  const valid =
    scope.className &&
    elements.every((element) => element.classList.contains(scope.className));
  const invalidSelection = !valid;

  if (invalidSelection) {
    throw new Error('선택된 요소의 공통 클래스를 선택해 주세요.');
  }

  return ['.' + CSS.escape(scope.className)];
}

function editLayer(style: HTMLStyleElement) {
  return style.sheet!.cssRules[0] as CSSGroupingRule;
}

function hasActiveEdit(
  rules: CSSRuleList,
  element: HTMLElement,
  property: string,
): boolean {
  return [...rules].some((rule) => {
    const group = rule as CSSGroupingRule;
    const hasGroupedRules = rule.type !== 1 && group.cssRules;

    if (hasGroupedRules) {
      return hasActiveEdit(group.cssRules, element, property);
    }

    const style = rule as CSSStyleRule;

    return Boolean(
      style.selectorText &&
      !style.selectorText.startsWith(':where(') &&
      element.matches(style.selectorText) &&
      style.style.getPropertyValue(property),
    );
  });
}

function inlinePriority(
  element: HTMLElement,
  property: string,
  layer: CSSGroupingRule,
) {
  const records = JSON.parse(
    element.getAttribute('data-sb-priority') || '{}',
  ) as Record<string, string>;
  const important = element.style.getPropertyPriority(property) === 'important';

  if (important) {
    records[property] = element.style.getPropertyValue(property);
  }

  const original = records[property];
  const missingOriginalPriority = !original;

  if (missingOriginalPriority) {
    return;
  }

  const selector = `:where([${NODE_ATTRIBUTE}="${nodeId(element)}"])`;
  const fallback = getRule(layer, selector);
  const active = hasActiveEdit(layer.cssRules, element, property);

  if (active) {
    fallback.style.setProperty(property, original, 'important');
    element.style.setProperty(property, original);
    element.setAttribute('data-sb-priority', JSON.stringify(records));

    return;
  }

  element.style.setProperty(property, original, 'important');
  fallback.style.removeProperty(property);
  delete records[property];
  element.setAttribute('data-sb-priority', JSON.stringify(records));
}

function updateInlinePriorities(
  document: Document,
  selectors: string[],
  property: string,
  layer: CSSGroupingRule,
) {
  selectors.forEach((selector) =>
    [...document.querySelectorAll<HTMLElement>(selector)].forEach((element) =>
      inlinePriority(element, property, layer),
    ),
  );
}

export function applyStyle(
  document: Document,
  ids: string[],
  property: string,
  value: string,
  scope: EditScope,
) {
  validateStyle(property, value);
  const selectors = styleSelectors(document, ids, scope);
  const style = editSheet(document);
  const sheet = editLayer(style);
  const group = scope.responsive
    ? responsiveGroup(
        sheet,
        scope.media || responsiveMedia(document, scope.width),
      )
    : sheet;
  selectors.forEach((selector) =>
    getRule(group, selector).style.setProperty(property, value, 'important'),
  );
  updateInlinePriorities(document, selectors, property, sheet);
  style.textContent = [...style.sheet!.cssRules]
    .map((rule) => rule.cssText)
    .join('\n');
}

export function scopedStyle(document: Document, id: string, scope: EditScope) {
  const sheet = editLayer(editSheet(document));
  const group = scope.responsive
    ? responsiveGroup(
        sheet,
        scope.media || responsiveMedia(document, scope.width),
      )
    : sheet;

  return getRule(group, '[data-sb-node="' + id + '"]').style;
}

export function exportHtml(document: Document) {
  const clone = document.documentElement.cloneNode(true) as HTMLElement;
  const edits = clone.querySelector<HTMLStyleElement>('style[data-sb-edits]');
  [...clone.querySelectorAll(`[${NODE_ATTRIBUTE}]`)].forEach((element) =>
    cleanExportNode(element, edits),
  );
  clone
    .querySelectorAll('[data-sb-edits]')
    .forEach((element) => element.removeAttribute('data-sb-edits'));

  return '<!DOCTYPE html>\n' + clone.outerHTML;
}

function cleanExportNode(element: Element, edits: HTMLStyleElement | null) {
  const editing = element.hasAttribute('data-sb-text-edit');

  if (editing) {
    cleanTextEditor(element);
  }

  const id = nodeId(element);
  const selector = `[${NODE_ATTRIBUTE}="${id}"]`;
  const referenced = Boolean(edits?.textContent?.includes(selector));

  const hasScopedEdits = referenced && edits;

  if (hasScopedEdits) {
    const className = 'baker-' + id;
    element.classList.add(className);
    edits.textContent = edits.textContent!.replaceAll(
      selector,
      '.' + className,
    );
  }

  [...element.attributes]
    .filter((attribute) => attribute.name.startsWith('data-sb-'))
    .forEach((attribute) => element.removeAttribute(attribute.name));
}

export function topElements(document: Document, ids: string[]) {
  return selectedElements(document, ids).filter(
    (element) =>
      element !== document.body &&
      !ids.some((id) => {
        const parent = elementById(document, id);

        return parent !== element && Boolean(parent?.contains(element));
      }),
  );
}

export function renewIdentifiers(document: Document, nodes: Element[]) {
  const mapping = new Map<string, string>();
  nodes
    .flatMap((node) => [node, ...node.querySelectorAll('*')])
    .forEach((node) => {
      const old = nodeId(node);
      const id = crypto.randomUUID();
      mapping.set(old, id);
      node.setAttribute(NODE_ATTRIBUTE, id);
    });
  const style = document.head.querySelector<HTMLStyleElement>(
    'style[data-sb-edits]',
  );

  if (style) {
    const layer = editLayer(style);
    [...layer.cssRules].forEach((rule) => copyIntoLayer(rule, layer, mapping));
    style.textContent = [...style.sheet!.cssRules]
      .map((rule) => rule.cssText)
      .join('\n');
  }
}

function copyRule(rule: CSSRule, mapping: Map<string, string>): string {
  const group = rule as CSSMediaRule;
  const media = rule.type === 4;

  if (media) {
    const children = [...group.cssRules]
      .map((child) => copyRule(child, mapping))
      .filter(Boolean)
      .join('\n');

    return children ? `@media ${group.conditionText} {${children}}` : '';
  }

  const style = rule as CSSStyleRule;
  const selector = style.selectorText;
  const missingSelector = !selector;

  if (missingSelector) {
    return '';
  }

  const found = [...mapping].find(([old]) =>
    selector.includes(`[${NODE_ATTRIBUTE}="${old}"]`),
  );
  const unrelatedRule = !found;

  if (unrelatedRule) {
    return '';
  }

  const replacement = selector.replaceAll(
    `[${NODE_ATTRIBUTE}="${found[0]}"]`,
    `[${NODE_ATTRIBUTE}="${found[1]}"]`,
  );

  return `${replacement} {${style.style.cssText}}`;
}

export function cloneNodes(document: Document, ids: string[]) {
  const clones = topElements(document, ids).map((element) => {
    const clone = element.cloneNode(true) as HTMLElement;
    element.after(clone);

    return clone;
  });
  renewIdentifiers(document, clones);

  return clones.map(nodeId);
}

export function responsiveMedia(document: Document, width: number): string {
  const fallback =
    width < 768
      ? '(max-width: 767px)'
      : width < 1024
        ? '(min-width: 768px) and (max-width: 1023px)'
        : '(min-width: 1024px)';
  const rules = [...document.styleSheets]
    .filter(
      (sheet) => !(sheet.ownerNode as Element)?.hasAttribute('data-sb-edits'),
    )
    .flatMap((sheet) => [...sheet.cssRules]);
  const matches = rules.filter((rule) => matchingWidthMedia(rule, document));

  return (
    (matches.at(-1) as CSSMediaRule | undefined)?.conditionText || fallback
  );
}

function matchingWidthMedia(rule: CSSRule, document: Document) {
  const media = rule as CSSMediaRule;

  return (
    rule.type === 4 &&
    /width/.test(media.conditionText) &&
    document.defaultView!.matchMedia(media.conditionText).matches
  );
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

function copyIntoLayer(
  rule: CSSRule,
  layer: CSSGroupingRule,
  mapping: Map<string, string>,
) {
  const media = rule.type === 4;

  if (media) {
    const source = rule as CSSMediaRule;
    const target = responsiveGroup(layer, source.conditionText);
    [...source.cssRules]
      .map((child) => copyRule(child, mapping))
      .filter(Boolean)
      .forEach((text) => target.insertRule(text, target.cssRules.length));

    return;
  }

  const text = copyRule(rule, mapping);
  const emptyRule = !text;

  if (emptyRule) {
    return;
  }

  const firstMedia = [...layer.cssRules].findIndex((child) => child.type === 4);
  const index = firstMedia < 0 ? layer.cssRules.length : firstMedia;
  layer.insertRule(text, index);
}
