import { useEffect, useState } from 'react';
import type { DesignSession } from '../../design-editor/services/session';
import { useDesign } from '../../design-editor/stores/useDesign';
import { useCollaboration } from '../stores/useCollaboration';
import type { CollaborationSession } from '../services/session';
const LABELS = {
  idle: '단독 편집',
  connecting: '연결 중',
  connected: '연결 완료',
  reconnecting: '재연결 중',
  failed: '연결 실패',
};
type ControlsProps = {
  controller: CollaborationSession | null;
  session: DesignSession;
};
/** 공유 버튼과 연결 상태를 표시한다. */
export function CollaborationControls({ controller, session }: ControlsProps) {
  const state = useCollaboration();
  const [expanded, setExpanded] = useState(false);
  const shared = state.status !== 'idle';
  useEffect(() => {
    const connected = state.status === 'connected';

    if (connected) {
      setExpanded(false);
    }
  }, [state.status]);

  return (
    <div className="collaboration-controls">
      <button
        disabled={shareDisabled(session, shared)}
        onClick={() => setExpanded(!expanded)}
        aria-expanded={expanded}
      >
        {shareLabel(shared, state.participants.length)}
      </button>
      {shared && <ConnectionLabel />}
      {expanded && (
        <SharePanel
          controller={controller}
          session={session}
          onClose={() => setExpanded(false)}
        />
      )}
    </div>
  );
}

/** 공유 가능한 문서 상태를 확인한다. */
function shareDisabled(session: DesignSession, shared: boolean) {
  return !session.document && !shared;
}

/** 참여자 수를 공유 버튼에 표시한다. */
function shareLabel(shared: boolean, count: number) {
  return shared ? '공유 · ' + count + '명' : '공유';
}

/** 현재 연결 상태를 안내한다. */
function ConnectionLabel() {
  const state = useCollaboration();

  return (
    <span className="collaboration-connection" role="status">
      {LABELS[state.status]}
      <SavedLabel />
    </span>
  );
}

/** 미확정 변경의 저장 상태를 표시한다. */
function SavedLabel() {
  const state = useCollaboration();
  const connected = state.status === 'connected';

  const notConnected = !connected;

  if (notConnected) {
    return null;
  }

  return state.pending ? ' · 저장 중…' : ' · 서버 저장 완료';
}

/** 공유 권한과 보관 정책을 안내한다. */
function SharePanel({
  controller,
  session,
  onClose,
}: ControlsProps & { onClose: () => void }) {
  const state = useCollaboration();
  const shared = state.status !== 'idle';

  return (
    <section className="collaboration-panel" aria-label="디자인 공유">
      <b>함께 화면 편집</b>
      <button
        type="button"
        className="collaboration-panel-close"
        aria-label="공유창 닫기"
        onClick={onClose}
      >
        ×
      </button>
      <p>
        공유 링크를 가진 사람은 로그인 없이 화면을 보고 수정할 수 있습니다.
        신뢰하는 사람에게만 링크를 전달해 주세요.
      </p>
      <p>
        협업 변경은 서버에 자동 저장됩니다.{' '}
        <strong>
          마지막 수정 후 30일 동안 수정이 없으면 편집방과 데이터가 삭제되며
          링크도 만료됩니다.
        </strong>{' '}
        접속이나 커서 이동은 보관 기간을 연장하지 않습니다. 필요한 화면은 HTML로
        내보내 보관해 주세요.
      </p>
      <MockNotice />
      {!shared && <CreateButton controller={controller} session={session} />}
      {state.room && <Invitation controller={controller} />}
      {shared && (
        <>
          <p>
            연결 중이거나 끊긴 동안 편집이 잠깁니다. 재연결하면 서버의 최신
            화면을 불러오며 미확정 변경은 복구되지 않을 수 있습니다. 협업 중에는
            다른 사람의 작업을 보호하기 위해 실행 취소·다시 실행이
            비활성화됩니다.
          </p>
          <LeaveButton controller={controller} />
        </>
      )}
    </section>
  );
}

/** 개발 전용 통신의 제한을 안내한다. */
function MockNotice() {
  const mock =
    import.meta.env.DEV && import.meta.env.VITE_COLLABORATION_MOCK === 'true';

  const production = !mock;

  if (production) {
    return null;
  }

  return (
    <p role="status">
      개발용 Mock 모드: 같은 브라우저의 탭에서만 공유됩니다. 실제 서버 저장·30일
      만료는 적용되지 않습니다.
    </p>
  );
}

/** 현재 문서로 협업방을 생성한다. */
function CreateButton({ controller, session }: ControlsProps) {
  const disabled = !controller || !session.document;

  return (
    <button
      className="button"
      disabled={disabled}
      onClick={() => void controller?.create()}
    >
      협업 세션 만들기
    </button>
  );
}

/** 세션 URL 복사와 참여자 목록을 제공한다. */
function Invitation({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const state = useCollaboration();
  const [message, setMessage] = useState('');
  /** 전체 세션 URL을 복사하고 결과를 안내한다. */
  const copy = async () => {
    try {
      await controller?.copyInvitation();
      setMessage('공유 링크를 복사했습니다.');
    } catch {
      setMessage('복사하지 못했습니다. 아래 링크를 선택해 복사해 주세요.');
    }
  };

  return (
    <>
      <label>
        초대 링크
        <input
          aria-label="세션 공유 URL"
          readOnly
          value={controller?.invitationUrl() || ''}
          onFocus={(event) => event.currentTarget.select()}
        />
      </label>
      <button onClick={() => void copy()}>공유 링크 복사</button>
      <p role="status">{message}</p>
      <p>
        Room ID: {state.room?.roomId} · 참여자 {state.participants.length}명
      </p>
      <div className="collaboration-people">
        {state.participants.map((person) => (
          <span key={person.id} style={{ borderColor: person.color }}>
            <i style={{ background: person.color }} />
            익명 {person.id.slice(0, 4)}
            {person.id === controller?.clientId ? ' (나)' : ''}
          </span>
        ))}
      </div>
    </>
  );
}

/** 저장 상태에 따라 협업 나가기를 제공한다. */
function LeaveButton({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const state = useCollaboration();
  const disabled = state.pending && state.status === 'connected';

  return (
    <button disabled={disabled} onClick={() => controller?.leave()}>
      협업 나가기 · 단독 편집 계속
    </button>
  );
}

/** 연결 실패와 편집 잠금을 안내한다. */
export function CollaborationNotice({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const state = useCollaboration();
  const warning = state.status !== 'idle' && state.status !== 'connected';

  const noWarning = !warning;

  if (noWarning) {
    return null;
  }

  return (
    <div className="design-message" role="status">
      {state.error || '최신 편집 상태를 불러오는 동안 편집이 잠깁니다.'}
      {state.status === 'failed' && (
        <button onClick={() => controller?.retryConnection()}>다시 연결</button>
      )}
      <button onClick={() => controller?.leave()}>협업 나가기</button>
    </div>
  );
}

/** 원격 참여자의 커서와 선택을 그린다. */
export function CollaborationOverlay({
  session,
  controller,
}: {
  session: DesignSession;
  controller: CollaborationSession | null;
}) {
  const { participants } = useCollaboration();
  const design = useDesign();
  // revision and presence both cause geometry to be measured in the iframe viewport.
  void design.revision;
  const document = session.document;

  const documentMissing = !document;

  if (documentMissing) {
    return null;
  }

  const view = document.defaultView!;

  return (
    <div className="collaboration-overlay" aria-hidden="true">
      {participants
        .filter((person) => person.id !== controller?.clientId)
        .map((person) => (
          <div key={person.id} style={{ color: person.color }}>
            {person.cursor && (
              <span
                className="collaboration-cursor"
                style={{
                  left: person.cursor.x - view.scrollX,
                  top: person.cursor.y - view.scrollY,
                }}
              >
                ➤ <small>익명 {person.id.slice(0, 4)}</small>
              </span>
            )}
            {person.selected.map((id) => (
              <RemoteSelection
                key={id}
                document={document}
                id={id}
                color={person.color}
              />
            ))}
          </div>
        ))}
    </div>
  );
}

/** 원격 선택 요소의 현재 경계를 표시한다. */
function RemoteSelection({
  document,
  id,
  color,
}: {
  document: Document;
  id: string;
  color: string;
}) {
  const element = document.querySelector(`[data-sb-node="${CSS.escape(id)}"]`);

  const elementMissing = !element;

  if (elementMissing) {
    return null;
  }

  const rect = element.getBoundingClientRect();

  return (
    <span
      className="collaboration-selection"
      style={{
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        borderColor: color,
      }}
    />
  );
}
