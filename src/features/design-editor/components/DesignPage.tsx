import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useBlocker } from 'react-router';
import { useDesign } from '../stores/useDesign';
import { DesignSession } from '../services/session';
import { MAX_BYTES } from '../services/security';
import { useDesignShortcuts } from '../hooks/useDesignShortcuts';
import { DesignCanvas } from './DesignCanvas';
import { LayersPanel } from './LayersPanel';
import { Inspector } from './Inspector';
import { ExportMenu } from './ExportMenu';

function useUnsaved(session: DesignSession) {
  const blocker = useBlocker(() => session.dirty);
  useEffect(() => {
    const blocked = blocker.state === 'blocked';

    const notBlocked = !blocked;

    if (notBlocked) {
      return;
    }

    {
      const leave = window.confirm(
        '저장하지 않은 디자인 변경 사항이 있습니다. 이 페이지를 나가시겠습니까?',
      );

      if (leave) {
        blocker.proceed();
      } else {
        blocker.reset();
      }
    }
  }, [blocker]);
  useEffect(() => {
    const before = (event: BeforeUnloadEvent) => {
      const hasUnsavedChanges = session.dirty;

      if (hasUnsavedChanges) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', before);

    return () => window.removeEventListener('beforeunload', before);
  }, [session]);
}

const ADD_TAGS = [
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'span',
  'button',
  'img',
  'hr',
  'input',
  'svg',
];
export function DesignPage() {
  const state = useDesign();
  const session = useMemo(
    () => new DesignSession(() => useDesign.getState().refresh()),
    [],
  );
  const [source, setSource] = useState('');
  const [warnings, setWarnings] = useState<string[]>([]);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useDesignShortcuts(session);
  useUnsaved(session);
  useEffect(() => {
    useDesign.getState().select([]);

    return () => {
      session.document = null;
    };
  }, [session]);
  const open = async (file?: File) => {
    const missingFile = !file;

    if (missingFile) {
      return;
    }

    const unsupported = unsupportedFile(file);

    if (unsupported) {
      state.update({
        message:
          '8MB 이하의 단일 .html 파일을 선택해 주세요. ZIP·프레임워크 프로젝트는 지원하지 않습니다.',
      });

      return;
    }

    const discard =
      !session.dirty ||
      window.confirm(
        '변경 사항을 내보내지 않았다면 잃게 됩니다. 새 HTML을 여시겠습니까?',
      );

    const keepCurrentDocument = !discard;

    if (keepCurrentDocument) {
      return;
    }

    try {
      const result = session.open(await file.text(), file.name);
      setSource(result.html);
      setWarnings(result.warnings);
      state.select([]);
      state.update({ message: '' });
    } catch (error) {
      state.update({ message: (error as Error).message });
    }
  };

  return (
    <div className="design-editor">
      <DesignToolbar
        session={session}
        source={source}
        input={input}
        open={open}
      />
      {state.message && (
        <div role="status" className="design-message">
          {state.message}
          <button
            aria-label="알림 닫기"
            onClick={() => state.update({ message: '' })}
          >
            ×
          </button>
        </div>
      )}
      {warnings.length > 0 && (
        <details className="design-warnings">
          <summary>지원 범위 안내 · 보안 처리 {warnings.length}건</summary>
          {warnings.map((warning) => (
            <p key={warning}>{warning}</p>
          ))}
        </details>
      )}
      <div
        className="design-workspace"
        onDragOver={(event) => {
          const hasFiles = event.dataTransfer.types.includes('Files');

          if (hasFiles) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          const file = event.dataTransfer.files[0];

          if (file) {
            event.preventDefault();
            void open(file);
          }
        }}
      >
        {left && <LayersPanel session={session} />}
        {source ? (
          <DesignCanvas session={session} source={source} />
        ) : (
          <main className="design-welcome">
            <div className="welcome-file" aria-hidden="true">
              &lt;/&gt;
            </div>
            <span className="home-eyebrow">FROM HTML TO YOUR DESIGN</span>
            <h1>화면을 열고, 원하는 대로.</h1>
            <p>
              AI가 만든 HTML 파일을 여기에 놓아 주세요.
              <br />
              요소를 클릭하고 색상, 텍스트, 레이아웃을 다듬을 수 있습니다.
            </p>
            <button className="button" onClick={() => input.current?.click()}>
              HTML 파일 열기 ↗
            </button>
            <div className="supported-html">
              <b>단일 파일, 브라우저 안에서 안전하게</b>
              <p>
                내장 CSS · Flex / Grid · 미디어 쿼리 · SVG · Data URL 이미지
                <br />
                외부 CSS·폰트·이미지, JavaScript, CDN, ZIP 프로젝트는 지원하지
                않습니다.
                <br />
                최대 8MB / 10,000개 요소 · 자동 저장 없이 현재 탭에서만
                편집됩니다.
              </p>
            </div>
          </main>
        )}
        {right && <Inspector session={session} />}
      </div>
      <DesignStatus
        session={session}
        left={left}
        right={right}
        setLeft={setLeft}
        setRight={setRight}
      />
    </div>
  );
}

type ToolbarProps = {
  session: DesignSession;
  source: string;
  input: React.RefObject<HTMLInputElement | null>;
  open: (file?: File) => Promise<void>;
};
function DesignToolbar({ session, source, input, open }: ToolbarProps) {
  const state = useDesign();

  return (
    <header className="design-toolbar">
      <Link to="/" className="design-home" title="홈으로 이동">
        <img src="/logo.svg" width="30" height="30" alt="Screen Baker 홈" />
      </Link>
      <button onClick={() => input.current?.click()}>HTML 열기</button>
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
        {session.filename || '화면 디자인'}
        {session.dirty && ' •'}
      </span>
      <div className="toolbar-divider" />
      <button
        title="실행 취소 · Ctrl/Cmd+Z"
        aria-label="실행 취소"
        disabled={!session.past.length}
        onClick={() => session.undo()}
      >
        ↶
      </button>
      <button
        title="다시 실행 · Ctrl/Cmd+Shift+Z"
        aria-label="다시 실행"
        disabled={!session.future.length}
        onClick={() => session.redo()}
      >
        ↷
      </button>
      <select
        aria-label="컴포넌트 추가"
        value=""
        disabled={!source}
        onChange={(event) =>
          state.select([session.add(event.target.value, state.selected[0])])
        }
      >
        <option value="">+ 컴포넌트 추가</option>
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
        <option value="1440">Desktop</option>
        <option value="768">Tablet</option>
        <option value="375">Mobile</option>
      </select>
      <input
        aria-label="뷰포트 너비"
        type="number"
        min="240"
        max="3840"
        value={state.width}
        onChange={(event) =>
          state.update({
            width: Math.max(240, Math.min(3840, Number(event.target.value))),
          })
        }
      />
      <span>×</span>
      <input
        aria-label="뷰포트 높이"
        type="number"
        min="240"
        max="3840"
        value={state.height}
        onChange={(event) =>
          state.update({
            height: Math.max(240, Math.min(3840, Number(event.target.value))),
          })
        }
      />
      <button
        aria-pressed={state.preview}
        onClick={() => state.update({ preview: !state.preview })}
      >
        {state.preview ? '편집으로' : '미리보기'}
      </button>
      <ExportMenu session={session} />
    </header>
  );
}

function unsupportedFile(file: File) {
  return !/\.html?$/i.test(file.name) || file.size > MAX_BYTES;
}

function DesignStatus({
  session,
  left,
  right,
  setLeft,
  setRight,
}: {
  session: DesignSession;
  left: boolean;
  right: boolean;
  setLeft: (v: boolean) => void;
  setRight: (v: boolean) => void;
}) {
  const state = useDesign();

  return (
    <footer className="design-status">
      <button onClick={() => setLeft(!left)}>
        {left ? '레이어 접기' : '레이어 펼치기'}
      </button>
      <button onClick={() => setRight(!right)}>
        {right ? '속성 접기' : '속성 펼치기'}
      </button>
      <span>
        Space + 드래그: 화면 이동 · Ctrl/Cmd + 휠: 확대 · Shift + 크기 조절:
        비율 유지
      </span>
      <button
        disabled={!session.dirty}
        onClick={() => {
          const reset = window.confirm(
            '문서를 열었을 때의 상태로 초기화하시겠습니까? 실행 취소로 복구할 수 있습니다.',
          );

          if (reset) {
            session.reset();
            state.select([]);
          }
        }}
      >
        원본으로 초기화
      </button>
      <span>브라우저에서만 처리 · 자동 저장 없음</span>
    </footer>
  );
}
