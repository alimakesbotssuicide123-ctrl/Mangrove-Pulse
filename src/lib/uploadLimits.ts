// Shared upload and request-body limits used by both frontend compression and server validation.
// Keeping these derived from a single source ensures an image that passes /api/analyze-report
// can never fail /api/reports due to base64 expansion or JSON metadata overhead.

export const MAX_RAW_IMAGE_BYTES = Math.floor(1.5 * 1024 * 1024); // 1,572,864 bytes (1.5 MiB)
export const MAX_IMAGE_MB_LABEL = '1.5 MB';

// Base64 expands raw binary size by 4/3 (rounded up to 4-char blocks).
export const MAX_BASE64_IMAGE_CHARS = Math.ceil(MAX_RAW_IMAGE_BYTES / 3) * 4; // 2,097,152 chars

// Data URL prefix overhead, e.g. "data:image/jpeg;base64," (23 chars) with generous headroom.
export const MAX_DATA_URL_PREFIX_CHARS = 64;
export const MAX_IMAGE_DATA_URL_BYTES = MAX_BASE64_IMAGE_CHARS + MAX_DATA_URL_PREFIX_CHARS; // 2,097,216 bytes

// Overhead reserved for JSON fields (issueType, note <= 600 chars UTF-8, location, language, signed token, escaping).
export const MAX_JSON_OVERHEAD_BYTES = 64 * 1024; // 65,536 bytes

export const MAX_ANALYZE_REQUEST_BODY_BYTES = MAX_BASE64_IMAGE_CHARS + MAX_JSON_OVERHEAD_BYTES; // 2,162,688 bytes
export const MAX_REPORT_REQUEST_BODY_BYTES = MAX_IMAGE_DATA_URL_BYTES + MAX_JSON_OVERHEAD_BYTES; // 2,162,752 bytes

// Express JSON parser limit is set to the largest permitted JSON request body so valid uploads
// are never prematurely rejected before field-level validation runs.
export const EXPRESS_JSON_LIMIT_BYTES = MAX_REPORT_REQUEST_BODY_BYTES;

export const MAX_NOTE_LENGTH = 600;
export const MAX_LOCATION_LABEL_LENGTH = 200;

// Server-side decode guardrails (decompression bomb defense).
export const MAX_IMAGE_WIDTH = 8192;
export const MAX_IMAGE_HEIGHT = 8192;
export const MAX_IMAGE_PIXELS = 25_000_000;
