export const SHA_ALGORITHMS = ['SHA-1', 'SHA-256', 'SHA-384', 'SHA-512'] as const;
export type ShaAlgorithm = (typeof SHA_ALGORITHMS)[number];
export type ShaErrorCode = 'size' | 'read' | 'invalid' | 'crypto' | 'encode';

export const MAX_SHA_FILE_BYTES = 25 * 1024 * 1024;

export class ShaError extends Error {
  readonly code: ShaErrorCode;

  constructor(code: ShaErrorCode, message?: string) {
    super(message ?? `SHA hashing failed: ${code}`);
    this.name = 'ShaError';
    this.code = code;
  }
}

function subtleCrypto(): SubtleCrypto {
  const subtle = typeof globalThis !== 'undefined' ? globalThis.crypto?.subtle : undefined;
  if (!subtle || typeof subtle.digest !== 'function') throw new ShaError('crypto');
  return subtle;
}

function assertAlgorithm(algorithm: ShaAlgorithm): void {
  if (!(SHA_ALGORITHMS as readonly string[]).includes(algorithm)) {
    throw new ShaError('invalid');
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function hashBytes(bytes: Uint8Array, algorithm: ShaAlgorithm): Promise<string> {
  assertAlgorithm(algorithm);
  const subtle = subtleCrypto();
  // Copy into a plain ArrayBuffer so the digest call never sees a detached or shared view.
  const data = new Uint8Array(bytes.byteLength);
  data.set(bytes);
  try {
    const digest = await subtle.digest(algorithm, data);
    return toHex(digest);
  } catch {
    throw new ShaError('crypto');
  }
}

export async function hashText(text: string, algorithm: ShaAlgorithm): Promise<string> {
  assertAlgorithm(algorithm);
  let bytes: Uint8Array;
  try {
    bytes = new TextEncoder().encode(text);
  } catch {
    throw new ShaError('encode');
  }
  return hashBytes(bytes, algorithm);
}

export async function hashFile(file: File, algorithm: ShaAlgorithm): Promise<string> {
  assertAlgorithm(algorithm);
  if (file.size > MAX_SHA_FILE_BYTES) throw new ShaError('size');
  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new ShaError('read');
  }
  return hashBytes(new Uint8Array(buffer), algorithm);
}

/** Compare a computed hex digest with an expected value, ignoring case and outer whitespace. */
export function shaDigestMatches(digest: string, expected: string): boolean {
  const normalizedExpected = expected.trim().toLowerCase();
  return normalizedExpected.length > 0 && digest.trim().toLowerCase() === normalizedExpected;
}
