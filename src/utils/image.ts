/**
 * Клиентская валидация, ресайз и сжатие фотографий перед загрузкой в Supabase Storage.
 * Бакет `cat-photos` принимает image/jpeg, image/png, image/webp до 5 МБ.
 */

export const MAX_STORAGE_FILE_BYTES = 5 * 1024 * 1024; // 5 МБ (лимит бакета Supabase)
const TARGET_MAX_BYTES = 4.6 * 1024 * 1024;
const MAX_INPUT_FILE_BYTES = 25 * 1024 * 1024; // 25 МБ до сжатия
const MAX_DIMENSION_PX = 1800;
const AI_PREVIEW_MAX_DIMENSION_PX = 512;

export type AllowedUploadMime = 'image/webp' | 'image/jpeg';

export interface PreparedImage {
  readonly blob: Blob;
  readonly mimeType: AllowedUploadMime;
  readonly extension: 'webp' | 'jpg';
  readonly width: number;
  readonly height: number;
  readonly originalSize: number;
  readonly compressedSize: number;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function isSupportedImageFile(file: File): boolean {
  if (file.type === 'image/svg+xml') return false;
  if (file.type.startsWith('image/')) return true;
  return /\.(jpe?g|png|webp|avif|bmp|gif)$/i.test(file.name);
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}

async function decodeImage(file: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => bitmap.close(),
      };
    } catch {
      // Переходим на резервный способ через HTMLImageElement
    }
  }

  return new Promise<DecodedImage>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.decoding = 'async';

    img.onload = () => {
      resolve({
        source: img,
        width: img.naturalWidth,
        height: img.naturalHeight,
        cleanup: () => URL.revokeObjectURL(objectUrl),
      });
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Не удалось прочитать изображение. Попробуй JPEG, PNG или WebP.'));
    };

    img.src = objectUrl;
  });
}

function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: AllowedUploadMime,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

async function encodeCanvas(
  canvas: HTMLCanvasElement,
  quality: number
): Promise<{ blob: Blob; mimeType: AllowedUploadMime; extension: 'webp' | 'jpg' }> {
  const webpBlob = await canvasToBlob(canvas, 'image/webp', quality);
  if (webpBlob && webpBlob.type === 'image/webp') {
    return { blob: webpBlob, mimeType: 'image/webp', extension: 'webp' };
  }

  const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', quality);
  if (jpegBlob) {
    return { blob: jpegBlob, mimeType: 'image/jpeg', extension: 'jpg' };
  }

  throw new Error('Браузер не смог подготовить изображение к загрузке.');
}

/**
 * Сжимает и масштабирует выбранный файл фотографии так, чтобы он гарантированно
 * соответствовал формату и лимиту размера бакета `cat-photos` в Supabase.
 */
export async function preparePhotoForUpload(file: File): Promise<PreparedImage> {
  if (!isSupportedImageFile(file)) {
    throw new Error('Выбери файл изображения (JPEG, PNG или WebP).');
  }

  if (file.size === 0) {
    throw new Error('Файл пустой. Выбери другую фотографию.');
  }

  if (file.size > MAX_INPUT_FILE_BYTES) {
    throw new Error('Файл слишком большой (больше 25 МБ). Выбери фото поменьше.');
  }

  const decoded = await decodeImage(file);

  try {
    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(decoded.width, decoded.height));
    let targetWidth = Math.max(1, Math.round(decoded.width * scale));
    let targetHeight = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не удалось инициализировать обработку изображения.');
    }

    const qualitySteps = [0.86, 0.76, 0.66, 0.56];
    let encoded: { blob: Blob; mimeType: AllowedUploadMime; extension: 'webp' | 'jpg' } | null =
      null;

    for (let attempt = 0; attempt < qualitySteps.length; attempt++) {
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      // Заливаем мягким белым фоном на случай PNG с прозрачностью
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
      ctx.drawImage(decoded.source, 0, 0, targetWidth, targetHeight);

      encoded = await encodeCanvas(canvas, qualitySteps[attempt]);
      if (encoded.blob.size <= TARGET_MAX_BYTES) {
        break;
      }

      // Если всё ещё велико — дополнительно уменьшаем размер кадра
      targetWidth = Math.max(1, Math.round(targetWidth * 0.8));
      targetHeight = Math.max(1, Math.round(targetHeight * 0.8));
    }

    if (!encoded || encoded.blob.size > MAX_STORAGE_FILE_BYTES) {
      throw new Error('Не удалось сжать фото до 5 МБ. Попробуй другое изображение.');
    }

    return {
      blob: encoded.blob,
      mimeType: encoded.mimeType,
      extension: encoded.extension,
      width: targetWidth,
      height: targetHeight,
      originalSize: file.size,
      compressedSize: encoded.blob.size,
    };
  } finally {
    decoded.cleanup();
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIndex = result.indexOf(',');
      resolve(commaIndex >= 0 ? result.slice(commaIndex + 1) : result);
    };
    reader.onerror = () => {
      reject(new Error('Не удалось закодировать изображение для ИИ.'));
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Готовит компактную JPEG-версию снимка (до 768px) в base64 для быстрой отправки в Gemini.
 */
export async function prepareImageForAi(
  source: Blob
): Promise<{ base64: string; mimeType: 'image/jpeg' }> {
  const decoded = await decodeImage(source);

  try {
    const scale = Math.min(
      1,
      AI_PREVIEW_MAX_DIMENSION_PX / Math.max(decoded.width, decoded.height)
    );
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не удалось подготовить изображение для ИИ.');
    }

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(decoded.source, 0, 0, width, height);

    const jpegBlob = await canvasToBlob(canvas, 'image/jpeg', 0.72);
    if (!jpegBlob) {
      throw new Error('Не удалось сжать изображение для анализа ИИ.');
    }

    const base64 = await blobToBase64(jpegBlob);
    return { base64, mimeType: 'image/jpeg' };
  } finally {
    decoded.cleanup();
  }
}
