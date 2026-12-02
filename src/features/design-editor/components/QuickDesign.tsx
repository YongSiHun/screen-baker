import { HelpLabel, HelpAction } from './DesignHelp';
import { useShallow } from 'zustand/react/shallow';
import { useDesign } from '../stores/useDesign';
import type { DesignSession } from '../services/session';
import {
  applyStyles,
  copyAppearance,
  matchSize,
} from '../services/quickActions';

export function QuickDesign({
  session,
  elements,
  appearance,
  setAppearance,
}: {
  session: DesignSession;
  elements: HTMLElement[];
  appearance: Record<string, string> | null;
  setAppearance: (value: Record<string, string>) => void;
}) {
  const state = useDesign(
    useShallow((s) => ({
      update: s.update,
      selected: s.selected,
      revision: s.revision,
      scope: s.scope,
      className: s.className,
      responsive: s.responsive,
      width: s.width,
    })),
  );
  const showSizeTools = elements.length > 1;
  const element = elements[0];
  const container = elements.every(
    (item) =>
      item.namespaceURI === 'http://www.w3.org/1999/xhtml' &&
      item.childElementCount > 0,
  );
  const computed = element.ownerDocument.defaultView!.getComputedStyle(element);
  const common = (property: string) => {
    const values = elements.map((item) =>
      item.ownerDocument
        .defaultView!.getComputedStyle(item)
        .getPropertyValue(property),
    );

    return values.every((value) => value === values[0]) ? values[0] : '';
  };

  const perform = (action: () => void) => {
    try {
      action();
    } catch (error) {
      state.update({ message: (error as Error).message });
    }
  };

  const apply = (values: Record<string, string>) =>
    perform(() => applyStyles(session, state.selected, values, state));
  const flex = computed.display.includes('flex');

  return (
    <section className="quick-design" aria-label="빠른 디자인">
      <h2>빠른 디자인</h2>
      {container && (
        <>
          <span className="quick-label">자동 배치 · 선택한 요소의 내부</span>
          <div
            className="quick-buttons"
            role="group"
            aria-label="자동 배치 방향"
          >
            <HelpAction topic="가로 →">
              <button
                aria-pressed={elements.every(
                  (item) =>
                    item.ownerDocument.defaultView!.getComputedStyle(item)
                      .display === 'flex' &&
                    item.ownerDocument.defaultView!.getComputedStyle(item)
                      .flexDirection === 'row',
                )}
                onClick={() =>
                  apply({ display: 'flex', 'flex-direction': 'row' })
                }
              >
                가로 →
              </button>
            </HelpAction>
            <HelpAction topic="세로 ↓">
              <button
                aria-pressed={elements.every(
                  (item) =>
                    item.ownerDocument.defaultView!.getComputedStyle(item)
                      .display === 'flex' &&
                    item.ownerDocument.defaultView!.getComputedStyle(item)
                      .flexDirection === 'column',
                )}
                onClick={() =>
                  apply({ display: 'flex', 'flex-direction': 'column' })
                }
              >
                세로 ↓
              </button>
            </HelpAction>
            <HelpAction topic="격자 열 수">
              <select
                aria-label="격자 열 수"
                value=""
                onChange={(event) =>
                  apply({
                    display: 'grid',
                    'grid-template-columns':
                      'repeat(' + event.target.value + ', minmax(0, 1fr))',
                  })
                }
              >
                <option value="" disabled>
                  격자 배치
                </option>
                <option value="2">2열 격자</option>
                <option value="3">3열 격자</option>
                <option value="4">4열 격자</option>
              </select>
            </HelpAction>
          </div>
          <div className="quick-fields">
            <label>
              <HelpLabel topic="gap">요소 간격</HelpLabel>
              <input
                key={state.selected.join() + common('gap')}
                aria-label="자동 배치 요소 간격"
                placeholder={common('gap') || '혼합'}
                defaultValue={common('gap')}
                onBlur={(event) => {
                  const value = event.target.value.trim();
                  const changed = Boolean(value && value !== common('gap'));

                  if (changed) {
                    apply({
                      gap: /^\d+(\.\d+)?$/.test(value) ? value + 'px' : value,
                    });
                  }
                }}
              />
            </label>
            <label>
              <HelpLabel topic="padding">안쪽 여백</HelpLabel>
              <input
                key={state.selected.join() + common('padding')}
                aria-label="자동 배치 안쪽 여백"
                placeholder={common('padding') || '혼합'}
                defaultValue={common('padding')}
                onBlur={(event) => {
                  const value = event.target.value.trim();
                  const changed = Boolean(value && value !== common('padding'));

                  if (changed) {
                    apply({
                      padding: /^\d+(\.\d+)?$/.test(value)
                        ? value + 'px'
                        : value,
                    });
                  }
                }}
              />
            </label>
          </div>
          {(flex || computed.display === 'grid') && (
            <div className="quick-fields">
              <label>
                <HelpLabel topic="justify-content">진행 방향 정렬</HelpLabel>
                <select
                  aria-label="진행 방향 정렬"
                  value={common('justify-content')}
                  onChange={(event) =>
                    apply({ 'justify-content': event.target.value })
                  }
                >
                  <option value="" disabled>
                    혼합
                  </option>
                  <option value="normal">기본</option>
                  <option value="flex-start">시작</option>
                  <option value="center">가운데</option>
                  <option value="flex-end">끝</option>
                  <option value="space-between">균등 간격</option>
                  <option value="start">시작 (격자)</option>
                  <option value="end">끝 (격자)</option>
                </select>
              </label>
              <label>
                <HelpLabel topic="align-items">교차 방향 정렬</HelpLabel>
                <select
                  aria-label="교차 방향 정렬"
                  value={common('align-items')}
                  onChange={(event) =>
                    apply({ 'align-items': event.target.value })
                  }
                >
                  <option value="" disabled>
                    혼합
                  </option>
                  <option value="normal">기본</option>
                  <option value="stretch">채우기</option>
                  <option value="flex-start">시작</option>
                  <option value="center">가운데</option>
                  <option value="flex-end">끝</option>
                  <option value="start">시작 (격자)</option>
                  <option value="end">끝 (격자)</option>
                  <option value="baseline">글자 기준선</option>
                </select>
              </label>
            </div>
          )}
        </>
      )}
      <div hidden={!showSizeTools}>
        <div
          className="quick-buttons"
          role="group"
          aria-label="선택 요소 크기 맞춤"
        >
          <HelpAction topic="너비 맞춤">
            <button
              disabled={elements.length < 2}
              title="첫 번째 선택 요소의 실제 너비에 맞춥니다."
              onClick={() =>
                perform(() =>
                  matchSize(session, state.selected, 'width', state),
                )
              }
            >
              너비 맞춤
            </button>
          </HelpAction>
          <HelpAction topic="높이 맞춤">
            <button
              disabled={elements.length < 2}
              title="첫 번째 선택 요소의 실제 높이에 맞춥니다."
              onClick={() =>
                perform(() =>
                  matchSize(session, state.selected, 'height', state),
                )
              }
            >
              높이 맞춤
            </button>
          </HelpAction>
        </div>
      </div>
      <div
        className="quick-buttons"
        role="group"
        aria-label="스타일 복사와 붙여넣기"
      >
        <HelpAction topic="스타일 복사">
          <button
            disabled={elements.length !== 1}
            title="색상·글꼴·테두리·효과를 복사합니다."
            onClick={() => {
              setAppearance(copyAppearance(element));
              state.update({
                message: '스타일을 복사했습니다. 적용할 요소를 선택하세요.',
              });
            }}
          >
            스타일 복사
          </button>
        </HelpAction>
        <HelpAction topic="스타일 붙여넣기">
          <button
            disabled={!appearance}
            onClick={() => {
              if (appearance) {
                apply(appearance);
              }
            }}
          >
            스타일 붙여넣기
          </button>
        </HelpAction>
      </div>
    </section>
  );
}
