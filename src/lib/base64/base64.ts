/**
 * Pure Base64 encoding, decoding and filename helpers.
 *
 * No Buffer, Node APIs or DOM APIs are used, so the module runs unchanged in
 * Node tests and in the browser. Encoding and decoding are iterative and
 * chunked, which keeps large files off the call stack.
 */

/** Largest local file the studio will read, in bytes: 25 MiB. */
export const MAX_BASE64_FILE_BYTES = 25 * 1024 * 1024;

export type Base64ErrorCode = 'invalid' | 'utf8' | 'size';

const ERROR_MESSAGES: Record<Base64ErrorCode, string> = {
  invalid: 'The input is not valid Base64.',
  utf8: 'The decoded bytes are not valid UTF-8 text.',
  size: 'The decoded data exceeds the allowed size.',
};

/** Typed failure so callers can map invalid Base64, invalid UTF-8 and size limits separately. */
export class Base64Error extends Error {
  readonly code: Base64ErrorCode;

  constructor(code: Base64ErrorCode, message?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = 'Base64Error';
    this.code = code;
  }
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const ENCODE_CHUNK_BYTES = 3 * 8192;
const ASCII_WHITESPACE = /[ \t\r\n\f]+/g;
const BASE64_DATA = /^[A-Za-z0-9+/_-]*$/;
const UNSAFE_FILENAME_CHARS = /[\\/<>:"|?*]/g;
const CONTROL_CHARS = /\p{Cc}/gu;
const SAFE_EXTENSION = /^[A-Za-z0-9]{1,12}$/;
const TEXT_SUFFIX = /\.(?:txt|b64|base64)$/i;

const DECODE_TABLE = new Int16Array(128).fill(-1);
for (let index = 0; index < ALPHABET.length; index += 1) {
  DECODE_TABLE[ALPHABET.charCodeAt(index)] = index;
}
// URL-safe alphabet: '-' maps to 62 ('+') and '_' maps to 63 ('/').
DECODE_TABLE['-'.charCodeAt(0)] = 62;
DECODE_TABLE['_'.charCodeAt(0)] = 63;

const textEncoder = new TextEncoder();

/** Encode raw bytes as standard Base64 with `=` padding. Empty input returns an empty string. */
export function bytesToBase64(bytes: Uint8Array): string {
  const length = bytes.byteLength;
  if (length === 0) return '';

  const chunks: string[] = [];
  for (let start = 0; start < length; start += ENCODE_CHUNK_BYTES) {
    const end = Math.min(start + ENCODE_CHUNK_BYTES, length);
    let chunk = '';
    let index = start;
    // Every chunk boundary is a multiple of three bytes, so only the final
    // chunk can have a 1- or 2-byte tail.
    for (; index + 3 <= end; index += 3) {
      const first = bytes[index]!;
      const second = bytes[index + 1]!;
      const third = bytes[index + 2]!;
      chunk +=
        ALPHABET.charAt(first >> 2) +
        ALPHABET.charAt(((first & 0x03) << 4) | (second >> 4)) +
        ALPHABET.charAt(((second & 0x0f) << 2) | (third >> 6)) +
        ALPHABET.charAt(third & 0x3f);
    }
    const remaining = end - index;
    if (remaining === 1) {
      const first = bytes[index]!;
      chunk +=
        ALPHABET.charAt(first >> 2) +
        ALPHABET.charAt((first & 0x03) << 4) +
        '==';
    } else if (remaining === 2) {
      const first = bytes[index]!;
      const second = bytes[index + 1]!;
      chunk +=
        ALPHABET.charAt(first >> 2) +
        ALPHABET.charAt(((first & 0x03) << 4) | (second >> 4)) +
        ALPHABET.charAt((second & 0x0f) << 2) +
        '=';
    }
    chunks.push(chunk);
  }
  return chunks.join('');
}

/** Encode a UTF-8 string (including emoji, CJK and combining marks) as standard Base64. */
export function encodeUtf8ToBase64(text: string): string {
  return bytesToBase64(textEncoder.encode(text));
}

/**
 * Decode standard or URL-safe Base64 into bytes.
 *
 * ASCII whitespace (`space`, tab, CR, LF, form feed) is ignored. Omitted padding
 * is restored when the data length is 2 or 3 modulo 4. Data length 1 modulo 4,
 * foreign characters and misplaced or incomplete padding throw
 * `Base64Error('invalid')`. When `maxBytes` is supplied, a decoded payload
 * larger than that limit throws `Base64Error('size')` before allocation.
 */
export function base64ToBytes(input: string, options?: { maxBytes?: number }): Uint8Array {
  const clean = input.replace(ASCII_WHITESPACE, '');
  if (clean.length === 0) return new Uint8Array(0);

  let padding = 0;
  let dataEnd = clean.length;
  const paddingStart = clean.indexOf('=');
  if (paddingStart !== -1) {
    padding = clean.length - paddingStart;
    dataEnd = paddingStart;
    if (padding > 2) throw new Base64Error('invalid');
    for (let index = paddingStart; index < clean.length; index += 1) {
      if (clean.charCodeAt(index) !== 61) throw new Base64Error('invalid');
    }
  }

  const data = clean.slice(0, dataEnd);
  if (!BASE64_DATA.test(data)) throw new Base64Error('invalid');

  const remainder = data.length % 4;
  if (padding > 0) {
    if (remainder === 0 || padding !== 4 - remainder) throw new Base64Error('invalid');
  } else if (remainder === 1) {
    throw new Base64Error('invalid');
  }

  const decodedLength =
    Math.floor(data.length / 4) * 3 + (remainder === 2 ? 1 : remainder === 3 ? 2 : 0);
  if (options?.maxBytes !== undefined && decodedLength > options.maxBytes) {
    throw new Base64Error('size');
  }

  const output = new Uint8Array(decodedLength);
  const dataLength = data.length;
  let outputIndex = 0;
  for (let index = 0; index < dataLength; index += 4) {
    const first = DECODE_TABLE[data.charCodeAt(index)]!;
    const second = DECODE_TABLE[data.charCodeAt(index + 1)]!;
    const hasThird = index + 2 < dataLength;
    const hasFourth = index + 3 < dataLength;
    const third = hasThird ? DECODE_TABLE[data.charCodeAt(index + 2)]! : 0;
    const fourth = hasFourth ? DECODE_TABLE[data.charCodeAt(index + 3)]! : 0;
    output[outputIndex] = (first << 2) | (second >> 4);
    outputIndex += 1;
    if (hasThird) {
      output[outputIndex] = ((second & 0x0f) << 4) | (third >> 2);
      outputIndex += 1;
    }
    if (hasFourth) {
      output[outputIndex] = ((third & 0x03) << 6) | fourth;
      outputIndex += 1;
    }
  }
  return output;
}

/**
 * Decode Base64 to UTF-8 text. Invalid Base64 throws `Base64Error('invalid')`;
 * valid Base64 whose bytes are not valid UTF-8 throws `Base64Error('utf8')`.
 */
export function decodeBase64ToUtf8(input: string): string {
  const bytes = base64ToBytes(input);
  try {
    // ignoreBOM keeps a leading U+FEFF so text round-trips byte-for-byte.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    throw new Base64Error('utf8');
  }
}

/**
 * Make a safe single-component download name:
 * remove control characters, path separators and filesystem-reserved symbols,
 * trim, keep at most one alphanumeric extension, and fall back to `decoded.bin`.
 * Removing separators and collapsing dot-separated segments makes traversal
 * patterns such as `../../secret` harmless plain names.
 */
export function sanitizeDecodedName(name: string): string {
  const cleaned = name.replace(CONTROL_CHARS, '').replace(UNSAFE_FILENAME_CHARS, '').trim();
  const parts = cleaned
    .split('.')
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  if (parts.length === 0) return 'decoded.bin';

  let baseParts = parts;
  let extension = '';
  if (parts.length > 1) {
    const candidate = parts[parts.length - 1]!;
    if (SAFE_EXTENSION.test(candidate)) {
      extension = candidate;
      baseParts = parts.slice(0, -1);
    }
  }

  const base = baseParts.join('-').replace(/^[-.]+|[-.]+$/g, '').trim();
  if (base.length === 0) return 'decoded.bin';
  return extension.length > 0 ? `${base}.${extension}` : base;
}

/**
 * Name for a downloaded Base64 text encoding: the sanitized original plus
 * `.base64.txt`. Internal dots are kept (for example `archive.tar.gz`) because
 * the fixed `.txt` suffix is the only extension a viewer will act on.
 */
export function encodedFilename(originalName: string): string {
  const cleaned = originalName.replace(CONTROL_CHARS, '').replace(UNSAFE_FILENAME_CHARS, '').trim();
  const segments = cleaned
    .split('.')
    .map((segment) => segment.trim())
    .filter((segment) => segment.length > 0);
  return `${segments.length > 0 ? segments.join('.') : 'decoded.bin'}.base64.txt`;
}

/**
 * Derive a decoded output name from the selected Base64 text file.
 * Path components and `.txt` / `.b64` / `.base64` suffixes are stripped (in any
 * combination), then the remainder is sanitized; nothing usable becomes `decoded.bin`.
 */
export function decodedFilename(originalName: string): string {
  let stem = originalName.replace(CONTROL_CHARS, '').trim();
  const lastSeparator = Math.max(stem.lastIndexOf('/'), stem.lastIndexOf('\\'));
  if (lastSeparator >= 0) stem = stem.slice(lastSeparator + 1).trim();
  while (TEXT_SUFFIX.test(stem)) {
    stem = stem.replace(TEXT_SUFFIX, '').trim();
  }
  return sanitizeDecodedName(stem);
}
