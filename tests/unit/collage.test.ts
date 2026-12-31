import { describe, expect, it } from 'vitest';
import {
  COLLAGE_CELL_DEFAULT,
  buildCollage,
  collageFilename,
  computeCollageLayout,
  coverSourceRect,
  normalizeCollageOptions,
  resolveCollageColumns,
} from '@/lib/collage/collage';

function fakeFile(name: string, type: string, size = 64): File {
  return { name, type, size } as File;
}

describe('collage columns', () => {
  it('resolves explicit and automatic column counts', () => {
    expect(resolveCollageColumns(1, 9)).toBe(1);
    expect(resolveCollageColumns(2, 9)).toBe(2);
    expect(resolveCollageColumns(3, 4)).toBe(3);
    expect(resolveCollageColumns('auto', 2)).toBe(2);
    expect(resolveCollageColumns('auto', 3)).toBe(2);
    expect(resolveCollageColumns('auto', 4)).toBe(2);
    expect(resolveCollageColumns('auto', 5)).toBe(3);
    expect(resolveCollageColumns('auto', 9)).toBe(3);
    expect(resolveCollageColumns('auto', 0)).toBe(1);
  });

  it('normalizes options with safe bounds and color fallback', () => {
    const result = normalizeCollageOptions({
      columns: 2,
      cellSize: 5000,
      gap: -10,
      background: '#abc',
      format: 'jpeg',
      quality: 5,
    });
    expect(result).toEqual({
      columns: 2,
      cellSize: 1024,
      gap: 0,
      background: '#AABBCC',
      format: 'jpeg',
      quality: 40,
    });
    expect(normalizeCollageOptions({ columns: 'many' as 'auto', background: 'nope', format: 'webp' as 'png' })).toEqual({
      columns: 'auto',
      cellSize: COLLAGE_CELL_DEFAULT,
      gap: 8,
      background: '#FFFFFF',
      format: 'png',
      quality: 90,
    });
  });
});

describe('collage layout', () => {
  it('lays out a 2-image auto grid in one row', () => {
    const layout = computeCollageLayout({ count: 2, columns: 'auto', cellSize: 200, gap: 10 });
    expect(layout.columns).toBe(2);
    expect(layout.rows).toBe(1);
    expect(layout.width).toBe(410);
    expect(layout.height).toBe(200);
    expect(layout.cells).toEqual([
      { index: 0, column: 0, row: 0, x: 0, y: 0, width: 200, height: 200 },
      { index: 1, column: 1, row: 0, x: 210, y: 0, width: 200, height: 200 },
    ]);
  });

  it('wraps extra images onto new rows', () => {
    const layout = computeCollageLayout({ count: 5, columns: 'auto', cellSize: 200, gap: 4 });
    expect(layout.columns).toBe(3);
    expect(layout.rows).toBe(2);
    expect(layout.width).toBe(608);
    expect(layout.height).toBe(404);
    expect(layout.cells[3]).toEqual({ index: 3, column: 0, row: 1, x: 0, y: 204, width: 200, height: 200 });
    expect(layout.cells[4]).toEqual({ index: 4, column: 1, row: 1, x: 204, y: 204, width: 200, height: 200 });
  });

  it('honours a single column and zero gap', () => {
    const layout = computeCollageLayout({ count: 3, columns: 1, cellSize: 128, gap: 0 });
    expect(layout.columns).toBe(1);
    expect(layout.rows).toBe(3);
    expect(layout.width).toBe(128);
    expect(layout.height).toBe(384);
    expect(layout.cells[2]).toEqual({ index: 2, column: 0, row: 2, x: 0, y: 256, width: 128, height: 128 });
  });

  it('clamps cell size and gap, and rejects out-of-range counts', () => {
    const layout = computeCollageLayout({ count: 9, columns: 3, cellSize: 1, gap: 999 });
    expect(layout.cells[0]!.width).toBe(128);
    expect(layout.width).toBe(3 * 128 + 2 * 80);
    expect(() => computeCollageLayout({ count: 1, columns: 'auto', cellSize: 512, gap: 8 })).toThrow(RangeError);
    expect(() => computeCollageLayout({ count: 10, columns: 'auto', cellSize: 512, gap: 8 })).toThrow(RangeError);
  });

  it('center-crops sources to a square (or target aspect)', () => {
    expect(coverSourceRect(800, 400)).toEqual({ x: 200, y: 0, width: 400, height: 400 });
    expect(coverSourceRect(400, 800)).toEqual({ x: 0, y: 200, width: 400, height: 400 });
    expect(coverSourceRect(500, 500)).toEqual({ x: 0, y: 0, width: 500, height: 500 });
    expect(coverSourceRect(600, 600, 200, 100)).toEqual({ x: 0, y: 150, width: 600, height: 300 });
  });

  it('names outputs by count and format', () => {
    expect(collageFilename(4, 'png')).toBe('collage-4.png');
    expect(collageFilename(9, 'jpeg')).toBe('collage-9.jpg');
  });
});

describe('collage pipeline validation', () => {
  it('rejects wrong image counts and bad types before decoding', async () => {
    await expect(buildCollage([fakeFile('a.png', 'image/png')])).rejects.toMatchObject({ code: 'count' });
    await expect(
      buildCollage(Array.from({ length: 10 }, (_, i) => fakeFile(`${i}.png`, 'image/png'))),
    ).rejects.toMatchObject({ code: 'count' });
    await expect(
      buildCollage([fakeFile('a.png', 'image/png'), fakeFile('b.gif', 'image/gif')]),
    ).rejects.toMatchObject({ code: 'type' });
    await expect(
      buildCollage([
        fakeFile('a.png', 'image/png'),
        fakeFile('b.png', 'image/png', 26 * 1024 * 1024),
      ]),
    ).rejects.toMatchObject({ code: 'size' });
  });
});
