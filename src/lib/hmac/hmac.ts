import { bytesToBase64 } from '@/lib/base64/base64';

export type HmacAlgorithm = 'SHA-256' | 'SHA-384' | 'SHA-512';

export const HMAC_ALGORITHMS: readonly HmacAlgorithm[] = ['SHA-256', 'SHA-384', 'SHA-512'];

/** Largest local file the studio will read, in bytes: 25 MiB. */
export const MAX_HMAC_FILE_BYTES = 25 * 1024 * 1024;

export type HmacErrorCode = 'algorithm' | 'secret' | 'encode' | 'crypto' | 'size' | 'read';

const HMAC_ERROR_MESSAGES: Record<HmacErrorCode, string> = {
  algorithm: 'Unsupported HMAC algorithm.',
  secret: 'Enter a secret key.',
  encode: 'The text could not be encoded as UTF-8.',
  crypto: 'Web Crypto HMAC is unavailable in this browser.',
  size: 'The file exceeds the 25 MiB limit.',
  read: 'The file could not be read.',
};

/** Typed failure so callers can map key, size, read and crypto problems separately. */
export class HmacError extends Error {
  readonly code: HmacErrorCode;

  constructor(code: HmacErrorCode, message?: string) {
    super(message ?? HMAC_ERROR_MESSAGES[code]);
    this.name = 'HmacError';
    this.code = code;
  }
}

/** Minimal file shape the engine reads; a browser File satisfies it. */
export interface HmacFileLike {
  readonly size: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface HmacResult {
  algorithm: HmacAlgorithm;
  /** Lowercase hexadecimal signature. */
  hex: string;
  /** Standard Base64 signature. */
  base64: string;
}

function assertAlgorithm(algorithm: HmacAlgorithm): void {
  if (!HMAC_ALGORITHMS.includes(algorithm)) throw new HmacError('algorithm');
}

function subtleCrypto(): SubtleCrypto {
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle || typeof subtle.importKey !== 'function' || typeof subtle.sign !== 'function') {
    throw new HmacError('crypto');
  }
  return subtle;
}

function toHex(bytes: Uint8Array): string {
  let output = '';
  for (const byte of bytes) output += byte.toString(16).padStart(2, '0');
  return output;
}

function toResult(algorithm: HmacAlgorithm, signature: Uint8Array): HmacResult {
  return { algorithm, hex: toHex(signature), base64: bytesToBase64(signature) };
}

/** Compute the raw HMAC signature bytes with Web Crypto; never falls back to other sources. */
export async function hmacBytes(
  key: Uint8Array,
  message: Uint8Array,
  algorithm: HmacAlgorithm,
): Promise<Uint8Array> {
  assertAlgorithm(algorithm);
  const subtle = subtleCrypto();
  // Copy into plain buffers so the crypto call never sees a detached or shared view.
  const keyData = new Uint8Array(key);
  const messageData = new Uint8Array(message);
  try {
    const cryptoKey = await subtle.importKey(
      'raw',
      keyData,
      { name: 'HMAC', hash: algorithm },
      false,
      ['sign'],
    );
    const signature = await subtle.sign('HMAC', cryptoKey, messageData);
    return new Uint8Array(signature);
  } catch {
    throw new HmacError('crypto');
  }
}

function encodeText(text: string): Uint8Array {
  try {
    return new TextEncoder().encode(text);
  } catch {
    throw new HmacError('encode');
  }
}

function assertSecret(secret: string): Uint8Array {
  if (secret.length === 0) throw new HmacError('secret');
  return encodeText(secret);
}

/** HMAC over UTF-8 text with a UTF-8 secret key. */
export async function hmacText(
  secret: string,
  message: string,
  algorithm: HmacAlgorithm,
): Promise<HmacResult> {
  assertAlgorithm(algorithm);
  const key = assertSecret(secret);
  const data = encodeText(message);
  return toResult(algorithm, await hmacBytes(key, data, algorithm));
}

/** HMAC over a local file's raw bytes with a UTF-8 secret key. */
export async function hmacFile(
  secret: string,
  file: HmacFileLike,
  algorithm: HmacAlgorithm,
): Promise<HmacResult> {
  assertAlgorithm(algorithm);
  const key = assertSecret(secret);
  if (file.size > MAX_HMAC_FILE_BYTES) throw new HmacError('size');
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new HmacError('read');
  }
  return toResult(algorithm, await hmacBytes(key, new Uint8Array(buffer), algorithm));
}
