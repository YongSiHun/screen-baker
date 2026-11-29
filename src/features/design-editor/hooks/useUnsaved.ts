import { useEffect } from 'react';
import { useBlocker } from 'react-router';
import type { DesignSession } from '../services/session';
import { unsavedChanges } from '../services/pageState';
export function useUnsaved(session: DesignSession) {
  const blocker = useBlocker(() => unsavedChanges(session));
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
      const hasUnsavedChanges = unsavedChanges(session);

      if (hasUnsavedChanges) {
        event.preventDefault();
        event.returnValue = '';
      }
    };

    window.addEventListener('beforeunload', before);

    return () => window.removeEventListener('beforeunload', before);
  }, [session]);
}
