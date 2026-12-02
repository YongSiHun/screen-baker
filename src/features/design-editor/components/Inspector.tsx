import { DesignHelp, HelpLabel, HelpAction } from './DesignHelp';
import { memo } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { OPTIONS, PROPERTY_GROUPS } from '../constants/properties';
import { useEffect, useRef, useState } from 'react';
import { useDesign } from '../stores/useDesign';
import {
  selectedElements,
  elementById,
  directText,
  layers,
  nodeId,
  responsiveMedia,
} from '../services/document';
import {
  authoredStyle,
  documentColors,
  documentVariables,
} from '../services/properties';
import { readImage } from '../services/export';
import type { DesignSession } from '../services/session';
import { ColorField } from './ColorField';
import { GradientEditor } from './GradientEditor';
import { QuickDesign } from './QuickDesign';

const basicLabels: Record<string, string> = {
  width: '너비',
  height: '높이',
  'background-color': '배경색',
  color: '글자색',
  'font-size': '글자 크기',
};

function StyleField({
  property,
  elements,
  session,
}: {
  property: string;
  elements: HTMLElement[];
  session: DesignSession;
}) {
  const state = useDesign(
    useShallow((s) => ({
      selected: s.selected,
      update: s.update,
      revision: s.revision,
      scope: s.scope,
      className: s.className,
      responsive: s.responsive,
      width: s.width,
    })),
  );
  const values = elements.map((element) => authoredStyle(element, property));
  const common = values.every((value) => value === values[0]);
  const original = common ? values[0] : '';
  const [value, setValue] = useState(original);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const inactive = input.current !== document.activeElement;

    if (inactive) {
      setValue(original);
    }
  }, [original]);
  const change = (next: string) => {
    setValue(next);

    try {
      session.style(state.selected, property, next, state);
    } catch (error) {
      state.update({ message: (error as Error).message });
    }
  };

  const computed = elements[0].ownerDocument
    .defaultView!.getComputedStyle(elements[0])
    .getPropertyValue(property);
  const isColor = /color$/.test(property);
  const displayed = value || computed;

  return (
    <div className="style-field">
      <div className="design-help-label">
        <label htmlFor={'design-' + property}>
          {basicLabels[property] ?? property}
        </label>
        <DesignHelp topic={property} />
      </div>
      <PropertyInput
        property={property}
        value={value}
        setValue={setValue}
        original={original}
        input={input}
        common={common}
        computed={computed}
        change={change}
      />
      {isColor && (
        <ColorField
          value={displayed}
          palette={documentColors(elements[0].ownerDocument)}
          onChange={change}
        />
      )}
      {property === 'background-image' && (
        <GradientEditor
          key={state.selected.join()}
          value={displayed}
          onChange={change}
        />
      )}
    </div>
  );
}

function InspectorView({ session }: { session: DesignSession }) {
  const state = useDesign(
    useShallow((s) => ({ selected: s.selected, revision: s.revision })),
  );
  const [appearance, setAppearance] = useState<Record<string, string> | null>(
    null,
  );
  const document = session.document;
  const elements = document ? selectedElements(document, state.selected) : [];
  const element = elements[0];

  return (
    <aside
      className="design-inspector design-panel"
      aria-label="디자인 속성"
      onFocusCapture={() => session.begin()}
      onBlurCapture={() => session.end()}
    >
      <div className="panel-title">
        <HelpLabel topic="편집 가이드">
          <b>디자인 속성</b>
        </HelpLabel>
        <span>
          {elements.length ? `${elements.length}개 선택` : '선택 없음'}
        </span>
      </div>
      <details className="design-inline-guide">
        <summary>편집 가이드</summary>
        <p>요소 선택 → 속성 조절 → 드래그로 이동 → 내보내기</p>
        <p>
          Ctrl/Cmd+클릭: 다중 선택 · Ctrl/Cmd+Z: 실행 취소
          <br />
          Alt+드래그: Flex/Grid 순서·칸 변경
          <br />각 항목의 ? 버튼에서 설명과 예시를 확인하세요.
        </p>
      </details>
      {element ? (
        <>
          {Object.keys(basicLabels)
            .filter(
              (property) =>
                !['color', 'font-size'].includes(property) ||
                elements.some((item) => item.textContent?.trim()),
            )
            .map((property) => (
              <StyleField
                key={state.selected.join() + property}
                property={property}
                elements={elements}
                session={session}
              />
            ))}
          <QuickDesign
            session={session}
            elements={elements}
            appearance={appearance}
            setAppearance={setAppearance}
          />
          <ComponentProperties
            session={session}
            element={element}
            elements={elements}
          />
          <details>
            <summary>고급 디자인 속성</summary>
            <ScopeEditor classes={commonClasses(elements)} session={session} />
            {PROPERTY_GROUPS.map((group) => (
              <PropertySection
                key={group.title}
                group={group}
                elements={elements}
                session={session}
              />
            ))}
          </details>
        </>
      ) : (
        <p className="design-empty-hint">
          화면 또는 레이어에서
          <br />
          편집할 요소를 선택하세요.
          <br />
          <br />
          Ctrl/Cmd + 클릭으로 다중 선택
          <br />
          텍스트 클릭으로 바로 편집
        </p>
      )}
      {document && <DocumentVariables document={document} session={session} />}
    </aside>
  );
}

function DocumentVariables({
  document,
  session,
}: {
  document: Document;
  session: DesignSession;
}) {
  const variables = documentVariables(document);

  return (
    <details>
      <summary>
        <HelpLabel topic="문서 CSS 변수">문서 CSS 변수</HelpLabel>
      </summary>
      {variables.length === 0 && (
        <p className="design-hint">
          이 문서에는 CSS 변수가 없습니다. 개별 요소의 색상과 크기는 위 속성에서
          수정하세요.
        </p>
      )}
      {variables.map(([name, value]) => (
        <label key={name}>
          <HelpLabel topic="문서 CSS 변수">{name}</HelpLabel>
          <input
            key={name + value}
            defaultValue={value}
            onBlur={(event) => {
              try {
                session.variable(name, event.target.value);
              } catch (error) {
                useDesign
                  .getState()
                  .update({ message: (error as Error).message });
              }
            }}
          />
        </label>
      ))}
    </details>
  );
}

type InputProps = {
  property: string;
  value: string;
  setValue: (value: string) => void;
  original: string;
  input: React.RefObject<HTMLInputElement | null>;
  common: boolean;
  computed: string;
  change: (value: string) => void;
};
function PropertyInput({
  property,
  value,
  setValue,
  original,
  input,
  common,
  computed,
  change,
}: InputProps) {
  return (
    <div className="style-input">
      {OPTIONS[property] ? (
        <select
          id={'design-' + property}
          value={value}
          onChange={(event) => change(event.target.value)}
        >
          <option value="">원본 / 혼합</option>
          {[...new Set([value, ...OPTIONS[property]])]
            .filter(Boolean)
            .map((option) => (
              <option key={option}>{option}</option>
            ))}
        </select>
      ) : (
        <input
          ref={input}
          id={'design-' + property}
          value={value}
          placeholder={common ? computed : '혼합 값'}
          onChange={(event) => setValue(event.target.value)}
          onBlur={() => {
            const changed = value !== original;

            if (changed) {
              change(value);
            }
          }}
          onKeyDown={(event) => {
            const isEnterKey = event.key === 'Enter';

            if (isEnterKey) {
              change(value);
            }
          }}
        />
      )}
      <button
        title="수정한 속성 초기화"
        aria-label={`${property} 초기화`}
        onClick={() => change('')}
      >
        ↺
      </button>
    </div>
  );
}

function ScopeEditor({
  classes,
  session,
}: {
  classes: string[];
  session: DesignSession;
}) {
  const state = useDesign(
    useShallow((s) => ({
      scope: s.scope,
      className: s.className,
      update: s.update,
      responsive: s.responsive,
      width: s.width,
    })),
  );

  return (
    <div className="inspector-scope">
      <label>
        <HelpLabel topic="수정 범위">수정 범위</HelpLabel>
        <select
          value={state.scope === 'element' ? '' : state.className}
          onChange={(event) =>
            state.update({
              scope: event.target.value ? 'class' : 'element',
              className: event.target.value,
            })
          }
        >
          <option value="">선택한 요소만</option>
          {classes.map((name) => (
            <option key={name} value={name}>
              클래스 .{name}
            </option>
          ))}
        </select>
      </label>
      {state.scope === 'class' && (
        <p className="design-hint">
          .{state.className} 클래스의 모든 요소에 적용됩니다.
        </p>
      )}
      <label>
        <input
          type="checkbox"
          checked={state.responsive}
          onChange={(event) =>
            state.update({ responsive: event.target.checked })
          }
        />{' '}
        <HelpLabel topic="현재 반응형 구간에만 적용">
          현재 반응형 구간에만 적용
        </HelpLabel>
      </label>
      {state.responsive && (
        <p className="design-hint">
          {responsiveMedia(session.document!, state.width)}
          에서 적용됩니다.
        </p>
      )}
    </div>
  );
}

function ComponentProperties({
  session,
  element,
  elements,
}: {
  session: DesignSession;
  element: HTMLElement;
  elements: HTMLElement[];
}) {
  const state = useDesign(
    useShallow((s) => ({
      update: s.update,
      selected: s.selected,
      scope: s.scope,
      className: s.className,
      responsive: s.responsive,
      width: s.width,
    })),
  );
  const document = session.document!;
  const replaceImage = async (file?: File) => {
    const missingImage = !file || !document;

    if (missingImage) {
      return;
    }

    try {
      const source = await readImage(file);
      session.edit(() =>
        elements.forEach((item) => item.setAttribute('src', source)),
      );
    } catch (error) {
      state.update({ message: (error as Error).message });
    }
  };

  return (
    <>
      <label>
        <HelpLabel topic="이름">이름</HelpLabel>
        <input
          key={nodeId(element)}
          defaultValue={element.getAttribute('data-sb-name') || ''}
          placeholder={element.localName}
          onBlur={(event) =>
            session.rename(nodeId(element), event.target.value)
          }
        />
      </label>
      <label>
        <HelpLabel topic="텍스트">텍스트</HelpLabel>
        <textarea
          key={state.selected.join()}
          value={directText(element)}
          onChange={(event) =>
            session.text(nodeId(element), event.target.value)
          }
        />
      </label>
      <details>
        <summary>요소 설정</summary>
        <label>
          <HelpLabel topic="부모 레이어">부모 레이어</HelpLabel>
          <select
            value={element.parentElement?.getAttribute('data-sb-node') || ''}
            onChange={(event) =>
              session.reparent(state.selected, event.target.value)
            }
          >
            <option value="">문서</option>
            {document &&
              layers(document)
                .filter((layer) => !state.selected.includes(layer.id))
                .map((layer) => (
                  <option key={layer.id} value={layer.id}>
                    {layer.name.slice(0, 45)}
                  </option>
                ))}
          </select>
        </label>
        <HelpAction topic="자유 배치로 전환">
          <button
            onClick={() => {
              session.free(state.selected, state);
              state.update({
                message:
                  '자유 배치를 적용했습니다. Absolute 위치는 반응형 문서 흐름에 영향을 줄 수 있습니다. 이전 배치로 복원 버튼으로 돌아갈 수 있습니다.',
              });
            }}
          >
            자유 배치로 전환
          </button>
        </HelpAction>
        <HelpAction topic="이전 배치로 복원">
          <button
            disabled={
              !state.selected.some(
                (id) =>
                  document &&
                  elementById(document, id)?.hasAttribute('data-sb-free'),
              )
            }
            onClick={() => {
              session.restoreLayout(state.selected);
              state.update({ message: '자유 배치 전의 배치로 복원했습니다.' });
            }}
          >
            이전 배치로 복원
          </button>
        </HelpAction>
        <p className="design-hint">
          자유 배치는 문서 흐름에서 분리됩니다. 반응형 화면도 확인하세요.
        </p>
        {element.localName === 'img' && (
          <>
            <label className="design-file-button">
              <HelpLabel topic="이미지 교체">이미지 교체</HelpLabel>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                onChange={(event) => void replaceImage(event.target.files?.[0])}
              />
            </label>
            <label>
              <input
                type="checkbox"
                defaultChecked
                onChange={(event) =>
                  session.style(
                    state.selected,
                    'aspect-ratio',
                    event.target.checked ? 'auto' : 'initial',
                    state,
                  )
                }
              />{' '}
              <HelpLabel topic="이미지 원본 비율 유지">
                이미지 원본 비율 유지
              </HelpLabel>
            </label>
          </>
        )}
        <label className="design-file-button">
          <HelpLabel topic="배경 이미지 업로드">배경 이미지 업로드</HelpLabel>
          <input
            type="file"
            accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
            onChange={async (event) => {
              const file = event.target.files?.[0];

              const missingFile = !file;

              if (missingFile) {
                return;
              }

              try {
                const source = await readImage(file);
                session.style(
                  state.selected,
                  'background-image',
                  `url("${source}")`,
                  state,
                );
              } catch (error) {
                state.update({ message: (error as Error).message });
              }
            }}
          />
        </label>
      </details>
    </>
  );
}

function commonClasses(elements: HTMLElement[]) {
  const element = elements[0];
  const classes = element
    ? [...element.classList].filter((name) =>
        elements.every((item) => item.classList.contains(name)),
      )
    : [];

  return classes;
}

function PropertySection({
  group,
  elements,
  session,
}: {
  group: (typeof PROPERTY_GROUPS)[number];
  elements: HTMLElement[];
  session: DesignSession;
}) {
  const state = useDesign(
    useShallow((s) => ({
      selected: s.selected,
      scope: s.scope,
      className: s.className,
      responsive: s.responsive,
    })),
  );
  const [open, setOpen] = useState(group.title === '크기');

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{group.title}</summary>
      {open &&
        group.fields
          .filter((property) => !(property in basicLabels))
          .map((property) => (
            <StyleField
              key={
                state.selected.join() +
                property +
                state.scope +
                state.className +
                state.responsive
              }
              property={property}
              elements={elements}
              session={session}
            />
          ))}
    </details>
  );
}

export const Inspector = memo(InspectorView);
