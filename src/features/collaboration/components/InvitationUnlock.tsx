import { useEffect, useRef, useState } from 'react';
import type { CollaborationSession } from '../services/session';

export function InvitationUnlock({
  controller,
}: {
  controller: CollaborationSession | null;
}) {
  const [invitation] = useState(() => ({
    roomId: new URL(location.href).searchParams.get('room'),
    locked: new URLSearchParams(location.hash.slice(1)).get('locked'),
  }));
  const dialog = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const protectedLink = Boolean(invitation.roomId && invitation.locked);
  useEffect(() => {
    if (protectedLink) {
      dialog.current?.showModal();
    }
  }, [protectedLink]);
  async function enter() {
    const { roomId, locked } = invitation;
    const unavailable = !controller || !roomId || !locked || busy;

    if (unavailable) {
      return;
    }

    setBusy(true);

    try {
      await controller.joinProtected(roomId, locked, password);
      setPassword('');
      dialog.current?.close();
    } catch {
      setError(
        '비밀번호를 확인해 주세요. 계속 실패하면 새 초대 링크를 요청하세요.',
      );
    } finally {
      setBusy(false);
    }
  }

  const standalone = !protectedLink;

  if (standalone) {
    return null;
  }

  return (
    <dialog
      className="invitation-dialog"
      ref={dialog}
      aria-labelledby="unlock-title"
      onCancel={(event) => {
        if (busy) {
          event.preventDefault();
        } else {
          controller?.cancelInvitation();
        }
      }}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void enter();
        }}
      >
        <h2 id="unlock-title">함께 편집 참여</h2>
        <label>
          초대 비밀번호{' '}
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error && <p role="alert">{error}</p>}
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            controller?.cancelInvitation();
            dialog.current?.close();
          }}
        >
          취소
        </button>
        <button disabled={busy || !controller}>
          {busy ? '확인 중' : '참여하기'}
        </button>
      </form>
    </dialog>
  );
}
