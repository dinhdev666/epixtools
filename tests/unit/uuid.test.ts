import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  UuidError,
  decodeUuidV7Timestamp,
  generateUuidList,
  generateUuidV4,
  generateUuidV7,
} from '@/lib/uuid/uuid';

const V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

function sequentialBytes(length: number): Uint8Array {
  return Uint8Array.from({ length }, (_, index) => index);
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('UUID v4', () => {
  it('sets version 4 and variant bits deterministically', () => {
    expect(generateUuidV4(sequentialBytes)).toBe('00010203-0405-4607-8809-0a0b0c0d0e0f');
    const allOnes = generateUuidV4((length) => new Uint8Array(length).fill(0xff));
    expect(allOnes).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    const allZeros = generateUuidV4((length) => new Uint8Array(length));
    expect(allZeros).toBe('00000000-0000-4000-8000-000000000000');
  });

  it('uses Web Crypto by default and never falls back to Math.random', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random must not be called');
    });
    for (let index = 0; index < 50; index += 1) expect(generateUuidV4()).toMatch(V4_RE);
    expect(spy).not.toHaveBeenCalled();
  });

  it('reports missing secure randomness', () => {
    vi.stubGlobal('crypto', undefined);
    expect(() => generateUuidV4()).toThrow(UuidError);
    try {
      generateUuidV4();
    } catch (error) {
      expect((error as UuidError).code).toBe('rng');
    }
  });
});

describe('UUID v7', () => {
  it('encodes a 48-bit millisecond timestamp and sets version/variant bits', () => {
    const now = 1_700_000_000_000;
    const uuid = generateUuidV7(now, sequentialBytes);
    expect(uuid).toMatch(V7_RE);
    expect(decodeUuidV7Timestamp(uuid)).toBe(now);
    expect(uuid).toBe('018bcfe5-6800-7607-8809-0a0b0c0d0e0f');
  });

  it('encodes the maximum 48-bit timestamp and rejects invalid timestamps', () => {
    const max = 2 ** 48 - 1;
    const uuid = generateUuidV7(max, (length) => new Uint8Array(length));
    expect(uuid).toMatch(V7_RE);
    expect(decodeUuidV7Timestamp(uuid)).toBe(max);
    for (const bad of [-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 48]) {
      expect(() => generateUuidV7(bad, sequentialBytes)).toThrow(RangeError);
    }
  });

  it('returns null when decoding non-v7 or malformed values', () => {
    expect(decodeUuidV7Timestamp('00010203-0405-4607-8809-0a0b0c0d0e0f')).toBeNull();
    expect(decodeUuidV7Timestamp('not-a-uuid')).toBeNull();
    expect(decodeUuidV7Timestamp('018bcfe5-6800-7607-7809-0a0b0c0d0e0f')).toBeNull();
  });
});

describe('UUID lists', () => {
  it('generates bounded batches in lowercase or uppercase', () => {
    const v4 = generateUuidList({ version: 4, count: 12 }, { randomBytes: sequentialBytes });
    expect(v4).toHaveLength(12);
    for (const uuid of v4) expect(uuid).toMatch(V4_RE);

    const upper = generateUuidList(
      { version: 7, count: 3, uppercase: true },
      { now: 1_700_000_000_000, randomBytes: sequentialBytes },
    );
    expect(upper).toHaveLength(3);
    for (const uuid of upper) {
      expect(uuid).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-7[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
      expect(decodeUuidV7Timestamp(uuid.toLowerCase())).toBe(1_700_000_000_000);
    }
    const maxBatch = generateUuidList({ version: 4, count: 250 });
    expect(new Set(maxBatch).size).toBe(250);
  });

  it('validates count and version', () => {
    for (const count of [0, 251, 1.5, Number.NaN]) {
      expect(() => generateUuidList({ version: 4, count })).toThrow(UuidError);
    }
    expect(() => generateUuidList({ version: 5 as never, count: 1 })).toThrow(UuidError);
    try {
      generateUuidList({ version: 4, count: 0 });
    } catch (error) {
      expect((error as UuidError).code).toBe('count');
    }
  });
});
