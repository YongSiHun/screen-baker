import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useDesign } from '../stores/useDesign';
import { layers } from '../services/document';
import type { Layer } from '../services/document';
import type { DesignSession } from '../services/session';
function visibleLayers(all: Layer[], collapsed: Set<string>, query: string) {
  const hidden = new Set<string>();
  const search = query.toLowerCase();

  return all.filter((layer) => {
    const blocked = Boolean(layer.parent && hidden.has(layer.parent));
    const hideChildren = blocked || collapsed.has(layer.id);

    if (hideChildren) {
      hidden.add(layer.id);
    }

    return search ? layer.name.toLowerCase().includes(search) : !blocked;
  });
}

function LayersPanelView({ session }: { session: DesignSession }) {
  const { revision, selected, select } = useDesign(
    useShallow((s) => ({
      revision: s.revision,
      selected: s.selected,
      select: s.select,
    })),
  );
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState(new Set<string>());
  const [top, setTop] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const all = useMemo(() => {
    void revision;

    return session.document ? layers(session.document) : [];
  }, [session, revision]);
  useLayoutEffect(() => {
    const id = selected.at(-1);

    const missingSelection = !id;

    if (missingSelection) {
      return;
    }

    const ancestors = new Set<string>();
    let parent = all.find((layer) => layer.id === id)?.parent;

    while (parent) {
      ancestors.add(parent);
      parent = all.find((layer) => layer.id === parent)?.parent;
    }

    setCollapsed((current) => {
      const ancestorsExpanded = ![...ancestors].some((ancestor) =>
        current.has(ancestor),
      );

      if (ancestorsExpanded) {
        return current;
      }

      return new Set(
        [...current].filter((ancestor) => !ancestors.has(ancestor)),
      );
    });
    setQuery('');
  }, [selected, all]);
  const visible = useMemo(
    () => visibleLayers(all, collapsed, query),
    [all, collapsed, query],
  );
  const start = Math.max(0, Math.floor(top / 32) - 8);
  const windowed = visible.slice(start, start + 48);
  useLayoutEffect(() => {
    const index = visible.findIndex((layer) => layer.id === selected.at(-1));
    const list = listRef.current;

    const missingRow = index < 0 || !list;

    if (missingRow) {
      return;
    }

    const rowTop = index * 32;

    const aboveViewport = rowTop < list.scrollTop;
    const belowViewport = rowTop + 32 > list.scrollTop + list.clientHeight;
    const nextTop = aboveViewport
      ? rowTop
      : belowViewport
        ? rowTop + 32 - list.clientHeight
        : list.scrollTop;
    list.scrollTop = nextTop;
    setTop(nextTop);
  }, [selected, visible]);
  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);

      const wasCollapsed = next.has(id);

      if (wasCollapsed) {
        next.delete(id);
      } else {
        next.add(id);
      }

      return next;
    });

  return (
    <aside className="design-layers design-panel" aria-label="레이어">
      <div className="panel-title">
        <b>레이어</b>
        <span>{all.length}</span>
      </div>
      <input
        aria-label="컴포넌트 검색"
        className="layer-search"
        placeholder="레이어 검색…"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setTop(0);

          const list = listRef.current;

          if (list) {
            list.scrollTop = 0;
          }
        }}
      />
      <div
        className="layer-list"
        ref={listRef}
        role="tree"
        aria-label="HTML 컴포넌트"
        onScroll={(event) => setTop(event.currentTarget.scrollTop)}
      >
        <div style={{ height: visible.length * 32, position: 'relative' }}>
          {windowed.map((layer, index) => (
            <div
              role="treeitem"
              aria-selected={selected.includes(layer.id)}
              aria-level={layer.depth + 1}
              aria-expanded={!collapsed.has(layer.id)}
              tabIndex={0}
              key={layer.id}
              className={layerClass(selected, layer.id)}
              style={{
                top: (start + index) * 32,
                paddingLeft: Math.min(layer.depth, 12) * 12 + 4,
              }}
              draggable={layer.tag !== 'body'}
              onDragStart={(event) =>
                event.dataTransfer.setData(
                  'application/x-baker-layer',
                  layer.id,
                )
              }
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const id = event.dataTransfer.getData(
                  'application/x-baker-layer',
                );

                if (id) {
                  session.reparent([id], layer.id);
                }
              }}
              onClick={(event) =>
                select(
                  event.ctrlKey || event.metaKey
                    ? [...new Set([...selected, layer.id])]
                    : [layer.id],
                )
              }
              onKeyDown={(event) => {
                const isEnterKey = event.key === 'Enter';

                if (isEnterKey) {
                  select([layer.id]);
                }
              }}
            >
              <button
                aria-label={
                  collapsed.has(layer.id)
                    ? '하위 레이어 펼치기'
                    : '하위 레이어 접기'
                }
                onClick={(event) => {
                  event.stopPropagation();
                  toggle(layer.id);
                }}
              >
                {collapsed.has(layer.id) ? '▸' : '▾'}
              </button>
              <span title={layer.name}>{layer.name}</span>
              <button
                aria-label={layer.hidden ? '요소 표시' : '요소 숨기기'}
                title={layer.hidden ? '표시' : '숨기기'}
                onClick={(event) => {
                  event.stopPropagation();
                  session.visibility(layer.id);
                }}
              >
                {layer.hidden ? '○' : '◉'}
              </button>
            </div>
          ))}
        </div>
      </div>
      <div className="layer-actions">
        <button
          disabled={!selected.length}
          title="복제 · Ctrl/Cmd+D"
          onClick={() => select(session.duplicate(selected))}
        >
          복제
        </button>
        <button
          disabled={!selected.length}
          title="삭제 · Delete"
          onClick={() => {
            session.remove(selected);
            select([]);
          }}
        >
          삭제
        </button>
        <button
          disabled={!selected.length}
          aria-label="이전 순서로 이동"
          onClick={() => session.reorder(selected, -1)}
        >
          ↑
        </button>
        <button
          disabled={!selected.length}
          aria-label="다음 순서로 이동"
          onClick={() => session.reorder(selected, 1)}
        >
          ↓
        </button>
      </div>
      <p className="design-hint">
        레이어를 다른 레이어에 놓아 부모를 변경합니다.
      </p>
    </aside>
  );
}

function layerClass(selected: string[], id: string) {
  return 'layer-row ' + (selected.includes(id) ? 'active' : '');
}

export const LayersPanel = memo(LayersPanelView);
