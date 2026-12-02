import type { StatusProps } from '../types/components';
import { useShallow } from 'zustand/react/shallow';
import { useDesign } from '../stores/useDesign';
/** 편집 방식에 맞는 저장·보관 안내를 표시한다. */
export function DesignStatus({
  session,
  left,
  right,
  setLeft,
  setRight,
}: StatusProps) {
  const state = useDesign(
    useShallow((s) => ({ select: s.select, revision: s.revision })),
  );

  const empty = !session.document;

  if (empty) {
    return null;
  }

  return (
    <footer className="design-status">
      <button disabled={!session.document} onClick={() => setLeft(!left)}>
        {left ? '레이어 접기' : '레이어 펼치기'}
      </button>
      <button disabled={!session.document} onClick={() => setRight(!right)}>
        {right ? '속성 접기' : '속성 펼치기'}
      </button>
      <span>
        드래그: 요소 이동 · Alt + 드래그: 순서 변경 · 텍스트 클릭: 바로 편집 ·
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
      <span>
        {session.collaboration
          ? '협업 · 서버 자동 저장 · 마지막 수정 후 30일 보관'
          : '브라우저에서만 처리 · 자동 저장 없음'}
      </span>
    </footer>
  );
}
