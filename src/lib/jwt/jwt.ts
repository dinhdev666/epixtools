/**
 * Pure JWT decoding and optional local HMAC verification helpers.
 *
 * Tokens are decoded locally with bounded Base64URL segments, strict UTF-8 and
 * JSON object checks. HMAC verification runs locally through Web Crypto
 * `subtle.verify`; secrets stay in memory and are never stored or logged.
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

/** HMAC algorithms accepted for local signature verification. */
export const JWT_HMAC_ALGORITHMS = ['HS256', 'HS384', 'HS512'] as const;
export type JwtHmacAlgorithm = (typeof JWT_HMAC_ALGORITHMS)[number];

export type JwtVerifyErrorCode =
  | 'invalid-algorithm'
  | 'algorithm-mismatch'
  | 'invalid-secret'
  | 'crypto';

const JWT_VERIFY_ERROR_MESSAGES: Record<JwtVerifyErrorCode, string> = {
  'invalid-algorithm': 'The token algorithm must be HS256, HS384, or HS512.',
  'algorithm-mismatch': 'The token algorithm does not match the expected algorithm.',
  'invalid-secret': 'Enter a non-empty secret to verify the signature.',
  crypto: 'Web Crypto HMAC verification is unavailable.',
};

/** Typed verification failure that never contains the supplied secret. */
export class JwtVerifyError extends Error {
  readonly code: JwtVerifyErrorCode;

  constructor(code: JwtVerifyErrorCode, message?: string) {
    super(message ?? JWT_VERIFY_ERROR_MESSAGES[code]);
    this.name = 'JwtVerifyError';
    this.code = code;
  }
}

export interface JwtVerifyOptions {
  /** Expected HMAC algorithm; a header carrying any other value is rejected. */
  algorithm?: JwtHmacAlgorithm;
}

export interface JwtVerifyResult {
  status: 'verified' | 'invalid';
  algorithm: JwtHmacAlgorithm;
}

const HMAC_HASHES: Record<JwtHmacAlgorithm, string> = {
  HS256: 'SHA-256',
  HS384: 'SHA-384',
  HS512: 'SHA-512',
};

const HMAC_SIGNATURE_BYTES: Record<JwtHmacAlgorithm, number> = {
  HS256: 32,
  HS384: 48,
  HS512: 64,
};

export const JWT_TIME_CLAIMS = ['exp', 'iat', 'nbf'] as const;
export type JwtTimeClaim = (typeof JWT_TIME_CLAIMS)[number];

const BASE64URL_SEGMENT = /^[A-Za-z0-9_-]+$/;
const BASE64URL_SIGNATURE = /^[A-Za-z0-9_-]*$/;
const BEARER_PREFIX = /^Bearer[ \t]+/i;
const UTF8_DECODER = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const UTF8_ENCODER = new TextEncoder();

function isHmacAlgorithm(value: unknown): value is JwtHmacAlgorithm {
  return (
    typeof value === 'string' && (JWT_HMAC_ALGORITHMS as readonly string[]).includes(value)
  );
}

function stripBearer(token: string): string {
  let compact = token.trim();
  if (BEARER_PREFIX.test(compact)) {
    compact = compact.replace(BEARER_PREFIX, '').trim();
  }
  if (compact.length === 0) throw new JwtError('empty');
  if (compact.length > JWT_MAX_LENGTH) throw new JwtError('too-large');
  return compact;
}

function encodeSecret(secret: string | Uint8Array): Uint8Array<ArrayBuffer> {
  if (typeof secret === 'string') {
    if (secret.length === 0) throw new JwtVerifyError('invalid-secret');
    return UTF8_ENCODER.encode(secret);
  }
  if (secret instanceof Uint8Array) {
    if (secret.byteLength === 0) throw new JwtVerifyError('invalid-secret');
    return new Uint8Array(secret);
  }
  throw new JwtVerifyError('invalid-secret');
}

function decodeSignature(segment: string): Uint8Array<ArrayBuffer> | null {
  if (segment.length === 0) return null;
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  try {
    const bytes = base64ToBytes(padded);
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    return copy;
  } catch {
    return null;
  }
}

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
  const compact = stripBearer(token);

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
 * Verify an HS256/HS384/HS512 compact JWT with a caller-supplied secret.
 *
 * The header algorithm must be in the HMAC allowlist (or match `options.algorithm`
 * when supplied); `none`, asymmetric algorithms and mismatches throw a typed
 * `JwtVerifyError`. A syntactically valid token with a wrong or malformed
 * signature resolves to `{ status: 'invalid' }`. The secret is used only as an
 * in-memory non-extractable Web Crypto key and never appears in errors.
 */
export async function verifyJwtSignature(
  token: string,
  secret: string | Uint8Array,
  options: JwtVerifyOptions = {},
): Promise<JwtVerifyResult> {
  const decoded = decodeJwt(token);
  const headerAlgorithm = decoded.header.alg;
  if (!isHmacAlgorithm(headerAlgorithm)) throw new JwtVerifyError('invalid-algorithm');
  if (options.algorithm !== undefined) {
    if (!isHmacAlgorithm(options.algorithm)) throw new JwtVerifyError('invalid-algorithm');
    if (options.algorithm !== headerAlgorithm) throw new JwtVerifyError('algorithm-mismatch');
  }

  const secretBytes = encodeSecret(secret);
  const compact = stripBearer(token);
  const segments = compact.split('.');
  const signingInput = UTF8_ENCODER.encode(`${segments[0]}.${segments[1]}`);
  const signature = decodeSignature(decoded.signature);
  if (!signature || signature.byteLength !== HMAC_SIGNATURE_BYTES[headerAlgorithm]) {
    return { status: 'invalid', algorithm: headerAlgorithm };
  }

  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (
    !subtle ||
    typeof subtle.importKey !== 'function' ||
    typeof subtle.verify !== 'function'
  ) {
    throw new JwtVerifyError('crypto');
  }

  try {
    const key = await subtle.importKey(
      'raw',
      secretBytes,
      { name: 'HMAC', hash: HMAC_HASHES[headerAlgorithm] },
      false,
      ['verify'],
    );
    const verified = await subtle.verify('HMAC', key, signature, signingInput);
    return { status: verified ? 'verified' : 'invalid', algorithm: headerAlgorithm };
  } catch {
    throw new JwtVerifyError('crypto');
  }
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

export type JwtTimeClaimState = 'expired' | 'valid' | 'notYetValid' | 'active';

/** Classify exp/nbf numeric-date claims against the current millisecond clock. */
export function timeClaimStatus(
  claim: JwtTimeClaim,
  seconds: number,
  now: number,
): JwtTimeClaimState | null {
  if (claim === 'exp') {
    return seconds * 1000 <= now ? 'expired' : 'valid';
  }
  if (claim === 'nbf') {
    return seconds * 1000 > now ? 'notYetValid' : 'active';
  }
  return null;
}
