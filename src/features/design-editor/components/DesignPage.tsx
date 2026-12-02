import { InvitationUnlock } from '../../collaboration/components/InvitationUnlock';
import { useUnsaved } from '../hooks/useUnsaved';
import { editingLocked } from '../services/pageState';
import { DesignToolbar } from './DesignToolbar';
import { DesignStatus } from './DesignStatus';
import { useShallow } from 'zustand/react/shallow';
import { useCollaborationSession } from '../../collaboration/hooks/useCollaborationSession';
import { CollaborationNotice } from '../../collaboration/components/Collaboration';
import { useCollaboration } from '../../collaboration/stores/useCollaboration';
import { useEffect, useRef, useState } from 'react';
import { useDesign } from '../stores/useDesign';
import { DesignSession } from '../services/session';
import { MAX_BYTES } from '../services/security';
import { useDesignShortcuts } from '../hooks/useDesignShortcuts';
import { DesignCanvas } from './DesignCanvas';
import { LayersPanel } from './LayersPanel';
import { Inspector } from './Inspector';

/** 단독 편집과 협업 UI의 생명주기를 구성한다. */
export function DesignPage() {
  const state = useDesign(
    useShallow((s) => ({
      update: s.update,
      select: s.select,
      message: s.message,
    })),
  );
  const [session] = useState(
    () => new DesignSession(() => useDesign.getState().refresh()),
  );
  const [source, setSource] = useState('');
  const collaboration = useCollaborationSession(session, setSource);
  const connection = useCollaboration(
    useShallow((s) => ({ status: s.status })),
  );
  const locked = editingLocked(connection.status);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [left, setLeft] = useState(true);
  const [right, setRight] = useState(true);
  const input = useRef<HTMLInputElement>(null);
  useDesignShortcuts(session);
  useUnsaved(session);
  useEffect(() => {
    useDesign.getState().select([]);
    useDesign.getState().update({ preview: false });
  }, [session]);
  const open = async (file?: File) => {
    const isSessionCollaboration1 = session.collaboration;

    if (isSessionCollaboration1) {
      state.update({ message: '새 HTML을 열려면 먼저 협업에서 나가 주세요.' });

      return;
    }

    await openFile(file);
  };

  const openFile = async (file?: File) => {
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
      <InvitationUnlock controller={collaboration} />
      <DesignToolbar
        session={session}
        collaboration={collaboration}
        source={source}
        input={input}
        open={open}
      />
      <CollaborationNotice controller={collaboration} />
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
        {showPanel(source, left) && (
          <fieldset className="collaboration-fieldset" disabled={locked}>
            <LayersPanel session={session} />
          </fieldset>
        )}
        {source ? (
          <DesignCanvas
            session={session}
            source={source}
            collaboration={collaboration}
          />
        ) : (
          <main className="design-welcome">
            <div className="welcome-file" aria-hidden="true">
              &lt;/&gt;
            </div>
            <h1>화면을 열고, 원하는 대로.</h1>
            <p>
              HTML 파일을 여기에 놓아 주세요.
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
        {showPanel(source, right) && (
          <fieldset className="collaboration-fieldset" disabled={locked}>
            <Inspector session={session} />
          </fieldset>
        )}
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

function unsupportedFile(file: File) {
  return !/\.html?$/i.test(file.name) || file.size > MAX_BYTES;
}

function showPanel(source: string, visible: boolean) {
  return Boolean(source) && visible;
}
