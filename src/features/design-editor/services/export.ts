import { exportHtml } from './document';
export function downloadFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readImage(file: File): Promise<string> {
  const valid =
    file.size <= 4 * 1024 * 1024 &&
    /^image\/(png|jpeg|webp|gif|avif)$/.test(file.type);

  const invalidImage = !valid;

  if (invalidImage) {
    return Promise.reject(
      new Error(
        '4MB 이하의 PNG, JPEG, WebP, GIF, AVIF 이미지를 선택해 주세요.',
      ),
    );
  }

  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('이미지를 읽지 못했습니다.'));
    reader.readAsDataURL(file);
  }).then(validateImage);
}

function validateImage(source: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const oversized = image.naturalWidth * image.naturalHeight > 32_000_000;

      if (oversized) {
        reject(new Error('이미지는 3,200만 픽셀 이하여야 합니다.'));

        return;
      }

      resolve(source);
    };

    image.onerror = () =>
      reject(
        new Error(
          '이미지 형식을 읽을 수 없습니다. 다른 이미지 파일을 선택해 주세요.',
        ),
      );
    image.src = source;
  });
}

export type ImageOptions = {
  format: 'png' | 'jpeg';
  full: boolean;
  scale: number;
  transparent: boolean;
  quality: number;
  width: number;
  height: number;
};
export async function rasterize(document: Document, options: ImageOptions) {
  await document.fonts.ready;
  const width = options.width;
  const height = options.full
    ? Math.max(
        options.height,
        document.documentElement.scrollHeight,
        document.body.scrollHeight,
      )
    : options.height;
  const tooLarge = width * height * options.scale ** 2 > 32_000_000;

  if (tooLarge) {
    throw new Error(
      '이미지가 3,200만 픽셀을 초과합니다. 배율이나 화면 크기를 줄여 주세요.',
    );
  }

  const html = new DOMParser().parseFromString(
    exportHtml(document),
    'text/html',
  );
  html.querySelectorAll('meta').forEach((node) => node.remove());
  html.documentElement.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
  const serialized = new XMLSerializer().serializeToString(
    html.documentElement,
  );
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="${width}" height="${height}">${serialized}</foreignObject></svg>`;
  const image = new Image();
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve();
    image.onerror = () =>
      reject(
        new Error(
          '이 문서의 이미지 변환을 지원하지 않는 브라우저입니다. HTML로 내보내거나 다른 브라우저를 사용해 주세요.',
        ),
      );
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  });
  const canvas = document.createElement('canvas');
  canvas.width = width * options.scale;
  canvas.height = height * options.scale;
  const context = canvas.getContext('2d')!;
  context.scale(options.scale, options.scale);
  const opaque = options.format === 'jpeg' || !options.transparent;

  if (opaque) {
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
  }

  context.drawImage(image, 0, 0);

  return new Promise<Blob>((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) =>
          blob
            ? resolve(blob)
            : reject(
                new Error(
                  '이미지를 만들지 못했습니다. HTML 내보내기를 사용해 주세요.',
                ),
              ),
        'image/' + options.format,
        options.quality,
      );
    } catch {
      reject(
        new Error(
          '브라우저가 이 HTML의 이미지 내보내기를 차단했습니다. HTML 내보내기를 사용해 주세요.',
        ),
      );
    }
  });
}
