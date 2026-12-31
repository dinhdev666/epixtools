import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CropAspect, CropHandle, CropRect } from '@/lib/crop/crop';
import type * as IoModule from '@/lib/image/io';

vi.mock('@/lib/image/io', async (importOriginal) => {
  const actual = await importOriginal<typeof IoModule>();
  return {
    ...actual,
    decodeImageFile: vi.fn(),
    drawRaster: vi.fn(),
    encodeCanvasToBlob: vi.fn(),
  };
});

import {
  applyCropAspect,
  clampCropRect,
  cropFilename,
  cropImageFile,
  fitAspectRect,
  moveCropRect,
  ratioForAspect,
  resizeCropRect,
} from '@/lib/crop/crop';
import {
  ImageError,
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
} from '@/lib/image/io';

const mockedDecode = vi.mocked(decodeImageFile);
const mockedDraw = vi.mocked(drawRaster);
const mockedEncode = vi.mocked(encodeCanvasToBlob);

function expectValidRect(rect: CropRect, imageWidth: number, imageHeight: number, minSize = 1) {
  expect(Number.isInteger(rect.x)).toBe(true);
  expect(Number.isInteger(rect.y)).toBe(true);
  expect(Number.isInteger(rect.width)).toBe(true);
  expect(Number.isInteger(rect.height)).toBe(true);
  expect(rect.x).toBeGreaterThanOrEqual(0);
  expect(rect.y).toBeGreaterThanOrEqual(0);
  expect(rect.width).toBeGreaterThanOrEqual(minSize);
  expect(rect.height).toBeGreaterThanOrEqual(minSize);
  expect(rect.x + rect.width).toBeLessThanOrEqual(imageWidth);
  expect(rect.y + rect.height).toBeLessThanOrEqual(imageHeight);
}

describe('ratioForAspect', () => {
  it('returns null for free and fixed ratios for the presets', () => {
    expect(ratioForAspect('free', 1600, 1100)).toBeNull();
    expect(ratioForAspect('1:1', 1600, 1100)).toBe(1);
    expect(ratioForAspect('4:3', 1600, 1100)).toBeCloseTo(4 / 3, 12);
    expect(ratioForAspect('3:2', 1600, 1100)).toBeCloseTo(1.5, 12);
    expect(ratioForAspect('16:9', 1600, 1100)).toBeCloseTo(16 / 9, 12);
  });

  it('uses the decoded image dimensions for the original ratio', () => {
    expect(ratioForAspect('original', 1600, 1100)).toBeCloseTo(1600 / 1100, 12);
    expect(ratioForAspect('original', 900, 1200)).toBeCloseTo(0.75, 12);
    expect(ratioForAspect('original', 640, 480)).toBeCloseTo(4 / 3, 12);
  });

  it('ignores bogus dimensions when computing the original ratio', () => {
    expect(ratioForAspect('original', 0, 0)).toBe(1);
    expect(ratioForAspect('original', Number.NaN, -50)).toBe(1);
  });
});

describe('fitAspectRect', () => {
  it('returns the full image for free or invalid ratios', () => {
    expect(fitAspectRect(1600, 1100, null)).toEqual({ x: 0, y: 0, width: 1600, height: 1100 });
    expect(fitAspectRect(1600, 1100, 0)).toEqual({ x: 0, y: 0, width: 1600, height: 1100 });
    expect(fitAspectRect(1600, 1100, -2)).toEqual({ x: 0, y: 0, width: 1600, height: 1100 });
    expect(fitAspectRect(1600, 1100, Number.NaN)).toEqual({
      x: 0,
      y: 0,
      width: 1600,
      height: 1100,
    });
  });

  it('centers the largest square inside a landscape image', () => {
    expect(fitAspectRect(1600, 1100, 1)).toEqual({ x: 250, y: 0, width: 1100, height: 1100 });
  });

  it('fits fixed ratios to whichever image side is limiting', () => {
    expect(fitAspectRect(1600, 1100, 16 / 9)).toEqual({ x: 0, y: 100, width: 1600, height: 900 });
    expect(fitAspectRect(1600, 1100, 4 / 3)).toEqual({ x: 66, y: 0, width: 1467, height: 1100 });
    expect(fitAspectRect(1600, 1100, 3 / 2)).toEqual({ x: 0, y: 16, width: 1600, height: 1067 });
    expect(fitAspectRect(900, 1600, 16 / 9)).toEqual({ x: 0, y: 547, width: 900, height: 506 });
    expect(fitAspectRect(800, 600, 4 / 3)).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });

  it('never returns zero sizes or out-of-bounds rectangles for tiny images', () => {
    expect(fitAspectRect(1, 1, 16 / 9)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    expect(fitAspectRect(3, 2, 1)).toEqual({ x: 0, y: 0, width: 2, height: 2 });
    expect(fitAspectRect(0, 0, null)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
    for (const ratio of [1, 4 / 3, 3 / 2, 16 / 9, 0.25]) {
      const rect = fitAspectRect(17, 9, ratio);
      expectValidRect(rect, 17, 9);
    }
  });

  it('returns integers for every preset and image shape', () => {
    const aspects: CropAspect[] = ['original', '1:1', '4:3', '3:2', '16:9'];
    for (const aspect of aspects) {
      const ratio = ratioForAspect(aspect, 1600, 1100);
      const rect = fitAspectRect(1600, 1100, ratio);
      expectValidRect(rect, 1600, 1100);
      if (ratio !== null) expect(rect.width / rect.height).toBeCloseTo(ratio, 1);
    }
  });
});

describe('clampCropRect', () => {
  it('keeps a valid rectangle unchanged', () => {
    expect(clampCropRect({ x: 10, y: 20, width: 30, height: 40 }, 100, 80)).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
  });

  it('pulls negative and overflowing coordinates back inside every edge', () => {
    expect(clampCropRect({ x: -5, y: -10, width: 50, height: 40 }, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 40,
    });
    expect(clampCropRect({ x: 80, y: 60, width: 50, height: 40 }, 100, 80)).toEqual({
      x: 50,
      y: 40,
      width: 50,
      height: 40,
    });
    expect(clampCropRect({ x: 99, y: 79, width: 50, height: 40 }, 100, 80)).toEqual({
      x: 50,
      y: 40,
      width: 50,
      height: 40,
    });
  });

  it('caps oversized rectangles at the image bounds', () => {
    expect(clampCropRect({ x: 10, y: 10, width: 200, height: 300 }, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
  });

  it('enforces a minimum size of one pixel', () => {
    expect(clampCropRect({ x: 10, y: 10, width: 0, height: -5 }, 100, 80)).toEqual({
      x: 10,
      y: 10,
      width: 1,
      height: 1,
    });
    expect(clampCropRect({ x: 10, y: 10, width: 0.2, height: 0.2 }, 100, 80)).toEqual({
      x: 10,
      y: 10,
      width: 1,
      height: 1,
    });
  });

  it('rounds fractional inputs before clamping', () => {
    expect(clampCropRect({ x: 10.4, y: 20.6, width: 30.5, height: 40.5 }, 100, 80)).toEqual({
      x: 10,
      y: 21,
      width: 31,
      height: 41,
    });
    expect(clampCropRect({ x: 95.6, y: 76.4, width: 30.2, height: 20.7 }, 100, 80)).toEqual({
      x: 70,
      y: 59,
      width: 30,
      height: 21,
    });
  });

  it('falls back to a one-pixel rectangle for non-finite values', () => {
    expect(
      clampCropRect(
        { x: Number.NaN, y: Number.NEGATIVE_INFINITY, width: Number.POSITIVE_INFINITY, height: Number.NaN },
        100,
        80,
      ),
    ).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('applyCropAspect', () => {
  const imageWidth = 1600;
  const imageHeight = 1100;

  it('only clamps when the ratio is null or invalid', () => {
    expect(applyCropAspect({ x: -5, y: 0, width: 200, height: 40 }, null, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 40,
    });
    expect(applyCropAspect({ x: 10, y: 10, width: 50, height: 40 }, 0, 100, 80)).toEqual({
      x: 10,
      y: 10,
      width: 50,
      height: 40,
    });
  });

  it('keeps the top-left anchor and derives the height from the width by default', () => {
    expect(applyCropAspect({ x: 250, y: 0, width: 500, height: 1100 }, 1, imageWidth, imageHeight)).toEqual({
      x: 250,
      y: 0,
      width: 500,
      height: 500,
    });
    expect(
      applyCropAspect({ x: 250, y: 0, width: 500, height: 900 }, 16 / 9, imageWidth, imageHeight),
    ).toEqual({ x: 250, y: 0, width: 500, height: 281 });
    expect(applyCropAspect({ x: 100, y: 100, width: 400, height: 10 }, 4 / 3, imageWidth, imageHeight)).toEqual({
      x: 100,
      y: 100,
      width: 400,
      height: 300,
    });
  });

  it('shrinks proportionally when the requested width hits the image bounds', () => {
    expect(
      applyCropAspect({ x: 250, y: 0, width: 2000, height: 1100 }, 1, imageWidth, imageHeight),
    ).toEqual({ x: 250, y: 0, width: 1100, height: 1100 });
    expect(applyCropAspect({ x: 1200, y: 700, width: 500, height: 500 }, 1, imageWidth, imageHeight)).toEqual({
      x: 1200,
      y: 700,
      width: 400,
      height: 400,
    });
    expect(applyCropAspect({ x: 1000, y: 0, width: 600, height: 1 }, 16 / 9, imageWidth, imageHeight)).toEqual({
      x: 1000,
      y: 0,
      width: 600,
      height: 338,
    });
  });

  it('keeps the requested width even when the incoming height disagrees', () => {
    expect(applyCropAspect({ x: 10, y: 20, width: 40, height: 999 }, 1, 100, 80)).toEqual({
      x: 10,
      y: 20,
      width: 40,
      height: 40,
    });
    expect(applyCropAspect({ x: 10, y: 20, width: 80, height: 5 }, 1, 100, 80)).toEqual({
      x: 10,
      y: 20,
      width: 60,
      height: 60,
    });
  });

  it('honors the other three corner anchors', () => {
    expect(applyCropAspect({ x: 50, y: 10, width: 40, height: 40 }, 2, 100, 80, 'nw')).toEqual({
      x: 50,
      y: 30,
      width: 40,
      height: 20,
    });
    expect(applyCropAspect({ x: 50, y: 10, width: 70, height: 40 }, 1, 100, 80, 'ne')).toEqual({
      x: 50,
      y: 0,
      width: 50,
      height: 50,
    });
    expect(applyCropAspect({ x: 50, y: 10, width: 80, height: 40 }, 1, 100, 80, 'sw')).toEqual({
      x: 30,
      y: 10,
      width: 70,
      height: 70,
    });
  });

  it('returns integer rectangles of at least one pixel inside the image', () => {
    expect(applyCropAspect({ x: 0, y: 0, width: 0, height: 0 }, 16 / 9, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 2,
      height: 1,
    });
    expect(applyCropAspect({ x: 10.4, y: 20.6, width: 40.5, height: 0 }, 1, 100, 80)).toEqual({
      x: 10,
      y: 21,
      width: 41,
      height: 41,
    });
    expect(applyCropAspect({ x: 150, y: 100, width: 20, height: 20 }, 1, 100, 80)).toEqual({
      x: 99,
      y: 79,
      width: 1,
      height: 1,
    });
    for (const anchor of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const ratio of [1, 4 / 3, 3 / 2, 16 / 9, 0.25]) {
        const rect = applyCropAspect({ x: 37, y: 29, width: 333, height: 91 }, ratio, 640, 480, anchor);
        expectValidRect(rect, 640, 480);
        expect(rect.width / rect.height).toBeCloseTo(ratio, 1);
      }
    }
  });
});

describe('moveCropRect', () => {
  const rect: CropRect = { x: 10, y: 10, width: 40, height: 30 };

  it('moves by the requested delta without resizing', () => {
    expect(moveCropRect(rect, 5, 7, 100, 80)).toEqual({ x: 15, y: 17, width: 40, height: 30 });
    expect(moveCropRect(rect, -3, 4, 100, 80)).toEqual({ x: 7, y: 14, width: 40, height: 30 });
  });

  it('clamps at every edge while keeping the size', () => {
    expect(moveCropRect(rect, -500, -500, 100, 80)).toEqual({ x: 0, y: 0, width: 40, height: 30 });
    expect(moveCropRect(rect, 500, 500, 100, 80)).toEqual({ x: 60, y: 50, width: 40, height: 30 });
    expect(moveCropRect(rect, 500, -500, 100, 80)).toEqual({ x: 60, y: 0, width: 40, height: 30 });
    expect(moveCropRect(rect, -500, 500, 100, 80)).toEqual({ x: 0, y: 50, width: 40, height: 30 });
  });

  it('normalizes oversized or fractional rectangles and deltas', () => {
    expect(moveCropRect({ x: 0, y: 0, width: 200, height: 200 }, 5, 5, 100, 80)).toEqual({
      x: 0,
      y: 0,
      width: 100,
      height: 80,
    });
    expect(moveCropRect(rect, 2.6, -0.4, 100, 80)).toEqual({ x: 13, y: 10, width: 40, height: 30 });
    expect(moveCropRect(rect, Number.NaN, Number.POSITIVE_INFINITY, 100, 80)).toEqual(rect);
  });
});

describe('resizeCropRect with free aspect', () => {
  const rect: CropRect = { x: 20, y: 30, width: 60, height: 50 };
  const W = 100;
  const H = 100;

  it('resizes from each corner using both axes', () => {
    expect(resizeCropRect(rect, 'se', 10, 5, W, H, null)).toEqual({ x: 20, y: 30, width: 70, height: 55 });
    expect(resizeCropRect(rect, 'sw', -10, 5, W, H, null)).toEqual({ x: 10, y: 30, width: 70, height: 55 });
    expect(resizeCropRect(rect, 'ne', 10, -5, W, H, null)).toEqual({ x: 20, y: 25, width: 70, height: 55 });
    expect(resizeCropRect(rect, 'nw', -10, -5, W, H, null)).toEqual({ x: 10, y: 25, width: 70, height: 55 });
  });

  it('shrinks with negative deltas without moving the opposite corner', () => {
    expect(resizeCropRect(rect, 'se', -25, -20, W, H, null)).toEqual({ x: 20, y: 30, width: 35, height: 30 });
    expect(resizeCropRect(rect, 'nw', 25, 20, W, H, null)).toEqual({ x: 45, y: 50, width: 35, height: 30 });
    expect(resizeCropRect(rect, 'ne', -25, 20, W, H, null)).toEqual({ x: 20, y: 50, width: 35, height: 30 });
    expect(resizeCropRect(rect, 'sw', 25, -20, W, H, null)).toEqual({ x: 45, y: 30, width: 35, height: 30 });
  });

  it('clamps every corner against the image bounds', () => {
    expect(resizeCropRect(rect, 'se', 500, 500, W, H, null)).toEqual({ x: 20, y: 30, width: 80, height: 70 });
    expect(resizeCropRect(rect, 'nw', -500, -500, W, H, null)).toEqual({ x: 0, y: 0, width: 80, height: 80 });
    expect(resizeCropRect(rect, 'ne', 500, -500, W, H, null)).toEqual({ x: 20, y: 0, width: 80, height: 80 });
    expect(resizeCropRect(rect, 'sw', -500, 500, W, H, null)).toEqual({ x: 0, y: 30, width: 80, height: 70 });
  });

  it('prevents crossing edges and honors the minimum size', () => {
    expect(resizeCropRect(rect, 'se', -500, -500, W, H, null)).toEqual({ x: 20, y: 30, width: 1, height: 1 });
    expect(resizeCropRect(rect, 'nw', 500, 500, W, H, null)).toEqual({ x: 79, y: 79, width: 1, height: 1 });
    expect(resizeCropRect(rect, 'ne', -500, 500, W, H, null)).toEqual({ x: 20, y: 79, width: 1, height: 1 });
    expect(resizeCropRect(rect, 'sw', 500, -500, W, H, null)).toEqual({ x: 79, y: 30, width: 1, height: 1 });
    expect(resizeCropRect(rect, 'se', -500, -500, W, H, null, 20)).toEqual({ x: 20, y: 30, width: 20, height: 20 });
    expect(resizeCropRect(rect, 'nw', 500, 500, W, H, null, 12.2)).toEqual({ x: 67, y: 67, width: 13, height: 13 });
  });

  it('rounds fractional rectangles and deltas to integers', () => {
    const result = resizeCropRect({ x: 20.4, y: 30.6, width: 60.5, height: 50.4 }, 'se', 10.6, -5.5, W, H, null);
    expect(result).toEqual({ x: 20, y: 31, width: 72, height: 45 });
    expectValidRect(result, W, H);
  });

  it('never returns an out-of-bounds rectangle for extreme deltas', () => {
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const dx of [-10_000, -1, 0, 1, 10_000]) {
        for (const dy of [-10_000, -1, 0, 1, 10_000]) {
          const result = resizeCropRect(rect, handle, dx, dy, W, H, null);
          expectValidRect(result, W, H);
        }
      }
    }
  });
});

describe('resizeCropRect with a locked aspect ratio', () => {
  const W = 1600;
  const H = 1100;

  it('keeps the opposite corner fixed and preserves a square ratio', () => {
    const base: CropRect = { x: 250, y: 0, width: 1100, height: 1100 };
    expect(resizeCropRect(base, 'se', -200, 0, W, H, 1)).toEqual({ x: 250, y: 0, width: 900, height: 900 });
    expect(resizeCropRect(base, 'se', 500, 0, W, H, 1)).toEqual({ x: 250, y: 0, width: 1100, height: 1100 });
    expect(resizeCropRect(base, 'nw', 100, 50, W, H, 1)).toEqual({ x: 350, y: 100, width: 1000, height: 1000 });
    expect(resizeCropRect(base, 'nw', -500, 0, W, H, 1)).toEqual({ x: 250, y: 0, width: 1100, height: 1100 });
  });

  it('resizes 16:9 and 4:3 frames from every corner', () => {
    const wide: CropRect = { x: 200, y: 200, width: 800, height: 450 };
    expect(resizeCropRect(wide, 'se', 160, 0, W, H, 16 / 9)).toEqual({ x: 200, y: 200, width: 960, height: 540 });
    expect(resizeCropRect(wide, 'nw', 160, 0, W, H, 16 / 9)).toEqual({ x: 360, y: 290, width: 640, height: 360 });
    expect(resizeCropRect(wide, 'ne', 0, -90, W, H, 16 / 9)).toEqual({ x: 200, y: 110, width: 960, height: 540 });
    expect(resizeCropRect(wide, 'sw', 0, 90, W, H, 16 / 9)).toEqual({ x: 40, y: 200, width: 960, height: 540 });

    const standard: CropRect = { x: 400, y: 300, width: 400, height: 300 };
    expect(resizeCropRect(standard, 'se', 160, 0, W, H, 4 / 3)).toEqual({ x: 400, y: 300, width: 560, height: 420 });
    expect(resizeCropRect(standard, 'nw', 160, 0, W, H, 4 / 3)).toEqual({ x: 560, y: 420, width: 240, height: 180 });
    expect(resizeCropRect(standard, 'sw', -160, 0, W, H, 4 / 3)).toEqual({ x: 240, y: 300, width: 560, height: 420 });
    expect(resizeCropRect(standard, 'ne', 0, -120, W, H, 4 / 3)).toEqual({ x: 400, y: 180, width: 560, height: 420 });
  });

  it('uses whichever pointer axis moved more to drive the locked resize', () => {
    const base: CropRect = { x: 400, y: 300, width: 400, height: 300 };
    expect(resizeCropRect(base, 'se', 0, 150, W, H, 4 / 3)).toEqual({ x: 400, y: 300, width: 600, height: 450 });
    expect(resizeCropRect(base, 'se', 5, 150, W, H, 4 / 3)).toEqual({ x: 400, y: 300, width: 600, height: 450 });
    expect(resizeCropRect(base, 'se', 120, 5, W, H, 4 / 3)).toEqual({ x: 400, y: 300, width: 520, height: 390 });
  });

  it('clamps locked resizes to the image edges without distorting the ratio', () => {
    const base: CropRect = { x: 400, y: 300, width: 400, height: 300 };
    const right = resizeCropRect({ x: 400, y: 200, width: 400, height: 300 }, 'se', 5000, 0, W, H, 4 / 3);
    expect(right).toEqual({ x: 400, y: 200, width: 1200, height: 900 });
    const bottomLimited = resizeCropRect({ x: 1200, y: 700, width: 400, height: 300 }, 'se', 500, 0, W, H, 4 / 3);
    expect(bottomLimited).toEqual({ x: 1200, y: 700, width: 400, height: 300 });
    const topLeft = resizeCropRect(base, 'nw', -5000, 0, W, H, 4 / 3);
    expect(topLeft).toEqual({ x: 0, y: 0, width: 800, height: 600 });
    expectValidRect(topLeft, W, H);
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const dx of [-10_000, -300, 0, 300, 10_000]) {
        for (const dy of [-6000, -150, 0, 150, 6000]) {
          const result = resizeCropRect(base, handle, dx, dy, W, H, 16 / 9);
          expectValidRect(result, W, H);
          if (result.width >= 8) expect(result.width / result.height).toBeCloseTo(16 / 9, 1);
        }
      }
    }
  });

  it('stops at the minimum size instead of crossing edges', () => {
    const base: CropRect = { x: 400, y: 300, width: 400, height: 300 };
    expect(resizeCropRect(base, 'se', -5000, -5000, W, H, 1)).toEqual({ x: 400, y: 300, width: 1, height: 1 });
    expect(resizeCropRect(base, 'nw', 5000, 5000, W, H, 1)).toEqual({ x: 799, y: 599, width: 1, height: 1 });
    const minSquare = resizeCropRect(base, 'se', -5000, -5000, W, H, 1, 24);
    expect(minSquare).toEqual({ x: 400, y: 300, width: 24, height: 24 });
    const minWide = resizeCropRect(base, 'se', -5000, -5000, W, H, 16 / 9, 36);
    expectValidRect(minWide, W, H, 36);
    expect(minWide.width / minWide.height).toBeCloseTo(16 / 9, 1);
    expect(minWide.height).toBeGreaterThanOrEqual(36);
  });

  it('produces integer rectangles and handles the original ratio for tall images', () => {
    const tallW = 900;
    const tallH = 1600;
    const ratio = 900 / 1600;
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const delta of [-9999, -137, 0, 137, 9999]) {
        const result = resizeCropRect({ x: 100, y: 200, width: 450, height: 800 }, handle, delta, -delta, tallW, tallH, ratio);
        expectValidRect(result, tallW, tallH);
        if (result.width >= 8) expect(result.width / result.height).toBeCloseTo(ratio, 1);
      }
    }
  });

  it('treats an invalid ratio like a free resize', () => {
    const result = resizeCropRect({ x: 20, y: 30, width: 60, height: 50 }, 'se', 10, 5, 100, 100, 0);
    expect(result).toEqual({ x: 20, y: 30, width: 70, height: 55 });
  });
});

describe('crop geometry properties', () => {
  function createRandom(seed: number): () => number {
    let state = seed >>> 0;
    return () => {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      return state / 0x1_0000_0000;
    };
  }

  const handles: readonly CropHandle[] = ['nw', 'ne', 'sw', 'se'];
  const ratios: readonly (number | null)[] = [null, 1, 4 / 3, 3 / 2, 16 / 9, 0.4];

  it('keeps randomized rectangles valid through clamp, move, fit, and aspect apply', () => {
    const random = createRandom(0x2f6e2b1);
    for (let index = 0; index < 400; index += 1) {
      const imageWidth = 1 + Math.floor(random() * 2000);
      const imageHeight = 1 + Math.floor(random() * 2000);
      const raw: CropRect = {
        x: Math.round((random() - 0.3) * imageWidth * 1.4),
        y: Math.round((random() - 0.3) * imageHeight * 1.4),
        width: Math.round((random() - 0.15) * imageWidth * 1.4),
        height: Math.round((random() - 0.15) * imageHeight * 1.4),
      };
      const ratio = ratios[Math.floor(random() * ratios.length)] ?? null;
      const clamped = clampCropRect(raw, imageWidth, imageHeight);
      expectValidRect(clamped, imageWidth, imageHeight);

      const moved = moveCropRect(clamped, (random() - 0.5) * imageWidth * 4, (random() - 0.5) * imageHeight * 4, imageWidth, imageHeight);
      expectValidRect(moved, imageWidth, imageHeight);
      expect(moved.width).toBe(clamped.width);
      expect(moved.height).toBe(clamped.height);

      const fitted = fitAspectRect(imageWidth, imageHeight, ratio);
      expectValidRect(fitted, imageWidth, imageHeight);
      expect(Math.abs(fitted.x - (imageWidth - fitted.width) / 2)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(fitted.y - (imageHeight - fitted.height) / 2)).toBeLessThanOrEqual(0.5);

      const anchor = handles[Math.floor(random() * handles.length)] ?? 'se';
      const applied = applyCropAspect(raw, ratio, imageWidth, imageHeight, anchor);
      expectValidRect(applied, imageWidth, imageHeight);
      if (ratio !== null) {
        expect(
          Math.min(
            Math.abs(applied.height - applied.width / ratio),
            Math.abs(applied.width - applied.height * ratio),
          ),
        ).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps randomized resizes valid and ratio-consistent for every corner', () => {
    const random = createRandom(0x51a7c0de);
    for (let index = 0; index < 900; index += 1) {
      const imageWidth = 1 + Math.floor(random() * 2200);
      const imageHeight = 1 + Math.floor(random() * 2200);
      const raw: CropRect = {
        x: Math.round((random() - 0.25) * imageWidth * 1.3),
        y: Math.round((random() - 0.25) * imageHeight * 1.3),
        width: Math.round((random() - 0.1) * imageWidth * 1.3),
        height: Math.round((random() - 0.1) * imageHeight * 1.3),
      };
      const handle = handles[Math.floor(random() * handles.length)] ?? 'se';
      const ratio = ratios[Math.floor(random() * ratios.length)] ?? null;
      // Pick a minimum the image can actually hold at this ratio; minSize 1 always fits.
      const feasibleMin =
        ratio === null
          ? Math.min(imageWidth, imageHeight)
          : Math.floor(
              Math.min(
                imageWidth / Math.max(1, ratio),
                imageHeight / Math.max(1, 1 / ratio),
              ),
            );
      const minSize =
        feasibleMin >= 2 ? 1 + Math.floor(random() * Math.min(24, feasibleMin)) : 1;
      const dx = (random() - 0.5) * imageWidth * 3.2;
      const dy = (random() - 0.5) * imageHeight * 3.2;
      const resized = resizeCropRect(raw, handle, dx, dy, imageWidth, imageHeight, ratio, minSize);
      expectValidRect(resized, imageWidth, imageHeight, minSize);
      if (ratio !== null && ratio > 0) {
        expect(
          Math.min(
            Math.abs(resized.height - resized.width / ratio),
            Math.abs(resized.width - resized.height * ratio),
          ),
        ).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe('resizeCropRect minimum-size recovery', () => {
  const tiny: CropRect = { x: 0, y: 0, width: 1, height: 1 };

  it('grows undersized inputs to the minimum in both free and locked modes', () => {
    expect(resizeCropRect(tiny, 'se', -500, -500, 100, 100, null, 24)).toEqual({
      x: 0,
      y: 0,
      width: 24,
      height: 24,
    });
    expect(resizeCropRect(tiny, 'nw', 50, 50, 100, 100, null, 24)).toEqual({
      x: 0,
      y: 0,
      width: 24,
      height: 24,
    });
    for (const handle of ['nw', 'ne', 'sw', 'se'] as const) {
      for (const delta of [-500, 0, 500]) {
        for (const ratio of [null, 1, 16 / 9]) {
          const result = resizeCropRect(tiny, handle, delta, delta, 100, 100, ratio, 24);
          expectValidRect(result, 100, 100, 24);
        }
      }
    }
  });

  it('applies the first drag to edges grown to the minimum size', () => {
    const undersized: CropRect = { x: 50, y: 50, width: 1, height: 1 };
    expect(resizeCropRect(undersized, 'nw', -5, -5, 100, 100, null, 24)).toEqual({
      x: 22,
      y: 22,
      width: 29,
      height: 29,
    });
    expect(resizeCropRect(undersized, 'nw', 5, 5, 100, 100, null, 24)).toEqual({
      x: 27,
      y: 27,
      width: 24,
      height: 24,
    });
    expect(resizeCropRect(undersized, 'ne', 5, -5, 100, 100, null, 24)).toEqual({
      x: 50,
      y: 22,
      width: 29,
      height: 29,
    });
    expect(resizeCropRect(undersized, 'sw', -5, 5, 100, 100, null, 24)).toEqual({
      x: 22,
      y: 50,
      width: 29,
      height: 29,
    });
  });
});

describe('cropFilename', () => {
  it('builds the derived filename with the correct extension', () => {
    expect(cropFilename('photo.jpg', 1100, 1100, 'webp')).toBe('photo-cropped-1100x1100.webp');
    expect(cropFilename('holiday.photo.JPEG', 400, 300, 'jpeg')).toBe('holiday.photo-cropped-400x300.jpg');
    expect(cropFilename('transparent.png', 640, 480, 'png')).toBe('transparent-cropped-640x480.png');
  });

  it('sanitizes path separators, control characters, and empty stems', () => {
    expect(cropFilename('../../etc/passwd.png', 10, 20, 'png')).toBe('..-..-etc-passwd-cropped-10x20.png');
    expect(cropFilename('bad\u0000name\u001f.png', 10, 20, 'webp')).toBe('badname-cropped-10x20.webp');
    expect(cropFilename('..', 10, 20, 'jpeg')).toBe('image-cropped-10x20.jpg');
    expect(cropFilename('   ', 10, 20, 'webp')).toBe('image-cropped-10x20.webp');
    expect(cropFilename('', 10, 20, 'png')).toBe('image-cropped-10x20.png');
    expect(cropFilename('README', 10, 20, 'webp')).toBe('README-cropped-10x20.webp');
  });

  it('rounds and floors output dimensions at one pixel', () => {
    expect(cropFilename('photo.jpg', 400.4, 300.6, 'webp')).toBe('photo-cropped-400x301.webp');
    expect(cropFilename('photo.jpg', 0, -5, 'png')).toBe('photo-cropped-1x1.png');
  });
});

describe('cropImageFile', () => {
  const file = new File([new Uint8Array(64)], 'holiday/photo.jpg', { type: 'image/jpeg' });
  const decoded = {
    source: {} as CanvasImageSource,
    width: 1600,
    height: 1100,
    release: vi.fn(),
  };
  const canvas = {} as unknown as HTMLCanvasElement;

  beforeEach(() => {
    decoded.release.mockClear();
    mockedDecode.mockReset();
    mockedDraw.mockReset();
    mockedEncode.mockReset();
    mockedDecode.mockResolvedValue(decoded);
    mockedDraw.mockReturnValue(canvas);
  });

  it('decodes, clamps the rect, draws the source region, encodes, and releases', async () => {
    const blob = new Blob(['encoded'], { type: 'image/webp' });
    mockedEncode.mockResolvedValue(blob);

    const result = await cropImageFile(file, { x: -10, y: 20, width: 9999, height: 300 }, 'webp', 77);

    expect(mockedDecode).toHaveBeenCalledWith(file);
    expect(mockedDraw).toHaveBeenCalledWith(decoded, {
      targetWidth: 1600,
      targetHeight: 300,
      format: 'webp',
      sourceRect: { x: 0, y: 20, width: 1600, height: 300 },
    });
    expect(mockedEncode).toHaveBeenCalledWith(canvas, 'webp', 77);
    expect(result).toEqual({
      blob,
      filename: 'holiday-photo-cropped-1600x300.webp',
      format: 'webp',
      width: 1600,
      height: 300,
      originalWidth: 1600,
      originalHeight: 1100,
      originalBytes: file.size,
      outputBytes: blob.size,
    });
    expect(decoded.release).toHaveBeenCalledTimes(1);
  });

  it('passes PNG and quality through to the encoder', async () => {
    const blob = new Blob(['png'], { type: 'image/png' });
    mockedEncode.mockResolvedValue(blob);
    const result = await cropImageFile(file, { x: 100, y: 50, width: 400, height: 300 }, 'png', 42);
    expect(mockedDraw).toHaveBeenCalledWith(decoded, {
      targetWidth: 400,
      targetHeight: 300,
      format: 'png',
      sourceRect: { x: 100, y: 50, width: 400, height: 300 },
    });
    expect(mockedEncode).toHaveBeenCalledWith(canvas, 'png', 42);
    expect(result.filename).toBe('holiday-photo-cropped-400x300.png');
    expect(result.format).toBe('png');
    expect(decoded.release).toHaveBeenCalledTimes(1);
  });

  it('releases the decoded image when encoding fails', async () => {
    mockedEncode.mockRejectedValue(new ImageError('format', 'Unsupported output'));
    await expect(
      cropImageFile(file, { x: 0, y: 0, width: 100, height: 100 }, 'webp', 90),
    ).rejects.toBeInstanceOf(ImageError);
    expect(decoded.release).toHaveBeenCalledTimes(1);
  });

  it('releases the decoded image when drawing throws', async () => {
    mockedDraw.mockImplementation(() => {
      throw new Error('Canvas 2D is not available.');
    });
    await expect(
      cropImageFile(file, { x: 0, y: 0, width: 100, height: 100 }, 'webp', 90),
    ).rejects.toThrow('Canvas 2D is not available.');
    expect(mockedEncode).not.toHaveBeenCalled();
    expect(decoded.release).toHaveBeenCalledTimes(1);
  });

  it('surfaces decode failures without drawing or releasing a missing image', async () => {
    mockedDecode.mockRejectedValue(new ImageError('decode', 'Broken image'));
    await expect(
      cropImageFile(file, { x: 0, y: 0, width: 100, height: 100 }, 'jpeg', 90),
    ).rejects.toMatchObject({ code: 'decode' });
    expect(mockedDraw).not.toHaveBeenCalled();
    expect(mockedEncode).not.toHaveBeenCalled();
    expect(decoded.release).not.toHaveBeenCalled();
  });
});
