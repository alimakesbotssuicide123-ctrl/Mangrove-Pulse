import {
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_RAW_IMAGE_BYTES,
} from './uploadLimits.ts';

export interface ProcessedImage {
  dataUrl: string;
  base64: string;
  mimeType: string;
}

export class ImageTooLargeError extends Error {
  constructor(message: string = 'Image exceeds the 1.5 MB upload limit.') {
    super(message);
    this.name = 'ImageTooLargeError';
  }
}

export function extractBase64FromDataUrl(dataUrl: string): {
  base64: string;
  mimeType: string;
} {
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/);
  if (!match) {
    return { base64: '', mimeType: 'image/jpeg' };
  }
  return { mimeType: match[1], base64: match[2] };
}

export function estimateDecodedBase64Bytes(base64: string): number {
  const trimmed = base64.trim();
  if (!trimmed) return 0;
  const padding = trimmed.endsWith('==') ? 2 : trimmed.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((trimmed.length * 3) / 4) - padding);
}

function fitsUploadLimits(dataUrl: string, base64: string): boolean {
  if (!base64) return false;
  if (dataUrl.length > MAX_IMAGE_DATA_URL_BYTES) return false;
  return estimateDecodedBase64Bytes(base64) <= MAX_RAW_IMAGE_BYTES;
}

function assertFitsUploadLimits(dataUrl: string, base64: string): void {
  if (!fitsUploadLimits(dataUrl, base64)) {
    throw new ImageTooLargeError();
  }
}

export async function compressImageFile(file: File): Promise<ProcessedImage> {
  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to read image file'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  // Load into an HTMLImageElement so we can resize/compress oversized camera photos to fit server limits.
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = rawDataUrl;
    });

    const attempts: Array<{ maxDim: number; quality: number }> = [
      { maxDim: 960, quality: 0.78 },
      { maxDim: 960, quality: 0.62 },
      { maxDim: 760, quality: 0.55 },
      { maxDim: 640, quality: 0.48 },
    ];

    for (const attempt of attempts) {
      const scale = Math.min(1, attempt.maxDim / Math.max(img.width, img.height, 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        const { base64, mimeType } = extractBase64FromDataUrl(rawDataUrl);
        assertFitsUploadLimits(rawDataUrl, base64);
        return { dataUrl: rawDataUrl, base64, mimeType };
      }

      ctx.drawImage(img, 0, 0, width, height);
      const compressedUrl = canvas.toDataURL('image/jpeg', attempt.quality);
      const { base64, mimeType } = extractBase64FromDataUrl(compressedUrl);
      if (fitsUploadLimits(compressedUrl, base64)) {
        return { dataUrl: compressedUrl, base64, mimeType };
      }
    }

    throw new ImageTooLargeError();
  } catch (err) {
    if (err instanceof ImageTooLargeError) {
      throw err;
    }
    const { base64, mimeType } = extractBase64FromDataUrl(rawDataUrl);
    assertFitsUploadLimits(rawDataUrl, base64);
    return { dataUrl: rawDataUrl, base64, mimeType };
  }
}
