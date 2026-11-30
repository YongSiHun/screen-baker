import { HelpLabel } from './DesignHelp';
import { useEffect, useState } from 'react';
const recent: string[] = [];
function colorChannels(value: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d')!;
  context.fillStyle = value;
  context.fillRect(0, 0, 1, 1);

  return context.getImageData(0, 0, 1, 1).data;
}

export function colorHex(value: string) {
  return (
    '#' +
    [...colorChannels(value)]
      .slice(0, 3)
      .map((channel) => channel.toString(16).padStart(2, '0'))
      .join('')
  );
}

export function ColorField({
  value,
  onChange,
  palette = [],
}: {
  value: string;
  onChange: (value: string) => void;
  palette?: string[];
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const commit = (color: string) => {
    setDraft(color);
    onChange(color);
    recent.unshift(color);
    recent.splice(12);
  };

  const colors = [...new Set([...recent, ...palette])].slice(0, 24);

  return (
    <div className="color-field">
      <HelpLabel topic="색상 입력">색상</HelpLabel>
      <div className="color-inputs">
        <input
          aria-label="색상 선택"
          type="color"
          value={colorHex(draft)}
          onChange={(event) => commit(event.target.value)}
        />
        <input
          aria-label="HEX, RGB 또는 RGBA 색상"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => commit(draft)}
          onKeyDown={(event) => {
            const isEnterKey = event.key === 'Enter';

            if (isEnterKey) {
              commit(draft);
            }
          }}
        />
      </div>
      <label>
        <HelpLabel topic="색상 투명도">투명도</HelpLabel>
        <input
          aria-label="색상 투명도"
          type="range"
          min="0"
          max="100"
          value={Math.round((colorChannels(draft)[3] / 255) * 100)}
          onChange={(event) => {
            const hex = colorHex(draft);
            commit(
              `rgba(${parseInt(hex.slice(1, 3), 16)}, ${parseInt(hex.slice(3, 5), 16)}, ${parseInt(hex.slice(5, 7), 16)}, ${Number(event.target.value) / 100})`,
            );
          }}
        />
      </label>
      <div className="color-swatches">
        {colors.map((color) => (
          <button
            key={color}
            title={color}
            aria-label={color}
            style={{ background: color }}
            onClick={() => commit(color)}
          />
        ))}
      </div>
    </div>
  );
}
