import { describe, expect, it } from 'vitest';
import {
  FAVICON_FILE_NAMES,
  FAVICON_ICO_MIME,
  FAVICON_ICO_SIZES,
  FAVICON_PNG_MIME,
  FAVICON_SIZES,
  FAVICON_SNIPPET_FILENAME,
  FAVICON_ZIP_FILENAME,
  buildFaviconSnippet,
  buildIco,
  faviconFileNames,
  faviconFiles,
  planSquareDraw,
} from '@/lib/favicon/favicon';
import type { FaviconFit } from '@/lib/favicon/favicon';

function fakePng(size: number, seed = size): Uint8Array {
  return Uint8Array.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    size & 0xff,
    (size >> 8) & 0xff,
    seed & 0xff,
    (seed >> 8) & 0xff,
    0xde,
    0xad,
    0xbe,
    0xef,
  ]);
}

function u16(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint16(offset, true);
}

function u32(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset, true);
}

describe('FAVICON_SIZES', () => {
  it('lists the six documented PNG sizes in ascending order', () => {
    expect(FAVICON_SIZES).toEqual([16, 32, 48, 180, 192, 512]);
    expect(FAVICON_ICO_SIZES).toEqual([16, 32, 48]);
    expect(FAVICON_ZIP_FILENAME).toBe('epixtools-favicons.zip');
    expect(FAVICON_SNIPPET_FILENAME).toBe('snippet.txt');
    expect(FAVICON_PNG_MIME).toBe('image/png');
    expect(FAVICON_ICO_MIME).toBe('image/x-icon');
  });
});

describe('planSquareDraw', () => {
  it('draws a square source across the full destination for both fits', () => {
    for (const fit of ['contain', 'cover'] as const) {
      expect(planSquareDraw(512, 512, 512, fit)).toEqual({
        sx: 0,
        sy: 0,
        sw: 512,
        sh: 512,
        dx: 0,
        dy: 0,
        dw: 512,
        dh: 512,
      });
    }
    expect(planSquareDraw(512, 512, 16, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 512,
      sh: 512,
      dx: 0,
      dy: 0,
      dw: 16,
      dh: 16,
    });
  });

  it('fits a landscape image with transparent padding above and below', () => {
    expect(planSquareDraw(1600, 1100, 512, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 1600,
      sh: 1100,
      dx: 0,
      dy: 80,
      dw: 512,
      dh: 352,
    });
    expect(planSquareDraw(1600, 1100, 180, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 1600,
      sh: 1100,
      dx: 0,
      dy: 28,
      dw: 180,
      dh: 124,
    });
  });

  it('fits a portrait image with transparent padding on the sides', () => {
    expect(planSquareDraw(1100, 1600, 512, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 1100,
      sh: 1600,
      dx: 80,
      dy: 0,
      dw: 352,
      dh: 512,
    });
    expect(planSquareDraw(640, 480, 180, 'contain')).toEqual({
      sx: 0,
      sy: 0,
      sw: 640,
      sh: 480,
      dx: 0,
      dy: 23,
      dw: 180,
      dh: 135,
    });
  });

  it('center-crops a landscape image to a full square for cover', () => {
    expect(planSquareDraw(1600, 1100, 512, 'cover')).toEqual({
      sx: 250,
      sy: 0,
      sw: 1100,
      sh: 1100,
      dx: 0,
      dy: 0,
      dw: 512,
      dh: 512,
    });
    expect(planSquareDraw(1800, 1000, 48, 'cover')).toEqual({
      sx: 400,
      sy: 0,
      sw: 1000,
      sh: 1000,
      dx: 0,
      dy: 0,
      dw: 48,
      dh: 48,
    });
  });

  it('center-crops a portrait image to a full square for cover', () => {
    expect(planSquareDraw(1100, 1600, 192, 'cover')).toEqual({
      sx: 0,
      sy: 250,
      sw: 1100,
      sh: 1100,
      dx: 0,
      dy: 0,
      dw: 192,
      dh: 192,
    });
  });

  it('keeps fractional source offsets for an odd-sized center crop', () => {
    expect(planSquareDraw(101, 50, 32, 'cover')).toEqual({
      sx: 25.5,
      sy: 0,
      sw: 50,
      sh: 50,
      dx: 0,
      dy: 0,
      dw: 32,
      dh: 32,
    });
  });

  it('never produces a zero-sized destination for extreme aspect ratios', () => {
    const tall = planSquareDraw(1, 1000, 16, 'contain');
    expect(tall).toEqual({
      sx: 0,
      sy: 0,
      sw: 1,
      sh: 1000,
      dx: 8,
      dy: 0,
      dw: 1,
      dh: 16,
    });
    const wide = planSquareDraw(1000, 1, 16, 'contain');
    expect(wide).toEqual({
      sx: 0,
      sy: 0,
      sw: 1000,
      sh: 1,
      dx: 0,
      dy: 8,
      dw: 16,
      dh: 1,
    });
    for (const [w, h] of [
      [1, 1],
      [1, 9999],
      [9999, 1],
      [2, 3],
      [3, 2],
    ] as const) {
      for (const fit of ['contain', 'cover'] as const) {
        for (const size of FAVICON_SIZES) {
          const plan = planSquareDraw(w, h, size, fit);
          expect(plan.dw).toBeGreaterThanOrEqual(1);
          expect(plan.dh).toBeGreaterThanOrEqual(1);
          expect(plan.dw).toBeLessThanOrEqual(size);
          expect(plan.dh).toBeLessThanOrEqual(size);
          expect(plan.sw).toBeGreaterThan(0);
          expect(plan.sh).toBeGreaterThan(0);
          expect(plan.dx).toBeGreaterThanOrEqual(0);
          expect(plan.dy).toBeGreaterThanOrEqual(0);
          expect(plan.dx + plan.dw).toBeLessThanOrEqual(size);
          expect(plan.dy + plan.dh).toBeLessThanOrEqual(size);
        }
      }
    }
  });

  it('rejects non-positive or non-finite dimensions', () => {
    const bad = [0, -1, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const value of bad) {
      expect(() => planSquareDraw(value, 100, 32, 'contain')).toThrow(RangeError);
      expect(() => planSquareDraw(100, value, 32, 'contain')).toThrow(RangeError);
      expect(() => planSquareDraw(100, 100, value, 'contain')).toThrow(RangeError);
      expect(() => planSquareDraw(value, 100, 32, 'cover')).toThrow(RangeError);
    }
  });

  it('rejects an unknown fit at runtime', () => {
    expect(() => planSquareDraw(100, 100, 32, 'stretch' as FaviconFit)).toThrow(RangeError);
  });
});

describe('buildIco', () => {
  it('writes the ICONDIR header, directory entries, offsets, and PNG payloads', () => {
    const entries = [
      { size: 16, png: fakePng(16) },
      { size: 32, png: fakePng(32) },
      { size: 48, png: fakePng(48, 7) },
    ];
    const ico = buildIco(entries);
    const expectedPayloadBytes = entries.reduce((sum, entry) => sum + entry.png.length, 0);
    expect(ico).toBeInstanceOf(Uint8Array);
    expect(ico.length).toBe(6 + entries.length * 16 + expectedPayloadBytes);

    expect(u16(ico, 0)).toBe(0);
    expect(u16(ico, 2)).toBe(1);
    expect(u16(ico, 4)).toBe(entries.length);

    let expectedOffset = 6 + entries.length * 16;
    entries.forEach((entry, index) => {
      const at = 6 + index * 16;
      expect(ico[at]).toBe(entry.size);
      expect(ico[at + 1]).toBe(entry.size);
      expect(ico[at + 2]).toBe(0);
      expect(ico[at + 3]).toBe(0);
      expect(u16(ico, at + 4)).toBe(1);
      expect(u16(ico, at + 6)).toBe(32);
      expect(u32(ico, at + 8)).toBe(entry.png.length);
      expect(u32(ico, at + 12)).toBe(expectedOffset);
      expect(Array.from(ico.subarray(expectedOffset, expectedOffset + entry.png.length))).toEqual(
        Array.from(entry.png),
      );
      expect(Array.from(ico.subarray(expectedOffset, expectedOffset + 8))).toEqual([
        0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      ]);
      expectedOffset += entry.png.length;
    });
  });

  it('stores a 256 px entry as a zero width and height byte', () => {
    const png = fakePng(256);
    const ico = buildIco([{ size: 256, png }]);
    expect(ico[6]).toBe(0);
    expect(ico[7]).toBe(0);
    expect(u16(ico, 10)).toBe(1);
    expect(u16(ico, 12)).toBe(32);
    expect(u32(ico, 14)).toBe(png.length);
    expect(u32(ico, 18)).toBe(22);
    expect(ico.length).toBe(22 + png.length);
    expect(Array.from(ico.subarray(22))).toEqual(Array.from(png));
  });

  it('handles a single entry and preserves payload bytes exactly', () => {
    const png = Uint8Array.from([1, 2, 3, 0, 255, 128]);
    const ico = buildIco([{ size: 48, png }]);
    expect(ico.length).toBe(22 + png.length);
    expect(u16(ico, 4)).toBe(1);
    expect(u32(ico, 6 + 12)).toBe(22);
    expect(Array.from(ico.subarray(22))).toEqual([1, 2, 3, 0, 255, 128]);
  });

  it('rejects empty entry lists', () => {
    expect(() => buildIco([])).toThrow(RangeError);
  });

  it('rejects out-of-range or non-integer sizes', () => {
    const png = fakePng(16);
    for (const size of [0, -16, 257, 1000, 16.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => buildIco([{ size, png }])).toThrow(RangeError);
    }
  });

  it('rejects empty or invalid PNG payloads', () => {
    expect(() => buildIco([{ size: 16, png: new Uint8Array(0) }])).toThrow(RangeError);
    expect(() =>
      buildIco([{ size: 16, png: null as unknown as Uint8Array }]),
    ).toThrow(RangeError);
    expect(() =>
      buildIco([{ size: 16, png: 'not bytes' as unknown as Uint8Array }]),
    ).toThrow(RangeError);
  });

  it('does not mutate the input payloads', () => {
    const png = fakePng(32);
    const snapshot = Array.from(png);
    const ico = buildIco([{ size: 32, png }]);
    expect(Array.from(png)).toEqual(snapshot);
    ico[ico.length - 1] = 0;
    expect(Array.from(png)).toEqual(snapshot);
  });
});

describe('faviconFiles and FAVICON_FILE_NAMES', () => {
  it('maps every size to the documented filename and MIME type', () => {
    expect(FAVICON_FILE_NAMES).toEqual({
      16: 'favicon-16x16.png',
      32: 'favicon-32x32.png',
      48: 'favicon-48x48.png',
      180: 'apple-touch-icon.png',
      192: 'icon-192.png',
      512: 'icon-512.png',
      ico: 'favicon.ico',
    });
    expect(faviconFileNames).toBe(FAVICON_FILE_NAMES);
  });

  it('describes six PNGs followed by the multi-size ICO', () => {
    const files = faviconFiles();
    expect(files).toEqual([
      {
        filename: 'favicon-16x16.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [16],
      },
      {
        filename: 'favicon-32x32.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [32],
      },
      {
        filename: 'favicon-48x48.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [48],
      },
      {
        filename: 'apple-touch-icon.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [180],
      },
      {
        filename: 'icon-192.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [192],
      },
      {
        filename: 'icon-512.png',
        kind: 'png',
        mimeType: 'image/png',
        sizes: [512],
      },
      {
        filename: 'favicon.ico',
        kind: 'ico',
        mimeType: 'image/x-icon',
        sizes: [16, 32, 48],
      },
    ]);
  });

  it('returns fresh arrays so callers cannot corrupt later results', () => {
    const first = faviconFiles();
    first.pop();
    expect(faviconFiles()).toHaveLength(7);
    expect(faviconFiles()).not.toBe(faviconFiles());
  });
});

describe('buildFaviconSnippet', () => {
  it('links the ICO and every generated PNG with correct rel and sizes', () => {
    const snippet = buildFaviconSnippet();
    expect(snippet).toContain('<link rel="icon" href="/favicon.ico" sizes="any" />');
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
    );
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />',
    );
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="48x48" href="/favicon-48x48.png" />',
    );
    expect(snippet).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="192x192" href="/icon-192.png" />',
    );
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="512x512" href="/icon-512.png" />',
    );
    expect(snippet.match(/<link\b/g)).toHaveLength(7);
    for (const name of Object.values(FAVICON_FILE_NAMES)) {
      expect(snippet).toContain(`href="/${name}"`);
    }
  });

  it('is static, deterministic, and contains no scripts or inline handlers', () => {
    const snippet = buildFaviconSnippet();
    expect(snippet).toBe(buildFaviconSnippet());
    expect(snippet).not.toMatch(/<script\b/i);
    expect(snippet).not.toMatch(/<iframe\b/i);
    expect(snippet).not.toMatch(/<img\b/i);
    expect(snippet).not.toMatch(/\son[a-z]+\s*=/i);
    expect(snippet).not.toMatch(/javascript:/i);
    expect(snippet).not.toMatch(/\sstyle\s*=/i);
    expect(snippet).not.toContain('<head>');
    expect(snippet).not.toContain('</head>');
    expect(snippet.trim().startsWith('<link')).toBe(true);
  });
});
