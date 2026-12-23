import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createMd5, md5File, md5Hex } from '@/lib/md5/md5';

const EMPTY_MD5 = 'd41d8cd98f00b204e9800998ecf8427e';

function nodeMd5(input: string | Uint8Array): string {
  return createHash('md5').update(input).digest('hex');
}

/** Deterministic pseudo-random bytes so a failing case is always reproducible. */
function seededBytes(length: number, seed: number): Uint8Array {
  let state = seed >>> 0;
  const bytes = new Uint8Array(length);
  for (let index = 0; index < length; index += 1) {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    bytes[index] = ((mixed ^ (mixed >>> 14)) >>> 0) & 0xff;
  }
  return bytes;
}

/** Blob over an ArrayBuffer-backed copy, as BlobPart requires. */
function blobOf(bytes: Uint8Array): Blob {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy]);
}

const RFC_1321_VECTORS: ReadonlyArray<readonly [string, string]> = [
  ['', 'd41d8cd98f00b204e9800998ecf8427e'],
  ['a', '0cc175b9c0f1b6a831c399e269772661'],
  ['abc', '900150983cd24fb0d6963f7d28e17f72'],
  ['message digest', 'f96b697d7cb7938d525a2f31aaf161d0'],
  ['abcdefghijklmnopqrstuvwxyz', 'c3fcd3d76192e4007dfb496cca67e13b'],
  ['ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789', 'd174ab98d277d9f5a5611c2c9f419d9f'],
  [
    '12345678901234567890123456789012345678901234567890123456789012345678901234567890',
    '57edf4a22be3c955ac49da2e2107b67a',
  ],
];

describe('RFC 1321 test suite', () => {
  for (const [input, expected] of RFC_1321_VECTORS) {
    it(`md5Hex("${input}") matches the published digest`, () => {
      expect(md5Hex(input)).toBe(expected);
      expect(nodeMd5(input)).toBe(expected);
    });

    it(`incremental hashing of "${input}" matches across every single split point`, () => {
      const bytes = new TextEncoder().encode(input);
      for (let split = 0; split <= bytes.length; split += 1) {
        const hasher = createMd5();
        hasher.update(bytes.subarray(0, split));
        hasher.update(bytes.subarray(split));
        expect(hasher.digestHex()).toBe(expected);
      }
    });
  }

  it('hashes the empty string and empty byte arrays identically', () => {
    expect(md5Hex('')).toBe(EMPTY_MD5);
    expect(md5Hex(new Uint8Array(0))).toBe(EMPTY_MD5);
    expect(createMd5().digestHex()).toBe(EMPTY_MD5);
  });
});

describe('md5Hex', () => {
  it('encodes strings as UTF-8 before hashing', () => {
    const samples = [
      'h\u00e9llo w\u00f6rld',
      '\u4f60\u597d\uff0c\u4e16\u754c',
      '\ud83c\udf0d emoji \ud83d\udd10',
      'a'.repeat(55) + '\u00e9',
      'a'.repeat(54) + '\u00e9',
      'a'.repeat(56) + '\u00e9',
      'mixed \u0645\u0631\u062d\u0628\u0627 \u0939\u093f\u0928\u094d\u0926\u0940 \u0440\u0443\u0441\u0441\u043a\u0438\u0439',
      'line one\nline two\r\n\ttabbed',
      'lone surrogate \ud800 stays consistent',
    ];
    for (const sample of samples) {
      expect(md5Hex(sample)).toBe(nodeMd5(Buffer.from(sample, 'utf8')));
    }
  });

  it('hashes binary data containing NUL and high bytes', () => {
    const binary = new Uint8Array(512);
    for (let index = 0; index < binary.length; index += 1) binary[index] = index & 0xff;
    expect(md5Hex(binary)).toBe(nodeMd5(binary));
    expect(binary[0]).toBe(0);
  });

  it('matches Node crypto for many random byte lengths, including block boundaries', () => {
    const lengths = [
      0, 1, 2, 3, 5, 7, 8, 15, 16, 31, 32, 47, 48, 53, 54, 55, 56, 57, 58, 59, 60, 61, 62, 63,
      64, 65, 66, 67, 111, 112, 119, 120, 121, 127, 128, 129, 191, 192, 193, 255, 256, 257, 511,
      512, 513, 1000, 4096, 65537,
    ];
    for (const length of lengths) {
      for (const seedOffset of [1, 977]) {
        const bytes = seededBytes(length, length * 31 + seedOffset);
        const expected = nodeMd5(bytes);
        expect(md5Hex(bytes), `length ${length}`).toBe(expected);
        expect(md5Hex(Buffer.from(bytes)), `Buffer length ${length}`).toBe(expected);
      }
    }
  });

  it('returns lowercase 32-character hex for random lengths', () => {
    for (const length of [0, 1, 63, 64, 65, 500]) {
      const digest = md5Hex(seededBytes(length, length + 3));
      expect(digest).toMatch(/^[0-9a-f]{32}$/);
    }
  });
});

describe('createMd5 incremental updates', () => {
  it('supports byte-at-a-time updates with empty updates interspersed', () => {
    const bytes = seededBytes(300, 1234);
    const hasher = createMd5();
    for (const byte of bytes) {
      hasher.update(new Uint8Array(0));
      hasher.update(new Uint8Array([byte]));
    }
    hasher.update(new Uint8Array(0));
    expect(hasher.digestHex()).toBe(nodeMd5(bytes));
  });

  it('matches Node crypto for pseudo-random chunk splits across block boundaries', () => {
    const lengths = [55, 56, 63, 64, 65, 119, 120, 128, 129, 1000, 10_000];
    for (const length of lengths) {
      const bytes = seededBytes(length, length * 7 + 5);
      const expected = nodeMd5(bytes);
      const hasher = createMd5();
      let offset = 0;
      let step = 0;
      while (offset < bytes.length) {
        const size = Math.min(bytes.length - offset, ((step * 17 + length) % 73) + 1);
        hasher.update(bytes.subarray(offset, offset + size));
        offset += size;
        step += 1;
      }
      expect(hasher.digestHex(), `length ${length}`).toBe(expected);
    }
  });

  it('handles a single large update and a view into a larger buffer', () => {
    const backing = seededBytes(1024, 42);
    const view = backing.subarray(37, 37 + 600);
    const expected = nodeMd5(view);
    const single = createMd5();
    single.update(view);
    expect(single.digestHex()).toBe(expected);

    const split = createMd5();
    split.update(view.subarray(0, 19));
    split.update(view.subarray(19, 64));
    split.update(view.subarray(64, 63 + 64));
    split.update(view.subarray(63 + 64));
    expect(split.digestHex()).toBe(expected);
  });

  it('keeps digestHex idempotent and lets hashing continue afterwards', () => {
    const encoder = new TextEncoder();
    const hasher = createMd5();
    hasher.update(encoder.encode('hello '));
    const partial = hasher.digestHex();
    expect(partial).toBe(nodeMd5('hello '));
    expect(hasher.digestHex()).toBe(partial);
    expect(hasher.digestHex()).toBe(partial);
    hasher.update(encoder.encode('world'));
    expect(hasher.digestHex()).toBe(nodeMd5('hello world'));
    expect(partial).toBe(nodeMd5('hello '));
  });

  it('does not retain or mutate caller buffers after update returns', () => {
    const mutable = seededBytes(150, 99);
    const expected = nodeMd5(mutable);
    const hasher = createMd5();
    hasher.update(mutable.subarray(0, 50));
    hasher.update(mutable.subarray(50, 114));
    hasher.update(mutable.subarray(114, 150));
    mutable.fill(0);
    expect(hasher.digestHex()).toBe(expected);
  });

  it('hands out lowercase 32-character hex', () => {
    const hasher = createMd5();
    hasher.update(seededBytes(77, 8));
    expect(hasher.digestHex()).toMatch(/^[0-9a-f]{32}$/);
  });
});

describe('caller buffers are never mutated', () => {
  it('md5Hex leaves its input untouched', () => {
    const bytes = seededBytes(257, 2026);
    const snapshot = Uint8Array.from(bytes);
    md5Hex(bytes);
    expect(bytes).toEqual(snapshot);
  });

  it('md5Hex on a subarray leaves the whole backing buffer untouched', () => {
    const backing = seededBytes(400, 77);
    const snapshot = Uint8Array.from(backing);
    const view = backing.subarray(13, 13 + 130);
    expect(md5Hex(view)).toBe(nodeMd5(Uint8Array.from(view)));
    expect(backing).toEqual(snapshot);
  });

  it('md5Hex on a Buffer leaves it untouched', () => {
    const buffer = Buffer.from(seededBytes(129, 5));
    const snapshot = Buffer.from(buffer);
    md5Hex(buffer);
    expect(buffer.equals(snapshot)).toBe(true);
  });
});

describe('md5File', () => {
  it('hashes a Blob in chunks and reports progress up to the total', async () => {
    const total = 250_013;
    const chunkSize = 16_384;
    const data = seededBytes(total, 314);
    const events: Array<[number, number]> = [];
    const digest = await md5File(blobOf(data), {
      chunkSize,
      onProgress: (bytes, size) => events.push([bytes, size]),
    });

    expect(digest).toBe(nodeMd5(data));
    expect(events.length).toBe(Math.ceil(total / chunkSize));
    expect(events).toEqual(
      Array.from({ length: Math.ceil(total / chunkSize) }, (_, index) => [
        Math.min((index + 1) * chunkSize, total),
        total,
      ]),
    );
    expect(events.at(-1)).toEqual([total, total]);
  });

  it('streams with the default 2 MiB chunk size', async () => {
    const defaultChunk = 2 * 1024 * 1024;
    const total = defaultChunk + 137;
    const data = seededBytes(total, 2718);
    const events: Array<[number, number]> = [];
    const digest = await md5File(blobOf(data), {
      onProgress: (bytes, size) => events.push([bytes, size]),
    });
    expect(digest).toBe(nodeMd5(data));
    expect(events).toEqual([
      [defaultChunk, total],
      [total, total],
    ]);
  });

  it('hashes files smaller than one chunk with a single progress event', async () => {
    const data = seededBytes(37, 11);
    const events: Array<[number, number]> = [];
    const digest = await md5File(blobOf(data), {
      chunkSize: 1024,
      onProgress: (bytes, size) => events.push([bytes, size]),
    });
    expect(digest).toBe(nodeMd5(data));
    expect(events).toEqual([[37, 37]]);
  });

  it('hashes an empty Blob to the empty-string digest and reports completion', async () => {
    const events: Array<[number, number]> = [];
    const digest = await md5File(new Blob([]), {
      onProgress: (bytes, size) => events.push([bytes, size]),
    });
    expect(digest).toBe(EMPTY_MD5);
    expect(events).toEqual([[0, 0]]);
  });

  it('works without onProgress or options', async () => {
    const data = seededBytes(4096, 81);
    await expect(md5File(blobOf(data))).resolves.toBe(nodeMd5(data));
    await expect(md5File(blobOf(data), {})).resolves.toBe(nodeMd5(data));
    await expect(md5File(blobOf(data), { chunkSize: 1 })).resolves.toBe(nodeMd5(data));
  });

  it('matches Node crypto across various chunk sizes that straddle block boundaries', async () => {
    const data = seededBytes(1000, 91);
    const expected = nodeMd5(data);
    for (const chunkSize of [1, 7, 55, 56, 63, 64, 65, 119, 120, 128, 999, 1000, 1001, 4096]) {
      const events: Array<[number, number]> = [];
      const digest = await md5File(blobOf(data), {
        chunkSize,
        onProgress: (bytes, size) => events.push([bytes, size]),
      });
      expect(digest, `chunkSize ${chunkSize}`).toBe(expected);
      expect(events.at(-1)).toEqual([1000, 1000]);
    }
  });

  it('rejects before reading when the signal is already aborted', async () => {
    const controller = new AbortController();
    controller.abort();
    const calls: number[] = [];
    await expect(
      md5File(blobOf(seededBytes(512, 2)), {
        chunkSize: 64,
        signal: controller.signal,
        onProgress: (bytes) => calls.push(bytes),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toEqual([]);
  });

  it('rejects and stops reporting when aborted during progress', async () => {
    const controller = new AbortController();
    const calls: number[] = [];
    await expect(
      md5File(blobOf(seededBytes(512, 3)), {
        chunkSize: 64,
        signal: controller.signal,
        onProgress: (bytes) => {
          calls.push(bytes);
          if (calls.length === 2) controller.abort();
        },
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toEqual([64, 128]);
  });

  it('rejects an already-aborted empty file without reporting progress', async () => {
    const controller = new AbortController();
    controller.abort();
    const calls: number[] = [];
    await expect(
      md5File(new Blob([]), {
        signal: controller.signal,
        onProgress: (bytes) => calls.push(bytes),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(calls).toEqual([]);
  });

  it.each([0, -1, -64, 1.5, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects an invalid chunkSize of %s',
    async (chunkSize) => {
      await expect(md5File(new Blob(['abc']), { chunkSize })).rejects.toThrow(RangeError);
    },
  );
});
