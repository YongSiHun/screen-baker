import { useShallow } from 'zustand/react/shallow';
import type { DeviceKind } from '../types/project';
import type { ScreenshotUploadProps } from '../types/components';
import { useProject } from '../store/useProject';
import { getSlideImage } from '../services/images';
import { Icon } from '../../../core/components/Icons';
import { DEVICE_LABELS as labels } from '../constants/devices';
import { useScreenshotUpload } from '../hooks/useScreenshotUpload';
import {
  deviceGeometry,
  recommendedImageSize,
  imageAspectRatio,
} from '../../rendering/utils/deviceGeometry';
/** 이미지 재사용별 업로드 안내 */
function uploadHint(image: ReturnType<typeof getSlideImage>, kind: DeviceKind) {
  const hasNoImage = image === undefined;

  if (hasNoImage) {
    return '여러 장을 선택하면 슬라이드가 한 장씩 추가됩니다.';
  }

  const isReusedImage = image.reused;

  if (isReusedImage) {
    return (
      labels[image.device] +
      ' 화면 재사용 중 · ' +
      labels[kind] +
      ' 전용 화면 추가 가능'
    );
  }

  return labels[kind] + ' 화면 교체 · 여러 장 선택 가능';
}

/** 업로드 영역·원본 권장 크기 */
export function ScreenshotUpload({
  kind,
  preset,
  onUploading,
}: ScreenshotUploadProps) {
  const { design, images } = useProject(
    useShallow((state) => ({
      design: state.project.design,
      images: state.project.slides.find(
        (slide) => slide.id === state.selectedId,
      )!.images,
    })),
  );
  const image = getSlideImage({ images }, kind);
  const { frame, screen, aspect } = deviceGeometry(
    preset.width,
    preset.height,
    design,
    kind,
  );
  const source = image?.bitmap ?? aspect;
  const recommended = recommendedImageSize(screen, source);
  const ratio = imageAspectRatio(source.width, source.height);
  const { input, drag, setDrag, busy, error, upload } = useScreenshotUpload(
    kind,
    onUploading,
  );

  return (
    <section>
      <h3>
        <span>01</span> 앱 스크린샷
      </h3>
      <button
        className={drag ? 'upload-zone dragging' : 'upload-zone'}
        disabled={busy}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          void upload(e.dataTransfer.files);
        }}
      >
        <span className="upload-icon">
          <Icon name="upload" size={23} />
        </span>
        <UploadLabel busy={busy} />
        <span className="upload-recommendation">
          <span>{labels[frame]} 첨부 이미지 권장 해상도</span>
          <strong>
            {recommended.width.toLocaleString()} ×{' '}
            {recommended.height.toLocaleString()} px 이상 ({ratio})
          </strong>
          {image && (
            <small>
              원본 {image.bitmap.width.toLocaleString()} ×{' '}
              {image.bitmap.height.toLocaleString()} px ·{' '}
              {recommended.sufficient ? '충분한 해상도' : '더 큰 원본 권장'}
            </small>
          )}
        </span>
        <small>PNG, JPEG, WebP · 파일당 최대 25MB · 한 번에 20장</small>
        <em>{uploadHint(image, kind)}</em>
      </button>
      <p className="field-help">
        선택한 기기 화면에 맞춰 자동 조정합니다. 원본 비율은 유지되며 넘치는
        부분은 중앙 기준으로 잘립니다.
      </p>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        multiple
        hidden
        onChange={(e) => void upload(e.target.files)}
      />
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

function UploadLabel({ busy }: { busy: boolean }) {
  return <b>{busy ? '이미지 읽는 중…' : '이미지 선택 또는 여기에 놓기'}</b>;
}
