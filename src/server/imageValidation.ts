import crypto from 'node:crypto';
import sharp, { type Metadata } from 'sharp';
import {
  MAX_BASE64_IMAGE_CHARS,
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_MB_LABEL,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_WIDTH,
  MAX_RAW_IMAGE_BYTES,
} from '../lib/uploadLimits.ts';

export {
  MAX_BASE64_IMAGE_CHARS,
  MAX_IMAGE_DATA_URL_BYTES,
  MAX_IMAGE_HEIGHT,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_WIDTH,
  MAX_RAW_IMAGE_BYTES,
};
export const MAX_IMAGE_BYTES = MAX_RAW_IMAGE_BYTES;

export type AllowedImageMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

const ALLOWED_IMAGE_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

const SHARP_FORMAT_TO_MIME: Record<string, AllowedImageMimeType | undefined> = {
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const LOSSY_NORMALIZE_QUALITIES = [85, 75, 65] as const;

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

export type NormalizedImageResult =
  | {
      ok: true;
      mimeType: AllowedImageMimeType;
      base64: string;
      dataUrl: string;
      byteLength: number;
      width: number;
      height: number;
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

function classifyDecodeError(err: unknown): { statusCode: 400; error: string } {
  const message = err instanceof Error ? err.message.toLowerCase() : '';
  if (message.includes('pixel limit') || message.includes('exceeds')) {
    return {
      statusCode: 400,
      error: `Image dimensions exceed the maximum allowed limit (${MAX_IMAGE_WIDTH}x${MAX_IMAGE_HEIGHT} px).`,
    };
  }
  return {
    statusCode: 400,
    error: 'Image could not be decoded. Please upload a valid, uncorrupted JPEG, PNG, or WebP photo.',
  };
}

async function encodeNormalizedBuffer(
  decodedInput: Buffer,
  detectedMime: AllowedImageMimeType,
  maxRawBytes: number
): Promise<{ data: Buffer; width: number; height: number } | { statusCode: 413; error: string }> {
  const makePipeline = () =>
    sharp(decodedInput, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
      sequentialRead: true,
    })
      // Auto-orient based on EXIF Orientation and omit .withMetadata() so all
      // EXIF, GPS, XMP, IPTC, and ICC metadata are stripped from the normalized output.
      .rotate();

  if (detectedMime === 'image/png') {
    const out = await makePipeline()
      .png({ compressionLevel: 6 })
      .toBuffer({ resolveWithObject: true });
    if (out.data.length > maxRawBytes) {
      return {
        statusCode: 413,
        error: `Normalized image exceeds ${MAX_IMAGE_MB_LABEL} size limit. Please upload a smaller image.`,
      };
    }
    return { data: out.data, width: out.info.width, height: out.info.height };
  }

  // Deterministic quality ladder depends solely on the decoded image bytes, ensuring
  // /api/analyze-report and /api/reports always produce identical normalized bytes and SHA-256.
  for (const quality of LOSSY_NORMALIZE_QUALITIES) {
    const pipeline = makePipeline();
    const out =
      detectedMime === 'image/jpeg'
        ? await pipeline.jpeg({ quality, mozjpeg: false }).toBuffer({ resolveWithObject: true })
        : await pipeline.webp({ quality }).toBuffer({ resolveWithObject: true });

    if (out.data.length <= maxRawBytes) {
      return { data: out.data, width: out.info.width, height: out.info.height };
    }
  }

  return {
    statusCode: 413,
    error: `Normalized image exceeds ${MAX_IMAGE_MB_LABEL} size limit. Please upload a smaller image.`,
  };
}

export async function decodeAndNormalizeImage(
  rawBase64: unknown,
  rawMimeType: unknown,
  maxRawBytes: number = MAX_RAW_IMAGE_BYTES
): Promise<NormalizedImageResult> {
  const precheck = validateBase64Image(rawBase64, rawMimeType, maxRawBytes);
  if (!precheck.ok) {
    return precheck;
  }

  const decodedInput = Buffer.from(precheck.base64, 'base64');

  let metadata: Metadata;
  try {
    metadata = await sharp(decodedInput, {
      limitInputPixels: MAX_IMAGE_PIXELS,
      failOn: 'error',
      sequentialRead: true,
    }).metadata();
  } catch (err) {
    return { ok: false, ...classifyDecodeError(err) };
  }

  const detectedMime = metadata.format ? SHARP_FORMAT_TO_MIME[metadata.format] : undefined;
  if (!detectedMime) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Unsupported image format. Only JPEG, PNG, or WebP images are accepted.',
    };
  }
  if (detectedMime !== precheck.mimeType) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Image format does not match declared MIME type.',
    };
  }
  if (metadata.pages !== undefined && metadata.pages > 1) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Animated or multi-page images are not supported.',
    };
  }

  const width = metadata.width;
  const height = metadata.height;
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return {
      ok: false,
      statusCode: 400,
      error: 'Image dimensions could not be determined.',
    };
  }

  if (
    width > MAX_IMAGE_WIDTH ||
    height > MAX_IMAGE_HEIGHT ||
    width * height > MAX_IMAGE_PIXELS
  ) {
    return {
      ok: false,
      statusCode: 400,
      error: `Image dimensions exceed the maximum allowed limit (${MAX_IMAGE_WIDTH}x${MAX_IMAGE_HEIGHT} px).`,
    };
  }

  let normalized: { data: Buffer; width: number; height: number } | { statusCode: 413; error: string };
  try {
    normalized = await encodeNormalizedBuffer(decodedInput, detectedMime, maxRawBytes);
  } catch (err) {
    return { ok: false, ...classifyDecodeError(err) };
  }

  if ('statusCode' in normalized) {
    return { ok: false, statusCode: normalized.statusCode, error: normalized.error };
  }

  const sha256 = crypto.createHash('sha256').update(normalized.data).digest('hex');
  const base64 = normalized.data.toString('base64');

  return {
    ok: true,
    mimeType: detectedMime,
    base64,
    dataUrl: `data:${detectedMime};base64,${base64}`,
    byteLength: normalized.data.length,
    width: normalized.width,
    height: normalized.height,
    sha256,
  };
}

export async function decodeAndNormalizeImageDataUrl(
  rawDataUrl: unknown,
  maxRawBytes: number = MAX_RAW_IMAGE_BYTES,
  maxDataUrlBytes: number = MAX_IMAGE_DATA_URL_BYTES
): Promise<NormalizedImageResult> {
  const precheck = validateImageDataUrl(rawDataUrl, maxRawBytes, maxDataUrlBytes);
  if (!precheck.ok) {
    return precheck;
  }
  return decodeAndNormalizeImage(precheck.base64, precheck.mimeType, maxRawBytes);
}

