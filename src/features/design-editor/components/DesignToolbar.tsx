import type { ToolbarProps } from '../types/components';
import { useShallow } from 'zustand/react/shallow';
import { Link } from 'react-router';
import { ADD_TAGS } from '../constants/components';
import { useDesign } from '../stores/useDesign';
import { CollaborationControls } from '../../collaboration/components/Collaboration';
import {
  componentDisabled,
  historyDisabled,
  unsavedChanges,
} from '../services/pageState';
import { ExportMenu } from './ExportMenu';
/** 기존 편집 도구와 공유 기능을 함께 표시한다. */
export function DesignToolbar({
  session,
  source,
  input,
  open,
  collaboration,
}: ToolbarProps) {
  const state = useDesign(
    useShallow((s) => ({
      select: s.select,
      selected: s.selected,
      update: s.update,
      zoom: s.zoom,
      width: s.width,
      height: s.height,
      revision: s.revision,
    })),
  );

  return (
    <header className="design-toolbar">
      <Link to="/" className="design-home" title="홈으로 이동">
        <img src="/logo.svg" width="30" height="30" alt="Screen Baker 홈" />
      </Link>
      {source && (
        <button onClick={() => input.current?.click()}>HTML 파일 열기</button>
      )}
      <input
        ref={input}
        className="sr-only"
        type="file"
        accept=".html,.htm,text/html"
        onChange={(event) => {
          void open(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      <span className="design-filename" title={session.filename}>
        {session.filename || 'HTML 편집기'}
        {unsavedChanges(session) && ' •'}
      </span>
      <div className="toolbar-divider" />
      <button
        title="실행 취소 · Ctrl/Cmd+Z"
        aria-label="실행 취소"
        disabled={historyDisabled(session, 'past')}
        onClick={() => session.undo()}
      >
        ↶
      </button>
      <button
        title="다시 실행 · Ctrl/Cmd+Shift+Z"
        aria-label="다시 실행"
        disabled={historyDisabled(session, 'future')}
        onClick={() => session.redo()}
      >
        ↷
      </button>
      <select
        aria-label="요소 추가"
        value=""
        disabled={componentDisabled(session, source)}
        onChange={(event) =>
          state.select([session.add(event.target.value, state.selected[0])])
        }
      >
        <option value="">+ 요소 추가</option>
        {ADD_TAGS.map((tag) => (
          <option key={tag} value={tag}>
            {tag === 'div'
              ? '컨테이너 · div'
              : tag === 'svg'
                ? 'SVG 아이콘'
                : tag}
          </option>
        ))}
      </select>
      <div className="toolbar-spacer" />
      <button
        aria-label="축소"
        onClick={() => state.update({ zoom: Math.max(0.1, state.zoom - 0.1) })}
      >
        −
      </button>
      <select
        aria-label="화면 배율"
        value={state.zoom}
        onChange={(event) => state.update({ zoom: Number(event.target.value) })}
      >
        {[...new Set([0.25, 0.5, 0.65, 0.75, 1, 1.5, 2, state.zoom])]
          .sort((a, b) => a - b)
          .map((zoom) => (
            <option key={zoom} value={zoom}>
              {Math.round(zoom * 100)}%
            </option>
          ))}
      </select>
      <button
        aria-label="확대"
        onClick={() => state.update({ zoom: Math.min(2, state.zoom + 0.1) })}
      >
        +
      </button>
      <select
        aria-label="뷰포트 프리셋"
        value={[1440, 768, 375].includes(state.width) ? state.width : ''}
        onChange={(event) =>
          state.update({ width: Number(event.target.value) })
        }
      >
        <option value="" disabled>
          사용자 지정
        </option>
        <option value="1440">데스크톱</option>
        <option value="768">태블릿</option>
        <option value="375">휴대폰</option>
      </select>
      <ViewportDimension
        label="뷰포트 너비"
        value={state.width}
        change={(value) => state.update({ width: value })}
      />
      <span>×</span>
      <ViewportDimension
        label="뷰포트 높이"
        value={state.height}
        change={(value) => state.update({ height: value })}
      />
      <PreviewButton available={Boolean(session.document)} />
      <CollaborationControls controller={collaboration} session={session} />
      <ExportMenu session={session} />
    </header>
  );
}

function PreviewButton({ available }: { available: boolean }) {
  const state = useDesign(
    useShallow((s) => ({ preview: s.preview, update: s.update })),
  );

  return (
    <span className="disabled-tooltip" tabIndex={available ? undefined : 0}>
      <button
        aria-pressed={state.preview}
        disabled={!available}
        aria-describedby={available ? undefined : 'preview-unavailable'}
        onClick={() => state.update({ preview: !state.preview })}
      >
        {state.preview ? '편집으로' : '미리보기'}
      </button>
      {!available && (
        <span role="tooltip" id="preview-unavailable">
          HTML 파일을 열면 미리볼 수 있습니다.
        </span>
      )}
    </span>
  );
}

function ViewportDimension({
  label,
  value,
  change,
}: {
  label: string;
  value: number;
  change: (value: number) => void;
}) {
  return (
    <input
      key={value}
      aria-label={label}
      type="number"
      min="240"
      max="3840"
      defaultValue={value}
      onKeyDown={(event) => {
        const commit = event.key === 'Enter';

        if (commit) {
          event.currentTarget.blur();
        }
      }}
      onBlur={(event) => {
        const field = event.currentTarget;
        const next = Number.isFinite(field.valueAsNumber)
          ? Math.min(3840, Math.max(240, Math.round(field.valueAsNumber)))
          : value;
        field.value = String(next);
        change(next);
      }}
    />
  );
}
