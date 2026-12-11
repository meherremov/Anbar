import { FIELD_LIMITS } from '../types/inventory';

const DATA_URL_IMAGE_PATTERN = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;

export function isValidProductImageUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > FIELD_LIMITS.IMAGE_URL_MAX) return false;
  return /^(https?:\/\/|\/)/i.test(trimmed);
}

export function isValidProductImageDataUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return true;
  if (trimmed.length > FIELD_LIMITS.IMAGE_DATA_URL_MAX) return false;
  return DATA_URL_IMAGE_PATTERN.test(trimmed);
}

export function validateImageUrl(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return isValidProductImageUrl(trimmed) ? trimmed : undefined;
}

export function validateImageDataUrl(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return isValidProductImageDataUrl(trimmed) ? trimmed : undefined;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Şəkil faylı oxunmadı.'));
    img.src = src;
  });
}

export async function compressProductImageFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Yalnız şəkil faylları (JPG, PNG, WebP) yüklənə bilər.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Şəkil faylı 15 MB-dan böyük ola bilməz.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImageElement(objectUrl);
    const maxDims = [640, 480, 360, 280];
    const qualities = [0.84, 0.72, 0.6, 0.48];

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Brauzer şəkil emalını dəstəkləmir.');
    }

    for (const maxDim of maxDims) {
      const ratio = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const w = Math.max(1, Math.round((img.width || maxDim) * ratio));
      const h = Math.max(1, Math.round((img.height || maxDim) * ratio));
      canvas.width = w;
      canvas.height = h;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);

      for (const quality of qualities) {
        const webpAttempt = canvas.toDataURL('image/webp', quality);
        if (
          webpAttempt.startsWith('data:image/webp;base64,') &&
          webpAttempt.length <= 135000 &&
          DATA_URL_IMAGE_PATTERN.test(webpAttempt)
        ) {
          return webpAttempt;
        }

        const jpegAttempt = canvas.toDataURL('image/jpeg', quality);
        if (
          jpegAttempt.startsWith('data:image/jpeg;base64,') &&
          jpegAttempt.length <= 135000 &&
          DATA_URL_IMAGE_PATTERN.test(jpegAttempt)
        ) {
          return jpegAttempt;
        }
      }
    }

    throw new Error('Şəkil ölçüsü çox böyükdür. Daha yüngül şəkil seçin.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
