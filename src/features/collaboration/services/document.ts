import type { DocumentState } from '../protocol';
import { renderDocument } from '../protocol';
import { parseHtml } from '../../design-editor/services/security';
import type { DesignSession } from '../../design-editor/services/session';
/** 공유 중 유지할 요소 식별자를 확보한다. */
function identifier(element: Element) {
  const root = ['html', 'head', 'body'].includes(element.localName);

  if (root) {
    return element.localName;
  }

  let id = element.getAttribute('data-sb-node');

  const idMissing = !id;

  if (idMissing) {
    id = crypto.randomUUID();
    element.setAttribute('data-sb-node', id);
  }

  return id!;
}

/** CSS 규칙의 순서와 중복 선택자를 기록한다. */
function readRules(
  rules: CSSRuleList,
  node: Record<string, string>,
  path: string[] = [],
) {
  const occurrences = new Map<string, number>();
  [...rules].forEach((rule, index) => {
    const header = rule.cssText.split('{')[0].trim();
    const occurrence = occurrences.get(header) || 0;
    occurrences.set(header, occurrence + 1);
    const segment = JSON.stringify([header, occurrence]);
    const nextPath = [...path, segment];
    node['rule-order:' + JSON.stringify(nextPath)] = String(index);
    readRule(rule, node, path, segment);
  });
}

/** CSS 선언과 그룹 규칙을 구분한다. */
function readRule(
  rule: CSSRule,
  node: Record<string, string>,
  path: string[],
  segment: string,
) {
  const styled = rule as CSSStyleRule;
  const ordinaryStyle = Boolean(styled.style && styled.selectorText);

  if (ordinaryStyle) {
    readStyle(styled, node, [...path, segment]);

    return;
  }

  const grouped = rule as CSSGroupingRule;
  const hasChildren = Boolean(grouped.cssRules);

  if (hasChildren) {
    const groupPath = [...path, segment];
    const groups = JSON.parse(node.groups || '[]') as string[][];
    groups.push(groupPath);
    node.groups = JSON.stringify(groups);
    readRules(grouped.cssRules, node, groupPath);

    return;
  }

  node['raw-rule:' + JSON.stringify([...path, segment])] = rule.cssText;
}

/** Temporary text editing controls stay local to the editor. */
function capturedAttribute(element: Element, name: string) {
  const transient =
    element.hasAttribute('data-sb-text-edit') &&
    ['contenteditable', 'data-sb-text-edit'].includes(name);

  return !transient && name !== 'style' && name !== 'data-sb-priority';
}

/** DOM 요소를 필드 단위 상태로 변환한다. */
function captureNode(element: Element): Record<string, string> {
  const node: Record<string, string> = {
    tag: element.localName,
    parent: element.parentElement ? identifier(element.parentElement) : '',
    order: String(
      element.parentElement
        ? [...element.parentElement.children].indexOf(element)
        : 0,
    ),
  };
  [...element.attributes]
    .filter(({ name }) => capturedAttribute(element, name))
    .forEach(({ name, value }) => {
      node['attr:' + name] = value;
    });
  captureInline(element, node);
  const style = element as HTMLStyleElement;

  const styleSheet = element.localName === 'style' && style.sheet;

  if (styleSheet) {
    readRules(style.sheet.cssRules, node);

    return node;
  }

  const texts: Record<string, string> = {};
  [...element.childNodes]
    .filter((child) => child.nodeType === 3)
    .forEach((child) => {
      const next = nextElement(child);
      const key = next ? identifier(next) : 'end';
      texts[key] = (texts[key] || '') + child.textContent;
    });
  Object.entries(texts).forEach(([key, value]) => {
    node['text:' + key] = value;
  });

  return node;
}

/** 텍스트 구간 뒤의 요소를 찾는다. */
function nextElement(child: Node) {
  let next = child.nextSibling;

  while (next && next.nodeType !== 1) {
    next = next.nextSibling;
  }

  return next as Element | null;
}

/** 편집 DOM을 전송 가능한 상태로 정규화한다. */
export function captureDocument(document: Document): DocumentState {
  [...document.querySelectorAll('*')].forEach(identifier);

  // A stable edit sheet/layer prevents concurrent first style edits creating competing sheets.
  return Object.fromEntries(
    [...document.querySelectorAll('*')].map((element) => [
      identifier(element),
      captureNode(element),
    ]),
  );
}

/** 원격 문서를 보안 검증 후 iframe에 복원한다. */
export function restoreDocument(session: DesignSession, state: DocumentState) {
  const cleaned = parseHtml(renderDocument(state), true);
  session.restore(cleaned.html);
  session.past = [];
  session.future = [];
}

/** 인라인 CSS와 원본 우선순위를 분리한다. */
function captureInline(element: Element, node: Record<string, string>) {
  const inline = (element as HTMLElement).style;
  [...(inline || [])].forEach((property) => {
    node['inline:' + property] =
      inline.getPropertyValue(property) +
      (inline.getPropertyPriority(property) ? ' !important' : '');
  });
  const priorities = JSON.parse(
    element.getAttribute('data-sb-priority') || '{}',
  ) as Record<string, string>;
  Object.entries(priorities).forEach(([property, value]) => {
    node['priority:' + property] = value;
  });
}

/** CSS 속성과 중첩 규칙을 개별 필드로 추출한다. */
function readStyle(
  styled: CSSStyleRule,
  node: Record<string, string>,
  path: string[],
) {
  [...styled.style].forEach((property) => {
    const priority = styled.style.getPropertyPriority(property)
      ? ' !important'
      : '';
    node['css:' + JSON.stringify([path, property])] =
      styled.style.getPropertyValue(property) + priority;
  });
  const nested = styled as CSSStyleRule & { cssRules?: CSSRuleList };
  const hasNested = Boolean(nested.cssRules?.length);

  if (hasNested) {
    readRules(nested.cssRules!, node, path);
  }
}
