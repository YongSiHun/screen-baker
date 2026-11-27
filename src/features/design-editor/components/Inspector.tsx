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
  OPTIONS,
  PROPERTY_GROUPS,
} from '../services/properties';
import { readImage } from '../services/export';
import type { DesignSession } from '../services/session';
import { ColorField } from './ColorField';
import { GradientEditor } from './GradientEditor';

function StyleField({
  property,
  elements,
  session,
}: {
  property: string;
  elements: HTMLElement[];
  session: DesignSession;
}) {
  const state = useDesign();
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
      <label htmlFor={'design-' + property}>{property}</label>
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

export function Inspector({ session }: { session: DesignSession }) {
  const state = useDesign();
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
        <b>디자인 속성</b>
        <span>
          {elements.length ? `${elements.length}개 선택` : '선택 없음'}
        </span>
      </div>
      {element ? (
        <>
          <ScopeEditor classes={commonClasses(elements)} session={session} />
          <ComponentProperties
            session={session}
            element={element}
            elements={elements}
          />
          {PROPERTY_GROUPS.map((group) => (
            <PropertySection
              key={group.title}
              group={group}
              elements={elements}
              session={session}
            />
          ))}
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
          더블 클릭으로 텍스트 편집
        </p>
      )}
      {document && (
        <details>
          <summary>문서 CSS 변수</summary>
          {documentVariables(document).map(([name, value]) => (
            <label key={name}>
              {name}
              <input
                key={name + value}
                defaultValue={value}
                onBlur={(event) => {
                  try {
                    session.variable(name, event.target.value);
                  } catch (error) {
                    state.update({ message: (error as Error).message });
                  }
                }}
              />
            </label>
          ))}
        </details>
      )}
    </aside>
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
  const state = useDesign();

  return (
    <div className="inspector-scope">
      <label>
        수정 범위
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
        현재 반응형 구간에만 적용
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
  const state = useDesign();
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
    <details open>
      <summary>컴포넌트</summary>
      <label>
        이름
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
        텍스트 (직접 하위 텍스트)
        <textarea
          key={state.selected.join() + directText(element)}
          defaultValue={directText(element)}
          onBlur={(event) => session.text(nodeId(element), event.target.value)}
        />
      </label>
      <label>
        부모 레이어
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
      <p className="design-hint">
        기본 드래그는 문서 순서를 유지합니다. 자유 배치는 absolute 위치로
        전환합니다. 이전 배치로 복원하면 전환 전 위치와 크기로 돌아갑니다.
      </p>
      {element.localName === 'img' && (
        <>
          <label className="design-file-button">
            이미지 교체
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
            이미지 원본 비율 유지
          </label>
        </>
      )}
      <label className="design-file-button">
        배경 이미지 업로드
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
  const state = useDesign();
  const [open, setOpen] = useState(group.title === '크기');

  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{group.title}</summary>
      {open && group.title === '레이아웃' && (
        <LayoutPresets session={session} />
      )}
      {open &&
        group.fields.map((property) => (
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

function LayoutPresets({ session }: { session: DesignSession }) {
  const state = useDesign();
  const presets: Record<string, Record<string, string>> = {
    row: { display: 'flex', 'flex-direction': 'row' },
    column: { display: 'flex', 'flex-direction': 'column' },
    grid2: {
      display: 'grid',
      'grid-template-columns': 'repeat(2, minmax(0, 1fr))',
    },
    grid3: {
      display: 'grid',
      'grid-template-columns': 'repeat(3, minmax(0, 1fr))',
    },
    grid4: {
      display: 'grid',
      'grid-template-columns': 'repeat(4, minmax(0, 1fr))',
    },
  };

  return (
    <label>
      빠른 배치
      <select
        aria-label="빠른 레이아웃 배치"
        defaultValue=""
        onChange={(event) => {
          session.begin();
          Object.entries(presets[event.target.value]).forEach(
            ([property, value]) =>
              session.style(state.selected, property, value, state),
          );
          session.end();
        }}
      >
        <option value="" disabled>
          배치 선택
        </option>
        <option value="row">가로로 나란히</option>
        <option value="column">세로로 쌓기</option>
        <option value="grid2">동일한 너비의 2열</option>
        <option value="grid3">동일한 너비의 3열</option>
        <option value="grid4">동일한 너비의 4열</option>
      </select>
    </label>
  );
}
