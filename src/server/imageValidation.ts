import crypto from 'node:crypto';
import {
  MAX_BASE64_IMAGE_CHARS,
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_IMAGE_MB_LABEL,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/uploadLimits.ts';

export { MAX_BASE64_IMAGE_CHARS, MAX_IMAGE_DATA_URL_BYTES, MAX_RAW_IMAGE_BYTES };
export const MAX_IMAGE_BYTES = MAX_RAW_IMAGE_BYTES;

export type AllowedImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

const ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export function normalizeImageMimeType(raw: unknown): AllowedImageMimeType | null {
  if (typeof raw !== 'string') return null;
  const lower = raw.trim().toLowerCase();
  if (lower === 'image/jpg') return 'image/jpeg';
  if (ALLOWED_IMAGE_MIME_TYPES.has(lower)) {
    return lower as AllowedImageMimeType;
  }
  return null;
}

function matchesMagicBytes(buf: Buffer, mimeType: AllowedImageMimeType): boolean {
  if (buf.length < 12) return false;

  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }

  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }

  if (mimeType === 'image/webp') {
    return (
      buf[0] === 0x52 && // R
      buf[1] === 0x49 && // I
      buf[2] === 0x46 && // F
      buf[3] === 0x46 && // F
      buf[8] === 0x57 && // W
      buf[9] === 0x45 && // E
      buf[10] === 0x42 && // B
      buf[11] === 0x50 // P
    );
  }

  return false;
}

export type ImageValidationResult =
  | {
      ok: true;
      mimeType: AllowedImageMimeType;
      base64: string;
      byteLength: number;
      sha256: string;
    }
  | {
      ok: false;
      statusCode: 400 | 413;
      error: string;
    };

export function validateBase64Image(
  rawBase64: unknown,
  rawMimeType: unknown,
  maxRawBytes: number = MAX_RAW_IMAGE_BYTES
): ImageValidationResult {
  const mimeType = normalizeImageMimeType(rawMimeType);
  if (!mimeType) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Only JPEG, PNG, or WebP images are accepted.',
    };
  }

  if (typeof rawBase64 !== 'string') {
    return { ok: false, statusCode: 400, error: 'Image data is required.' };
  }

  const trimmed = rawBase64.trim();
  if (!trimmed) {
    return { ok: false, statusCode: 400, error: 'Image data is required.' };
  }

  // Exact base64 character limit matching maxRawBytes (no silent truncation).
  const maxBase64Chars = Math.ceil(maxRawBytes / 3) * 4;
  if (trimmed.length > maxBase64Chars) {
    return {
      ok: false,
      statusCode: 413,
      error: `Encoded image exceeds maximum size for a ${MAX_IMAGE_MB_LABEL} image.`,
    };
  }

  if (trimmed.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(trimmed)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Invalid base64 image encoding.',
    };
  }

  const decoded = Buffer.from(trimmed, 'base64');
  if (decoded.length === 0) {
    return { ok: false, statusCode: 400, error: 'Image data is empty.' };
  }
  if (decoded.length > maxRawBytes) {
    return {
      ok: false,
      statusCode: 413,
      error: `Image exceeds ${MAX_IMAGE_MB_LABEL} decoded size limit.`,
    };
  }

  if (!matchesMagicBytes(decoded, mimeType)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Image bytes do not match a valid JPEG, PNG, or WebP file.',
    };
  }

  const sha256 = crypto.createHash('sha256').update(decoded).digest('hex');

  return {
    ok: true,
    mimeType,
    base64: trimmed,
    byteLength: decoded.length,
    sha256,
  };
}

export function validateImageDataUrl(
  rawDataUrl: unknown,
  maxRawBytes: number = MAX_RAW_IMAGE_BYTES,
  maxDataUrlBytes: number = MAX_IMAGE_DATA_URL_BYTES
):
  | (ImageValidationResult & { ok: true; dataUrl: string })
  | { ok: false; statusCode: 400 | 413; error: string } {
  if (typeof rawDataUrl !== 'string') {
    return { ok: false, statusCode: 400, error: 'Photo is required.' };
  }
  const trimmed = rawDataUrl.trim();
  if (!trimmed) {
    return { ok: false, statusCode: 400, error: 'Photo is required.' };
  }
  if (Buffer.byteLength(trimmed, 'utf8') > maxDataUrlBytes) {
    return {
      ok: false,
      statusCode: 413,
      error: `Encoded image data URL exceeds maximum size for a ${MAX_IMAGE_MB_LABEL} image.`,
    };
  }

  const match = trimmed.match(/^data:([^;]+);base64,(.+)$/i);
  if (!match) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Photo must be a valid base64 image data URL.',
    };
  }

  const validated = validateBase64Image(match[2], match[1], maxRawBytes);
  if (!validated.ok) {
    return validated;
  }

  return {
    ...validated,
    dataUrl: `data:${validated.mimeType};base64,${validated.base64}`,
  };
}
