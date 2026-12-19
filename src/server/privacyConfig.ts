import { PRIVACY_NOTICE_VERSION } from '../lib/privacyVersion.ts';

export { PRIVACY_NOTICE_VERSION };

const SIMPLE_EMAIL_RE = /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]{2,}$/;

/**
 * Parses and validates the optional `PRIVACY_CONTACT_EMAIL` environment variable.
 * Returns `null` when unset or invalid so the UI never displays a fabricated or broken address.
 */
export function parsePrivacyContactEmail(raw: string | undefined): string | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120) {
    return null;
  }
  if (!SIMPLE_EMAIL_RE.test(trimmed)) {
    return null;
  }
  return trimmed;
}
