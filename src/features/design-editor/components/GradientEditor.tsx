import { HelpLabel, HelpAction } from './DesignHelp';
import { gradientCss, parseGradient } from '../services/gradient';
import type { Gradient } from '../services/gradient';
import { ColorField } from './ColorField';
export function GradientEditor({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const parsed = parseGradient(value);
  const gradient = parsed;
  const commit = (next: Gradient) => {
    onChange(gradientCss(next));
  };

  const unsupportedGradient = !gradient;

  if (unsupportedGradient) {
    return (
      <div className="design-hint">
        <p>복잡한 배경은 원본 값으로 유지됩니다.</p>
        <HelpAction topic="새 그라데이션 만들기">
          <button
            onClick={() =>
              commit({
                type: 'linear',
                angle: 135,
                stops: [
                  { color: '#2563eb', position: 0 },
                  { color: '#a78bfa', position: 100 },
                ],
              })
            }
          >
            새 그라데이션 만들기
          </button>
        </HelpAction>
      </div>
    );
  }

  return (
    <div className="gradient-editor">
      <div
        className="gradient-preview"
        style={{ background: gradientCss(gradient) }}
      />
      <label>
        <HelpLabel topic="그라데이션 유형">유형</HelpLabel>
        <select
          aria-label="그라데이션 유형"
          value={gradient.type}
          onChange={(event) =>
            commit({
              ...gradient,
              type: event.target.value as Gradient['type'],
            })
          }
        >
          <option value="linear">선형</option>
          <option value="radial">원형</option>
        </select>
      </label>
      {gradient.type === 'linear' && (
        <label>
          <HelpLabel topic="그라데이션 각도">각도</HelpLabel>
          <input
            type="range"
            min="0"
            max="360"
            value={gradient.angle}
            onChange={(event) =>
              commit({ ...gradient, angle: Number(event.target.value) })
            }
          />
        </label>
      )}
      {gradient.stops.map((stop, index) => (
        <div className="gradient-stop" key={index}>
          <ColorField
            value={stop.color}
            onChange={(color) =>
              commit({
                ...gradient,
                stops: gradient.stops.map((item, i) =>
                  i === index ? { ...item, color } : item,
                ),
              })
            }
          />
          <label className="gradient-position">
            <HelpLabel topic="색상 지점 위치">위치 (%)</HelpLabel>
            <input
              aria-label={`색상 지점 ${index + 1} 위치`}
              type="number"
              min="0"
              max="100"
              value={stop.position}
              onChange={(event) =>
                commit({
                  ...gradient,
                  stops: gradient.stops.map((item, i) =>
                    i === index
                      ? { ...item, position: Number(event.target.value) }
                      : item,
                  ),
                })
              }
            />
          </label>
          <HelpAction topic="색상 지점 삭제">
            <button
              aria-label="색상 지점 삭제"
              disabled={gradient.stops.length < 3}
              onClick={() =>
                commit({
                  ...gradient,
                  stops: gradient.stops.filter((_, i) => i !== index),
                })
              }
            >
              삭제
            </button>
          </HelpAction>
        </div>
      ))}
      <HelpAction topic="색상 지점 추가">
        <button
          onClick={() =>
            commit({
              ...gradient,
              stops: [...gradient.stops, { color: '#ffffff', position: 100 }],
            })
          }
        >
          + 색상 지점
        </button>
      </HelpAction>
    </div>
  );
}
