export interface CompressedMealImage {
  /** Bounded DataURL suitable for submitting to the /api proxy (well under 4 MB). */
  uploadDataUrl: string;
  /** Lightweight DataURL suitable for local IndexedDB persistence. */
  thumbnailDataUrl: string;
}

export const AI_UPLOAD_MAX_DIMENSION = 1280;
export const AI_UPLOAD_MAX_BYTES = 2 * 1024 * 1024; // 2 MB, safely below 4 MB proxy limit
export const THUMBNAIL_MAX_DIMENSION = 280;
export const THUMBNAIL_QUALITY = 0.65;

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('无法读取图片文件'));
      }
    };
    reader.onerror = () => {
      reject(new Error('读取图片文件失败'));
    };
    reader.readAsDataURL(blob);
  });
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('图片解码失败'));
    img.src = dataUrl;
  });
}

function renderResizedJpeg(
  image: HTMLImageElement,
  maxDimension: number,
  quality: number
): string | null {
  if (typeof document === 'undefined') return null;

  const naturalWidth = image.naturalWidth || image.width;
  const naturalHeight = image.naturalHeight || image.height;
  if (!naturalWidth || !naturalHeight) return null;

  const canvas = document.createElement('canvas');
  let ctx: CanvasRenderingContext2D | null = null;
  try {
    ctx = canvas.getContext('2d');
  } catch {
    return null;
  }
  if (!ctx) return null;

  const scale = Math.min(
    1,
    maxDimension / Math.max(naturalWidth, naturalHeight)
  );
  const targetWidth = Math.max(1, Math.round(naturalWidth * scale));
  const targetHeight = Math.max(1, Math.round(naturalHeight * scale));

  canvas.width = targetWidth;
  canvas.height = targetHeight;
  ctx.drawImage(image, 0, 0, targetWidth, targetHeight);

  try {
    const output = canvas.toDataURL('image/jpeg', quality);
    if (!output || output === 'data:,') return null;
    return output;
  } catch {
    return null;
  }
}

function compressForUpload(
  image: HTMLImageElement,
  fallbackDataUrl: string
): string {
  const attempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: AI_UPLOAD_MAX_DIMENSION, quality: 0.8 },
    { maxDim: 1024, quality: 0.7 },
    { maxDim: 800, quality: 0.6 },
    { maxDim: 640, quality: 0.5 },
  ];

  let lastResult: string | null = null;
  for (const attempt of attempts) {
    const rendered = renderResizedJpeg(image, attempt.maxDim, attempt.quality);
    if (!rendered) {
      return fallbackDataUrl;
    }
    lastResult = rendered;
    if (rendered.length <= AI_UPLOAD_MAX_BYTES) {
      return rendered;
    }
  }

  return lastResult ?? fallbackDataUrl;
}

/**
 * Dual-tier client image compression:
 * 1. uploadDataUrl: resized & compressed JPEG bounded well below the 4 MB /api proxy limit.
 * 2. thumbnailDataUrl: lightweight thumbnail for IndexedDB persistence.
 * Gracefully falls back to the raw DataURL when Canvas 2D is unavailable (e.g. jsdom).
 */
export async function compressMealImage(
  file: Blob
): Promise<CompressedMealImage> {
  const rawDataUrl = await readBlobAsDataUrl(file);

  // Detect if Canvas 2D is available before attempting image decode
  const isJsdom =
    typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent);
  let hasCanvas2d = false;
  if (!isJsdom && typeof document !== 'undefined') {
    try {
      const probe = document.createElement('canvas');
      hasCanvas2d = Boolean(probe.getContext('2d'));
    } catch {
      hasCanvas2d = false;
    }
  }

  if (!hasCanvas2d) {
    if (rawDataUrl.length > 3.5 * 1024 * 1024) {
      throw new Error('图片体积过大，请选择更小的图片后重试');
    }
    return {
      uploadDataUrl: rawDataUrl,
      thumbnailDataUrl: rawDataUrl,
    };
  }

  try {
    const image = await loadImage(rawDataUrl);
    const uploadDataUrl = compressForUpload(image, rawDataUrl);
    const thumbnailDataUrl =
      renderResizedJpeg(image, THUMBNAIL_MAX_DIMENSION, THUMBNAIL_QUALITY) ??
      uploadDataUrl;

    if (uploadDataUrl.length > 3.5 * 1024 * 1024) {
      throw new Error('图片压缩后仍超出上传大小限制，请更换图片重试');
    }

    return {
      uploadDataUrl,
      thumbnailDataUrl,
    };
  } catch (err) {
    if (err instanceof Error && err.message.includes('上传大小限制')) {
      throw err;
    }
    if (rawDataUrl.length > 3.5 * 1024 * 1024) {
      throw new Error('图片体积过大，请选择更小的图片后重试');
    }
    return {
      uploadDataUrl: rawDataUrl,
      thumbnailDataUrl: rawDataUrl,
    };
  }
}
