export type DocumentState = Record<string, Record<string, string>>;
export type Change = { id: string; field: string; value: string | null };
export type Participant = {
  id: string;
  color: string;
  selected: string[];
  cursor: { x: number; y: number } | null;
};
export type RoomLink = { roomId: string; token: string };
export type CreatedRoom = RoomLink & { ownerToken: string };
export type CreateRoom = {
  protocol: 1;
  filename: string;
  document: DocumentState;
};
export type ClientMessage =
  | { type: 'ping' }
  | { type: 'authenticate'; token: string; clientId: string }
  | { type: 'edit'; mutationId: string; baseVersion: number; changes: Change[] }
  | { type: 'presence'; cursor: Participant['cursor']; selected: string[] };
export type ServerMessage =
  | { type: 'ack'; mutationId: string }
  | { type: 'pong' }
  | { type: 'ended' }
  | {
      type: 'snapshot';
      version: number;
      document: DocumentState;
      filename: string;
      participants: Participant[];
    }
  | {
      type: 'commit';
      version: number;
      mutationId: string;
      clientId: string;
      changes: Change[];
    }
  | { type: 'participants'; participants: Participant[] }
  | { type: 'error'; code: string; message: string };
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
/** 두 문서 사이의 필드 변경만 추출한다. */
export function difference(
  before: DocumentState,
  after: DocumentState,
): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])].flatMap(
    (id) => diffNode(id, before[id] || {}, after[id] || {}),
  );
}

/** 요소별로 추가·수정·삭제 필드를 비교한다. */
function diffNode(
  id: string,
  before: Record<string, string>,
  after: Record<string, string>,
): Change[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((field) => before[field] !== after[field])
    .map((field) => ({ id, field, value: after[field] ?? null }));
}

/** 독립적인 필드 변경을 문서에 합친다. */
export function applyChanges(
  state: DocumentState,
  changes: Change[],
): DocumentState {
  const result = structuredClone(state);
  changes.forEach(({ id, field, value }) => {
    const node = (result[id] ||= {});
    const removed = value === null;

    if (removed) {
      delete node[field];
    } else {
      node[field] = value;
    }
  });
  Object.keys(result)
    .filter((id) => !result[id].tag)
    .forEach((id) => delete result[id]);

  return result;
}

/** 문서 크기와 루트·계층 구조를 검증한다. */
export function validateDocument(
  value: unknown,
): asserts value is DocumentState {
  const serialized = JSON.stringify(value);
  const invalidSize =
    !serialized ||
    new TextEncoder().encode(serialized).length > MAX_DOCUMENT_BYTES;

  if (invalidSize) {
    throw new Error('DOCUMENT_LIMIT');
  }

  const object = isRecord(value);

  const invalidObject = !object;

  if (invalidObject) {
    throw new Error('INVALID_DOCUMENT');
  }

  const state = value as DocumentState;
  const ids = Object.keys(state);
  const invalidCount = !validRoots(state);

  if (invalidCount) {
    throw new Error('INVALID_DOCUMENT');
  }

  validateRootParents(state);
  ids.forEach((id) => validateNode(id, state));
}

/** 요소와 부모 경로의 유효성을 검증한다. */
function validateNode(id: string, state: DocumentState) {
  const node = state[id];
  const valid = validNodeShape(node);

  const invalidShape = !valid;

  if (invalidShape) {
    throw new Error('INVALID_NODE');
  }

  const safeId = safeKey(id);
  const invalidIdentifier = !safeId;

  if (invalidIdentifier) {
    throw new Error('INVALID_ID');
  }

  const seen = new Set([id]);
  let parent = node.parent;

  while (parent) {
    const cyclic = invalidAncestor(parent, seen, state);

    if (cyclic) {
      throw new Error('INVALID_PARENT');
    }

    seen.add(parent);
    parent = state[parent].parent;
  }
}

/** 변경 batch의 스키마와 개수를 검증한다. */
export function validateChanges(value: unknown): asserts value is Change[] {
  const valid =
    Array.isArray(value) &&
    value.length > 0 &&
    value.length <= 50000 &&
    value.every(validChange);

  const invalidChanges = !valid;

  if (invalidChanges) {
    throw new Error('INVALID_CHANGES');
  }
}

/** 배열과 null을 제외한 객체인지 확인한다. */
function isRecord(value: unknown) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** 필수 루트와 요소 개수 제한을 확인한다. */
function validRoots(state: DocumentState) {
  return (
    Object.keys(state).length <= 10000 &&
    ['html', 'head', 'body'].every((id) => state[id]?.tag === id)
  );
}

/** 요소 필드와 태그 형식을 확인한다. */
function validNodeShape(node: Record<string, string>) {
  return (
    isRecord(node) &&
    Object.values(node).every((v) => typeof v === 'string') &&
    /^[a-z][a-z0-9-]*$/i.test(node.tag || '')
  );
}

/** 프로토타입을 변조할 수 없는 키인지 확인한다. */
function safeKey(key: unknown) {
  return (
    typeof key === 'string' &&
    !['__proto__', 'constructor', 'prototype'].includes(key)
  );
}

/** 단일 필드 변경의 형식을 확인한다. */
function validChange(change: unknown) {
  const item = change as Change | null;

  return (
    item && safeKey(item.id) && safeKey(item.field) && validValue(item.value)
  );
}

/** 변경 값의 허용 타입을 확인한다. */
function validValue(value: unknown) {
  return value === null || typeof value === 'string';
}

/** 기존 참여자와 겹치지 않는 색상을 배정한다. */
export function participant(id: string, used: string[] = []): Participant {
  let hash = 0;

  for (const character of id) {
    hash = (hash * 31 + character.charCodeAt(0)) >>> 0;
  }

  let hue = hash % 360;

  while (used.includes(`hsl(${hue} 75% 42%)`)) {
    hue = (hue + 137) % 360;
  }

  return { id, color: `hsl(${hue} 75% 42%)`, cursor: null, selected: [] };
}

/** 문서 값이 HTML 구문으로 해석되지 않게 변환한다. */
export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

/** 부모별 자식을 결정적인 순서로 정렬한다. */
export function childrenOf(state: DocumentState, id: string) {
  return Object.keys(state)
    .filter((key) => state[key].parent === id)
    .sort(
      (a, b) =>
        Number(state[a].order) - Number(state[b].order) || a.localeCompare(b),
    );
}

type RuleTree = {
  values: string[];
  children: Map<string, RuleTree>;
  order?: number;
  raw?: string;
};
/** 정규화된 CSS 선언을 스타일시트로 복원한다. */
function sheetText(node: Record<string, string>) {
  const root: RuleTree = { values: [], children: new Map() };
  const groups = JSON.parse(node.groups || '[]') as string[][];
  groups.forEach((path) => ruleBranch(root, path));
  Object.entries(node)
    .filter(([key]) => key.startsWith('rule-order:'))
    .forEach(([key, value]) => {
      ruleBranch(root, JSON.parse(key.slice(11))).order = Number(value);
    });
  Object.entries(node)
    .filter(([key]) => key.startsWith('css:'))
    .forEach(([key, value]) => {
      const [path, property] = JSON.parse(key.slice(4)) as [string[], string];
      ruleBranch(root, path).values.push(property + ':' + value + ';');
    });

  Object.entries(node)
    .filter(([key]) => key.startsWith('raw-rule:'))
    .forEach(([key, value]) => {
      ruleBranch(root, JSON.parse(key.slice(9))).raw = value;
    });

  return renderRules(root);
}

/** CSS 그룹 경로의 노드를 확보한다. */
function ruleBranch(tree: RuleTree, path: string[]) {
  return path.reduce((branch, selector) => {
    const child: RuleTree = branch.children.get(selector) || {
      values: [],
      children: new Map(),
    };
    branch.children.set(selector, child);

    return child;
  }, tree);
}

/** 원래 순서를 유지해 CSS 규칙을 직렬화한다. */
function renderRules(tree: RuleTree): string {
  return (
    tree.values.join('') +
    [...tree.children]
      .sort((a, b) => (a[1].order || 0) - (b[1].order || 0))
      .map(
        ([segment, child]) =>
          child.raw ||
          (JSON.parse(segment) as [string, number])[0] +
            '{' +
            renderRules(child) +
            '}',
      )
      .join('\n')
  );
}

/** 편집 상태를 전체 HTML로 직렬화한다. */
export function renderDocument(state: DocumentState): string {
  /** 자식 요소를 재귀적으로 직렬화한다. */
  const render = (id: string): string => renderNode(state, id, render);

  return '<!DOCTYPE html>\n' + render('html');
}

/** 요소와 하위 텍스트를 HTML로 직렬화한다. */
function renderNode(
  state: DocumentState,
  id: string,
  render: (id: string) => string,
): string {
  const node = state[id];
  const attrs = renderAttributes(node);
  const texts = Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => key.startsWith('text:'))
      .map(([key, value]) => [key.slice(5), value]),
  );
  const children = childrenOf(state, id)
    .map((child) => escapeHtml(texts[child] || '') + render(child))
    .join('');
  const content =
    node.tag === 'style'
      ? sheetText(node)
      : children + escapeHtml(texts.end || '');
  const voidElement = ['meta', 'img', 'input', 'hr', 'br', 'col'].includes(
    node.tag,
  );

  if (voidElement) {
    return `<${node.tag}${attrs}>`;
  }

  return `<${node.tag}${attrs}>${content}</${node.tag}>`;
}

/** 속성과 인라인 CSS 선언을 직렬화한다. */
function renderAttributes(node: Record<string, string>) {
  const ordinary = Object.entries(node)
    .filter(([key]) => /^attr:[a-z_:][\w:.-]*$/i.test(key))
    .map(([key, value]) => ' ' + key.slice(5) + '="' + escapeHtml(value) + '"')
    .join('');
  const inline = Object.entries(node)
    .filter(([key]) => key.startsWith('inline:'))
    .map(([key, value]) => key.slice(7) + ':' + value + ';')
    .join('');
  const priorities = Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => key.startsWith('priority:'))
      .map(([key, value]) => [key.slice(9), value]),
  );

  return (
    ordinary +
    ' style="' +
    escapeHtml(inline) +
    '" data-sb-priority="' +
    escapeHtml(JSON.stringify(priorities)) +
    '"'
  );
}

/** 문서 루트의 부모 관계를 검증한다. */
function validateRootParents(state: DocumentState) {
  const valid =
    state.html.parent === '' &&
    state.head.parent === 'html' &&
    state.body.parent === 'html';
  const invalidShape = !valid;

  if (invalidShape) {
    throw new Error('INVALID_ROOTS');
  }
}

/** 없는 부모와 순환·과도한 깊이를 검사한다. */
function invalidAncestor(
  parent: string,
  seen: Set<string>,
  state: DocumentState,
) {
  return seen.has(parent) || !Object.hasOwn(state, parent) || seen.size > 200;
}
