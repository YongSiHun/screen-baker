import { useShallow } from 'zustand/react/shallow';
import { useEffect, useRef, useState } from 'react';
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
  const state = useCollaboration(
    useShallow((s) => ({ status: s.status, participants: s.participants })),
  );
  const [expanded, setExpanded] = useState(false);
  const controls = useRef<HTMLDivElement>(null);
  const frameDocument = session.document;
  const shared = state.status !== 'idle';
  useEffect(() => {
    const connected = state.status === 'connected';

    if (connected) {
      setExpanded(false);
    }
  }, [state.status]);
  useEffect(() => {
    const closed = !expanded;

    if (closed) {
      return;
    }

    const outside = (event: Event) => {
      const clickedOutside = !controls.current?.contains(event.target as Node);

      if (clickedOutside) {
        setExpanded(false);
      }
    };

    const escape = (event: KeyboardEvent) => {
      const pressedEscape = event.key === 'Escape';

      if (pressedEscape) {
        setExpanded(false);
      }
    };

    const documents = frameDocument ? [document, frameDocument] : [document];
    documents.forEach((target) => {
      target.addEventListener('pointerdown', outside, true);
      target.addEventListener('keydown', escape, true);
    });

    return () =>
      documents.forEach((target) => {
        target.removeEventListener('pointerdown', outside, true);
        target.removeEventListener('keydown', escape, true);
      });
  }, [expanded, frameDocument]);

  return (
    <div className="collaboration-controls" ref={controls}>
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
  return shared ? '함께 편집 · ' + count + '명' : '함께 편집';
}

/** 현재 연결 상태를 안내한다. */
function ConnectionLabel() {
  const state = useCollaboration(useShallow((s) => ({ status: s.status })));

  return (
    <span className="collaboration-connection" role="status">
      {LABELS[state.status]}
      <SavedLabel />
    </span>
  );
}

/** 미확정 변경의 저장 상태를 표시한다. */
function SavedLabel() {
  const state = useCollaboration(
    useShallow((s) => ({ status: s.status, pending: s.pending })),
  );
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
  const state = useCollaboration(
    useShallow((s) => ({ status: s.status, room: s.room })),
  );
  const shared = state.status !== 'idle';

  return (
    <section className="collaboration-panel" aria-label="디자인 공유">
      <b>함께 편집</b>
      <button
        type="button"
        className="collaboration-panel-close"
        aria-label="공유창 닫기"
        onClick={onClose}
      >
        ×
      </button>
      <p>초대 링크를 받은 사람은 같은 HTML 문서를 편집할 수 있습니다.</p>
      <p>
        함께 편집을 종료하면 서버에 저장된 문서가 즉시 삭제됩니다. 초대 링크도
        만료됩니다.
      </p>
      <MockNotice />
      {!shared && <CreateButton controller={controller} session={session} />}
      {state.room && <Invitation controller={controller} />}
      {shared && (
        <div className="collaboration-actions">
          <LeaveButton controller={controller} />
          <EndSharingButton controller={controller} />
        </div>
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
  const [password, setPassword] = useState('');
  const disabled = !controller || !session.document;

  return (
    <>
      <label>
        초대 비밀번호 (선택)
        <input
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      <button
        className="button"
        disabled={disabled}
        onClick={() => void controller?.create(password)}
      >
        함께 편집 시작하기
      </button>
    </>
  );
}

/** 세션 URL 복사와 참여자 목록을 제공한다. */
function Invitation({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const state = useCollaboration(
    useShallow((s) => ({ participants: s.participants })),
  );
  const [message, setMessage] = useState('');
  /** 전체 세션 URL을 복사하고 결과를 안내한다. */
  const copy = async () => {
    try {
      await controller?.copyInvitation();
      setMessage('초대 링크를 복사했습니다.');
    } catch {
      setMessage('복사하지 못했습니다. 아래 링크를 선택해 복사해 주세요.');
    }
  };

  return (
    <>
      <div className="collaboration-invitation">
        <label htmlFor="collaboration-invitation-url">초대 링크</label>
        <div className="collaboration-link-actions">
          <input
            id="collaboration-invitation-url"
            aria-label="세션 공유 URL"
            readOnly
            value={controller?.invitationUrl() || ''}
            onFocus={(event) => event.currentTarget.select()}
          />
          <button onClick={() => void copy()}>초대 링크 복사</button>
        </div>
      </div>
      {message && <p role="status">{message}</p>}
      <div className="collaboration-participants">
        <span>참여자 {state.participants.length}명</span>
        <div className="collaboration-people" aria-label="참여자 목록">
          {state.participants.map((person) => (
            <span key={person.id} style={{ borderColor: person.color }}>
              <i style={{ background: person.color }} />
              익명 {person.id.slice(0, 4)}
              {person.id === controller?.clientId ? ' (나)' : ''}
            </span>
          ))}
        </div>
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
  const state = useCollaboration(
    useShallow((s) => ({ pending: s.pending, status: s.status })),
  );
  const disabled = state.pending && state.status === 'connected';

  return (
    <button disabled={disabled} onClick={() => leaveCollaboration(controller)}>
      나만 나가기
    </button>
  );
}

/** 나만 나가기는 서버 데이터를 유지한다는 점을 확인한다. */
function leaveCollaboration(
  controller: CollaborationSession | null,
  askFirst = true,
) {
  const confirmed =
    !askFirst ||
    window.confirm(
      '협업에서 나갈까요? 다른 참여자와 서버 데이터는 유지되며, 현재 화면은 단독으로 계속 편집할 수 있습니다.',
    );

  if (confirmed) {
    controller?.leave();
  }
}

/** 서버 삭제는 생성자가 내용을 확인한 뒤 명시적으로 요청한다. */
function EndSharingButton({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const unavailable = !controller?.canEnd();

  if (unavailable) {
    return null;
  }

  return <EndSharingAction controller={controller!} />;
}

function EndSharingAction({
  controller,
}: {
  controller: CollaborationSession;
}) {
  const [ending, setEnding] = useState(false);
  const [error, setError] = useState('');
  const end = async () => {
    const confirmed = window.confirm(
      '함께 편집을 종료하고 서버 데이터를 즉시 삭제할까요? 모든 참여자의 연결과 초대 링크가 종료됩니다. 서버 데이터는 복구할 수 없으며, 현재 화면은 각자의 브라우저에 남습니다.',
    );

    const cancelled = !confirmed;

    if (cancelled) {
      return;
    }

    setEnding(true);
    setError('');

    try {
      await controller.end();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setEnding(false);
    }
  };

  return (
    <>
      <button
        className="collaboration-end"
        disabled={ending}
        onClick={() => void end()}
      >
        {ending ? '서버 데이터 삭제 중…' : '함께 편집 종료'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

/** 연결 실패와 편집 잠금을 안내한다. */
export function CollaborationNotice({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const state = useCollaboration(
    useShallow((s) => ({ status: s.status, error: s.error })),
  );
  const warning = !['idle', 'connected'].includes(state.status);
  const noWarning = !warning && !state.error;

  if (noWarning) {
    return null;
  }

  return (
    <div className="design-message" role="status">
      {state.error || '최신 편집 상태를 불러오는 동안 편집이 잠깁니다.'}
      {state.status === 'failed' && (
        <button onClick={() => controller?.retryConnection()}>다시 연결</button>
      )}
      <button
        onClick={() => leaveCollaboration(controller, state.status !== 'idle')}
      >
        {state.status === 'idle' ? '알림 닫기' : '협업 나가기'}
      </button>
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
  const { participants } = useCollaboration(
    useShallow((s) => ({ participants: s.participants })),
  );
  const design = useDesign(useShallow((s) => ({ revision: s.revision })));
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
