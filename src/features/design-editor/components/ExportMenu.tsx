import { useShallow } from 'zustand/react/shallow';
import { useState } from 'react';
import { useDesign } from '../stores/useDesign';
import type { DesignSession } from '../services/session';
import { downloadFile, rasterize } from '../services/export';
export function ExportMenu({ session }: { session: DesignSession }) {
  const state = useDesign(
    useShallow((s) => ({
      width: s.width,
      height: s.height,
      update: s.update,
      revision: s.revision,
    })),
  );
  const [format, setFormat] = useState<'png' | 'jpeg'>('png');
  const [full, setFull] = useState(false);
  const [scale, setScale] = useState(1);
  const [quality, setQuality] = useState(0.92);
  const [transparent, setTransparent] = useState(true);
  const [busy, setBusy] = useState(false);
  const filename = session.filename.replace(/\.html?$/i, '');
  const image = async () => {
    const missingDocument = !session.document;

    if (missingDocument) {
      return;
    }

    setBusy(true);

    try {
      const blob = await rasterize(session.document!, {
        format,
        full,
        scale,
        quality,
        transparent,
        width: state.width,
        height: state.height,
      });
      downloadFile(blob, filename + '.' + format);
      state.update({
        message:
          '이미지를 저장했습니다. 브라우저 변환 특성상 폰트·일부 CSS 효과가 다를 수 있으니 결과를 확인해 주세요.',
      });
    } catch (error) {
      state.update({ message: (error as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="export-menu">
      <summary className="button small">내보내기 ↗</summary>
      <div className="design-popover">
        <b>디자인 가져가기</b>
        <button
          disabled={!session.document}
          onClick={() =>
            downloadFile(
              new Blob([session.html()], { type: 'text/html;charset=utf-8' }),
              filename + '.html',
            )
          }
        >
          HTML 파일 다운로드
        </button>
        <button
          disabled={!session.document}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(session.html());
              state.update({ message: 'HTML을 클립보드에 복사했습니다.' });
            } catch {
              state.update({
                message:
                  '클립보드 접근이 차단되었습니다. HTML 다운로드를 사용해 주세요.',
              });
            }
          }}
        >
          HTML 클립보드 복사
        </button>
        <hr />
        <label>
          이미지 형식
          <select
            value={format}
            onChange={(event) =>
              setFormat(event.target.value as 'png' | 'jpeg')
            }
          >
            <option value="png">PNG</option>
            <option value="jpeg">JPEG</option>
          </select>
        </label>
        <label>
          영역
          <select
            value={full ? 'full' : 'viewport'}
            onChange={(event) => setFull(event.target.value === 'full')}
          >
            <option value="viewport">현재 뷰포트</option>
            <option value="full">전체 페이지</option>
          </select>
        </label>
        <label>
          해상도 배율
          <select
            value={scale}
            onChange={(event) => setScale(Number(event.target.value))}
          >
            {[1, 2, 3].map((value) => (
              <option key={value} value={value}>
                {value}×
              </option>
            ))}
          </select>
        </label>
        {format === 'png' ? (
          <label>
            <input
              type="checkbox"
              checked={transparent}
              onChange={(event) => setTransparent(event.target.checked)}
            />{' '}
            투명 배경 유지
          </label>
        ) : (
          <label>
            JPEG 품질 {Math.round(quality * 100)}%
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.01"
              value={quality}
              onChange={(event) => setQuality(Number(event.target.value))}
            />
          </label>
        )}
        <button
          className="button small"
          disabled={busy || !session.document}
          onClick={() => void image()}
        >
          {busy ? '이미지 만드는 중…' : '이미지 다운로드'}
        </button>
        <p className="design-hint">
          HTML 다운로드가 원본 CSS를 가장 정확하게 보존합니다. 이미지 변환은
          브라우저와 CSS 기능에 따라 차이가 있습니다.
        </p>
      </div>
    </details>
  );
}
