import type { DesignSession } from './session';
/** 협업 연결 상태에 따라 편집 잠금을 판단한다. */
export function editingLocked(status: string) {
  return status !== 'idle' && status !== 'connected';
}

/** 협업 중에는 전체 문서 이력 복원을 제한한다. */
export function historyDisabled(
  session: DesignSession,
  key: 'past' | 'future',
) {
  return !session[key].length || session.collaboration;
}

/** 문서와 연결 상태에 따라 컴포넌트 추가를 제한한다. */
export function componentDisabled(session: DesignSession, source: string) {
  return !source || !session.canEdit();
}

/** 편집 방식별로 서버 미확정 변경 또는 단독 문서 변경을 확인한다. */
export function unsavedChanges(session: DesignSession) {
  return session.collaboration
    ? session.hasUnconfirmedChanges()
    : session.dirty;
}
