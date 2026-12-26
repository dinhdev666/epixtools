export type UuidVersion = 4 | 7;
export type RandomBytes = (length: number) => Uint8Array;
export type UuidErrorCode = 'rng' | 'count' | 'version';

export const MIN_UUID_COUNT = 1;
export const MAX_UUID_COUNT = 250;
export const MAX_UUID_V7_TIMESTAMP = 2 ** 48 - 1;

export class UuidError extends Error {
  readonly code: UuidErrorCode;

  constructor(code: UuidErrorCode, message?: string) {
    super(message ?? `UUID generation failed: ${code}`);
    this.name = 'UuidError';
    this.code = code;
  }
}

export interface UuidListOptions {
  version: UuidVersion;
  count: number;
  uppercase?: boolean;
}

export interface UuidListDeps {
  now?: number;
  randomBytes?: RandomBytes;
}

/** Fill bytes with the browser's cryptographically secure random source. */
export function secureRandomBytes(length: number): Uint8Array {
  if (!Number.isInteger(length) || length <= 0) throw new RangeError('Random length must be positive.');
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new UuidError('rng');
  }
  const bytes = new Uint8Array(length);
  cryptoApi.getRandomValues(bytes);
  return bytes;
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/** RFC 9562 UUID version 4: 122 random bits with version and variant markers. */
export function generateUuidV4(randomBytes: RandomBytes = secureRandomBytes): string {
  const bytes = randomBytes(16);
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) {
    throw new UuidError('rng', 'Random source must return 16 bytes.');
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return formatUuid(bytes);
}

/** RFC 9562 UUID version 7: 48-bit Unix ms timestamp followed by random bits. */
export function generateUuidV7(
  now: number = Date.now(),
  randomBytes: RandomBytes = secureRandomBytes,
): string {
  if (!Number.isInteger(now) || now < 0 || now > MAX_UUID_V7_TIMESTAMP) {
    throw new RangeError('UUID v7 timestamp must be an integer between 0 and 2^48 - 1.');
  }
  const bytes = randomBytes(16);
  if (!(bytes instanceof Uint8Array) || bytes.length !== 16) {
    throw new UuidError('rng', 'Random source must return 16 bytes.');
  }
  for (let index = 0; index < 6; index += 1) {
    const shift = (5 - index) * 8;
    bytes[index] = Math.floor(now / 2 ** shift) & 0xff;
  }
  bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  return formatUuid(bytes);
}

export function generateUuidList(options: UuidListOptions, deps: UuidListDeps = {}): string[] {
  if (options.version !== 4 && options.version !== 7) throw new UuidError('version');
  if (!Number.isInteger(options.count) || options.count < MIN_UUID_COUNT || options.count > MAX_UUID_COUNT) {
    throw new UuidError('count');
  }
  const randomBytes = deps.randomBytes ?? secureRandomBytes;
  const now = deps.now ?? Date.now();
  const list: string[] = [];
  for (let index = 0; index < options.count; index += 1) {
    const uuid = options.version === 7 ? generateUuidV7(now, randomBytes) : generateUuidV4(randomBytes);
    list.push(options.uppercase ? uuid.toUpperCase() : uuid);
  }
  return list;
}

/** Extract the 48-bit millisecond timestamp from a valid UUID v7, or null otherwise. */
export function decodeUuidV7Timestamp(uuid: string): number | null {
  const match = /^([0-9a-f]{8})-([0-9a-f]{4})-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.exec(uuid);
  if (!match) return null;
  const timestamp = Number.parseInt(`${match[1]}${match[2]}`, 16);
  return Number.isSafeInteger(timestamp) ? timestamp : null;
}
