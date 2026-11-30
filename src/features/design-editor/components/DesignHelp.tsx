import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { designHelp } from '../constants/help';

const toolExamples: Record<string, string> = {
  '가로 →': 'display:flex;flex-direction:row',
  '세로 ↓': 'display:flex;flex-direction:column',
  '격자 열 수': 'display:grid;grid-template-columns:repeat(3,1fr)',
  '색상 입력': 'background:#2563eb;color:white',
  '색상 투명도': 'opacity:0.5',
  '너비 맞춤': 'width:100px',
  '높이 맞춤': 'height:64px',
  '스타일 복사': 'background:#2563eb;color:white;border-radius:16px',
  '스타일 붙여넣기': 'background:#2563eb;color:white;border-radius:16px',
  '자유 배치로 전환': 'position:absolute;left:100px;top:32px',
  '이전 배치로 복원': 'position:static',
};
function previewStyle(topic: string, value: string) {
  const cssProperty = /^[a-z-]+$/.test(topic);
  const gradient = /그라데이션|색상 지점/.test(topic);

  if (cssProperty) {
    return topic + ':' + value;
  }

  if (gradient) {
    return 'background:linear-gradient(90deg,#2563eb,#a78bfa,#fff)';
  }

  return toolExamples[topic] || 'background:#dbeafe;color:#1d4ed8';
}

function exampleImage(topic: string, value: string) {
  const style = previewStyle(topic, value);
  const layout =
    /^(display|flex-direction|flex-wrap|justify-content|align-items|grid-template|gap|row-gap|column-gap)/.test(
      topic,
    ) || ['가로 →', '세로 ↓', '격자 열 수'].includes(topic);
  const containerStyle = layout ? style : '';
  const targetStyle = layout ? '' : style;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="440" height="220" viewBox="0 0 440 220"><foreignObject width="440" height="220"><div xmlns="http://www.w3.org/1999/xhtml" style="font:14px sans-serif;background:#f1f5f9;padding:20px;height:220px;box-sizing:border-box"><div style="color:#475569;margin-bottom:12px">${topic}</div><div style="position:relative;display:flex;gap:12px;align-items:center;border:1px dashed #94a3b8;padding:12px;min-height:120px;${containerStyle}"><div style="box-sizing:border-box;flex-shrink:0;width:88px;min-height:48px;background:#bfdbfe;color:#1e3a8a;border:2px solid #2563eb;padding:8px;${targetStyle}">Aa<br/>Sample</div><div style="background:#ddd6fe;color:#5b21b6;border-radius:4px;padding:8px">Bb</div><div style="background:#a7f3d0;color:#065f46;border-radius:4px;padding:8px">Cc</div></div></div></foreignObject></svg>`;

  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function HelpDialog({ topic, close }: { topic: string; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const help = designHelp(topic);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return createPortal(
    <dialog
      ref={ref}
      className="design-help-dialog"
      aria-label={`${topic} 도움말`}
      onCancel={close}
      onClick={(event) => {
        const backdrop = event.target === event.currentTarget;

        if (backdrop) {
          close();
        }
      }}
    >
      <div className="design-help-heading">
        <h2>{topic}</h2>
        <button type="button" onClick={close} aria-label="도움말 닫기">
          ×
        </button>
      </div>
      <p>{help.description}</p>
      <figure>
        <img
          src={exampleImage(topic, help.example)}
          alt={`${topic} 적용 예시`}
        />
        <figcaption>
          입력 예시: <code>{help.example}</code>
        </figcaption>
      </figure>
      <p className="design-hint">
        예시는 속성의 이해를 돕는 샘플입니다. 실제 결과는 선택 요소의 구조와
        기존 스타일에 따라 달라집니다.
      </p>
      <button type="button" onClick={close}>
        확인
      </button>
    </dialog>,
    document.body,
  );
}

export function DesignHelp({ topic }: { topic: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="design-help-button"
        aria-label={`${topic} 도움말`}
        title={`${topic} 도움말`}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setOpen(true);
        }}
      >
        ?
      </button>
      {open && <HelpDialog topic={topic} close={() => setOpen(false)} />}
    </>
  );
}

export function HelpLabel({
  topic,
  children,
}: {
  topic: string;
  children: ReactNode;
}) {
  return (
    <span className="design-help-label">
      <span>{children}</span>
      <DesignHelp topic={topic} />
    </span>
  );
}

export function HelpAction({
  topic,
  children,
}: {
  topic: string;
  children: ReactNode;
}) {
  return (
    <div className="design-help-action">
      {children}
      <DesignHelp topic={topic} />
    </div>
  );
}
