/**
 * Pure JWT decoding helpers.
 *
 * Tokens are decoded locally and never verified: no signature check, no key
 * handling and no network access. Base64URL segments are bounded, strictly
 * decoded as UTF-8 and parsed as JSON objects before being returned.
 */

import { base64ToBytes } from '@/lib/base64/base64';

/** Largest token accepted for decoding, in characters. */
export const JWT_MAX_LENGTH = 50_000;

export type JwtErrorCode =
  | 'empty'
  | 'too-large'
  | 'format'
  | 'base64'
  | 'utf8'
  | 'json'
  | 'header'
  | 'payload';

const JWT_ERROR_MESSAGES: Record<JwtErrorCode, string> = {
  empty: 'Enter a JWT to decode.',
  'too-large': 'The token exceeds the maximum supported length.',
  format: 'The token must have three Base64URL segments separated by dots.',
  base64: 'A token segment is not valid Base64URL.',
  utf8: 'A decoded token segment is not valid UTF-8 text.',
  json: 'A decoded token segment is not valid JSON.',
  header: 'The JWT header must be a JSON object.',
  payload: 'The JWT payload must be a JSON object.',
};

/** Typed failure so callers can map each decoding problem separately. */
export class JwtError extends Error {
  readonly code: JwtErrorCode;

  constructor(code: JwtErrorCode, message?: string) {
    super(message ?? JWT_ERROR_MESSAGES[code]);
    this.name = 'JwtError';
    this.code = code;
  }
}

export interface DecodedJwt {
  header: Record<string, unknown>;
  payload: Record<string, unknown>;
  signature: string;
  headerJson: string;
  payloadJson: string;
}

export const JWT_TIME_CLAIMS = ['exp', 'iat', 'nbf'] as const;
export type JwtTimeClaim = (typeof JWT_TIME_CLAIMS)[number];

const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
const BASE64URL_SIGNATURE = /^[A-Za-z0-9_-]*$/;
const BEARER_PREFIX = /^Bearer[ \t]+/i;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function decodeSegment(
  segment: string,
  objectError: 'header' | 'payload',
): Record<string, unknown> {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);

  let bytes: Uint8Array;
  try {
    bytes = base64ToBytes(padded);
  } catch {
    throw new JwtError('base64');
  }

  let text: string;
  try {
    text = UTF8_DECODER.decode(bytes);
  } catch {
    throw new JwtError('utf8');
  }

  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new JwtError('json');
  }

  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new JwtError(objectError);
  }
  return value as Record<string, unknown>;
}

/**
 * Decode a compact JWT without verifying it.
 *
 * Leading and trailing whitespace and an optional case-insensitive `Bearer `
 * prefix are ignored. The signature is returned exactly as written and is not
 * decoded or validated beyond its character set.
 */
export function decodeJwt(token: string): DecodedJwt {
  let compact = token.trim();
  if (BEARER_PREFIX.test(compact)) {
    compact = compact.replace(BEARER_PREFIX, '').trim();
  }
  if (compact.length === 0) throw new JwtError('empty');
  if (compact.length > JWT_MAX_LENGTH) throw new JwtError('too-large');

  const segments = compact.split('.');
  if (segments.length !== 3) throw new JwtError('format');

  const headerSegment = segments[0]!;
  const payloadSegment = segments[1]!;
  const signature = segments[2]!;
  if (
    !BASE64URL_SEGMENT.test(headerSegment) ||
    !BASE64URL_SEGMENT.test(payloadSegment) ||
    !BASE64URL_SIGNATURE.test(signature)
  ) {
    throw new JwtError('format');
  }

  const header = decodeSegment(headerSegment, 'header');
  const payload = decodeSegment(payloadSegment, 'payload');

  return {
    header,
    payload,
    signature,
    headerJson: JSON.stringify(header, null, 2) ?? '',
    payloadJson: JSON.stringify(payload, null, 2) ?? '',
  };
}

/**
 * Read a numeric-date claim as finite seconds since the Unix epoch.
 *
 * Numeric strings and non-finite numbers are rejected so callers never build
 * invalid dates from loosely typed claims.
 */
export function readNumericDate(
  payload: Record<string, unknown>,
  claim: JwtTimeClaim,
): number | null {
  const value = payload[claim];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}
