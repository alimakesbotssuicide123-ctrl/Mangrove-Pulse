import net from 'node:net';

export type TrustProxyValue = boolean | number | string[];

const ALLOWED_PROXY_KEYWORDS = new Set([
  'loopback',
  'linklocal',
  'uniquelocal',
]);

export class TrustProxyConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TrustProxyConfigError';
  }
}

function isValidIpOrCidr(entry: string): boolean {
  if (ALLOWED_PROXY_KEYWORDS.has(entry.toLowerCase())) {
    return true;
  }

  if (entry.includes('/')) {
    const parts = entry.split('/');
    if (parts.length !== 2) {
      return false;
    }
    const [ipPart, prefixPart] = parts;
    const family = net.isIP(ipPart);
    if (family === 0) {
      return false;
    }
    if (!/^\d+$/.test(prefixPart)) {
      return false;
    }
    const prefix = Number(prefixPart);
    const maxPrefix = family === 4 ? 32 : 128;
    return Number.isInteger(prefix) && prefix >= 0 && prefix <= maxPrefix;
  }

  return net.isIP(entry) !== 0;
}

/**
 * Parses and strictly validates the `TRUST_PROXY` environment variable for Express.
 *
 * Defaults to `false` (do NOT trust `X-Forwarded-For` headers from unknown callers).
 * Accepted values:
 * - Unset / empty / "false" / "0" -> `false`
 * - "true" -> `true` (only use when every ingress path is controlled by a trusted proxy)
 * - Positive integer hop count (e.g. "1", "2") -> number
 * - Comma-separated list of IPv4/IPv6 addresses, CIDR subnets, or Express keywords
 *   (`loopback`, `linklocal`, `uniquelocal`) -> string[]
 */
export function parseTrustProxySetting(
  raw: string | undefined
): TrustProxyValue {
  if (raw === undefined) {
    return false;
  }

  const trimmed = raw.trim();
  if (trimmed === '') {
    return false;
  }

  const lower = trimmed.toLowerCase();
  if (lower === 'false') {
    return false;
  }
  if (lower === 'true') {
    return true;
  }

  if (/^\d+$/.test(trimmed)) {
    const hops = Number(trimmed);
    if (!Number.isSafeInteger(hops) || hops < 0) {
      throw new TrustProxyConfigError(
        `Invalid TRUST_PROXY value "${trimmed}": hop count must be a non-negative integer.`
      );
    }
    return hops === 0 ? false : hops;
  }

  const tokens = trimmed.split(',').map((part) => part.trim());
  if (tokens.some((token) => token === '')) {
    throw new TrustProxyConfigError(
      `Invalid TRUST_PROXY value "${trimmed}": list entries cannot be empty.`
    );
  }

  const normalized: string[] = [];
  for (const token of tokens) {
    if (!isValidIpOrCidr(token)) {
      throw new TrustProxyConfigError(
        `Invalid TRUST_PROXY entry "${token}". Use "false", "true", a non-negative integer hop count, or comma-separated IP addresses, CIDR subnets, or Express keywords (loopback, linklocal, uniquelocal).`
      );
    }
    normalized.push(
      ALLOWED_PROXY_KEYWORDS.has(token.toLowerCase())
        ? token.toLowerCase()
        : token
    );
  }

  return normalized;
}
