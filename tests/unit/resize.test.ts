import { describe, expect, it } from 'vitest';
import {
  MAX_RESIZE_PIXELS,
  MAX_RESIZE_SIDE,
  MIN_RESIZE,
  linkedResize,
  resizeFilename,
  resizeImageFile,
  scaleByPercent,
  validateDimensions,
} from '@/lib/resize/resize';
import type { Dimensions, ImageFormat } from '@/lib/resize/resize';

const photo: Dimensions = { width: 1600, height: 1100 };
const portrait: Dimensions = { width: 1080, height: 1920 };
const dims = (width: number, height: number): Dimensions => ({ width, height });

describe('resize limits', () => {
  it('exposes the documented bounds', () => {
    expect(MIN_RESIZE).toBe(1);
    expect(MAX_RESIZE_SIDE).toBe(16384);
    expect(MAX_RESIZE_PIXELS).toBe(64_000_000);
  });
});

describe('linkedResize', () => {
  it('recomputes height from width while locked', () => {
    expect(linkedResize(photo, dims(800, 1100), 'width', true)).toEqual(dims(800, 550));
    expect(linkedResize(photo, dims(400, 1100), 'width', true)).toEqual(dims(400, 275));
    expect(linkedResize(photo, dims(1200, 1100), 'width', true)).toEqual(dims(1200, 825));
  });

  it('recomputes width from height while locked', () => {
    expect(linkedResize(photo, dims(1600, 550), 'height', true)).toEqual(dims(800, 550));
    expect(linkedResize(photo, dims(1600, 275), 'height', true)).toEqual(dims(400, 275));
    expect(linkedResize(photo, dims(1600, 825), 'height', true)).toEqual(dims(1200, 825));
  });

  it('ignores the other requested side when locked', () => {
    expect(linkedResize(photo, dims(800, 9999), 'width', true)).toEqual(dims(800, 550));
    expect(linkedResize(photo, dims(9999, 550), 'height', true)).toEqual(dims(800, 550));
  });

  it('rounds the derived side to the nearest whole pixel', () => {
    expect(linkedResize(photo, dims(333, 1100), 'width', true)).toEqual(dims(333, 229));
    expect(linkedResize(photo, dims(1600, 333), 'height', true)).toEqual(dims(484, 333));
    expect(linkedResize(portrait, dims(1000, 1920), 'width', true)).toEqual(dims(1000, 1778));
    expect(linkedResize(portrait, dims(1080, 1000), 'height', true)).toEqual(dims(563, 1000));
  });

  it('rounds fractional input before deriving the partner side', () => {
    expect(linkedResize(photo, dims(800.6, 1100), 'width', true)).toEqual(dims(801, 551));
    expect(linkedResize(photo, dims(1600, 550.4), 'height', true)).toEqual(dims(800, 550));
  });

  it('never derives a side below one pixel', () => {
    expect(linkedResize(dims(10000, 1), dims(1, 1), 'width', true)).toEqual(dims(1, 1));
    expect(linkedResize(dims(1, 10000), dims(1, 1), 'height', true)).toEqual(dims(1, 1));
  });

  it('clamps the edited side to the minimum before linking', () => {
    expect(linkedResize(photo, dims(0, 1100), 'width', true)).toEqual(dims(1, 1));
    expect(linkedResize(photo, dims(-25, 1100), 'width', true)).toEqual(dims(1, 1));
    expect(linkedResize(photo, dims(1600, 1), 'height', true)).toEqual(dims(1, 1));
  });

  it('clamps the edited side and the derived side to the maximum', () => {
    expect(linkedResize(photo, dims(20000, 1100), 'width', true)).toEqual(dims(16384, 11264));
    expect(linkedResize(portrait, dims(1080, 20000), 'height', true)).toEqual(dims(9216, 16384));
    expect(linkedResize(dims(100, 5000), dims(400, 5000), 'width', true)).toEqual(
      dims(400, 16384),
    );
  });

  it('returns requested sides clamped when unlocked', () => {
    expect(linkedResize(photo, dims(400, 300), 'width', false)).toEqual(dims(400, 300));
    expect(linkedResize(photo, dims(400, 300), 'height', false)).toEqual(dims(400, 300));
    expect(linkedResize(photo, dims(20000, -4), 'width', false)).toEqual(dims(16384, 1));
    expect(linkedResize(photo, dims(800.6, 550.4), 'width', false)).toEqual(dims(801, 550));
  });

  it('handles non-finite sides safely', () => {
    expect(linkedResize(photo, dims(Number.NaN, 1100), 'width', true)).toEqual(dims(1, 1));
    expect(linkedResize(photo, dims(Number.NaN, Number.POSITIVE_INFINITY), 'width', false)).toEqual(
      dims(1, 16384),
    );
    expect(linkedResize(photo, dims(Number.NEGATIVE_INFINITY, 0), 'height', false)).toEqual(
      dims(1, 1),
    );
  });
});

describe('scaleByPercent', () => {
  it('scales both sides for the 25, 50, 75 and 100 percent presets', () => {
    expect(scaleByPercent(photo, 25)).toEqual(dims(400, 275));
    expect(scaleByPercent(photo, 50)).toEqual(dims(800, 550));
    expect(scaleByPercent(photo, 75)).toEqual(dims(1200, 825));
    expect(scaleByPercent(photo, 100)).toEqual(dims(1600, 1100));
  });

  it('rounds each side independently', () => {
    expect(scaleByPercent(dims(640, 480), 33)).toEqual(dims(211, 158));
    expect(scaleByPercent(dims(640, 480), 12.5)).toEqual(dims(80, 60));
    expect(scaleByPercent(dims(640, 480), 33.3)).toEqual(dims(213, 160));
    expect(scaleByPercent(photo, 150)).toEqual(dims(2400, 1650));
  });

  it('clamps tiny or non-positive scales to at least one pixel', () => {
    expect(scaleByPercent(dims(10, 10), 0.01)).toEqual(dims(1, 1));
    expect(scaleByPercent(photo, 0)).toEqual(dims(1, 1));
    expect(scaleByPercent(photo, -50)).toEqual(dims(1, 1));
  });

  it('clamps each side to the maximum side', () => {
    expect(scaleByPercent(photo, 2000)).toEqual(dims(16384, 16384));
    expect(scaleByPercent(dims(20000, 1000), 100)).toEqual(dims(16384, 1000));
  });

  it('scales the original dimensions before clamping oversized sides', () => {
    const oversized = dims(20000, 10000);
    expect(scaleByPercent(oversized, 50)).toEqual(dims(10000, 5000));
    expect(scaleByPercent(oversized, 25)).toEqual(dims(5000, 2500));
    expect(scaleByPercent(oversized, 100)).toEqual(dims(16384, 10000));
  });

  it('treats non-finite percentages as 100 percent', () => {
    expect(scaleByPercent(photo, Number.NaN)).toEqual(dims(1600, 1100));
    expect(scaleByPercent(photo, Number.POSITIVE_INFINITY)).toEqual(dims(1600, 1100));
    expect(scaleByPercent(photo, Number.NEGATIVE_INFINITY)).toEqual(dims(1600, 1100));
    expect(scaleByPercent(dims(20000, 1000), Number.NaN)).toEqual(dims(16384, 1000));
  });
});

describe('validateDimensions', () => {
  it('accepts whole-pixel sizes within the side and pixel limits', () => {
    expect(validateDimensions(dims(1, 1))).toBe('ok');
    expect(validateDimensions(dims(1600, 1100))).toBe('ok');
    expect(validateDimensions(dims(16384, 1))).toBe('ok');
    expect(validateDimensions(dims(1, 16384))).toBe('ok');
    expect(validateDimensions(dims(16384, 3906))).toBe('ok');
    expect(validateDimensions(dims(8000, 8000))).toBe('ok');
    expect(validateDimensions(dims(10000, 6400))).toBe('ok');
  });

  it('reports range for non-integer, non-finite, too-small or too-wide sides', () => {
    expect(validateDimensions(dims(0, 100))).toBe('range');
    expect(validateDimensions(dims(100, 0))).toBe('range');
    expect(validateDimensions(dims(-1, 100))).toBe('range');
    expect(validateDimensions(dims(16385, 1))).toBe('range');
    expect(validateDimensions(dims(1, 16385))).toBe('range');
    expect(validateDimensions(dims(20000, 10000))).toBe('range');
    expect(validateDimensions(dims(Number.NaN, 100))).toBe('range');
    expect(validateDimensions(dims(100, Number.POSITIVE_INFINITY))).toBe('range');
    expect(validateDimensions(dims(100, Number.NEGATIVE_INFINITY))).toBe('range');
    expect(validateDimensions(dims(800.5, 550))).toBe('range');
    expect(validateDimensions(dims(800, 550.1))).toBe('range');
    expect(validateDimensions(dims(1.0001, 1))).toBe('range');
  });

  it('reports range before pixels when either side is invalid', () => {
    expect(validateDimensions(dims(20000, 20000))).toBe('range');
    expect(validateDimensions(dims(0, 100000))).toBe('range');
    expect(validateDimensions(dims(10000.5, 10000))).toBe('range');
  });

  it('reports pixels above the 64 megapixel output budget', () => {
    expect(validateDimensions(dims(8001, 8000))).toBe('pixels');
    expect(validateDimensions(dims(8000, 8001))).toBe('pixels');
    expect(validateDimensions(dims(10000, 6401))).toBe('pixels');
    expect(validateDimensions(dims(10000, 10000))).toBe('pixels');
    expect(validateDimensions(dims(16384, 3907))).toBe('pixels');
    expect(validateDimensions(dims(16384, 16384))).toBe('pixels');
  });
});

describe('resizeFilename', () => {
  it('uses the requested dimensions and the format extension', () => {
    expect(resizeFilename('photo.jpg', 800, 550, 'webp')).toBe('photo-800x550.webp');
    expect(resizeFilename('photo.jpg', 800, 550, 'jpeg')).toBe('photo-800x550.jpg');
    expect(resizeFilename('photo.jpg', 800, 550, 'png')).toBe('photo-800x550.png');
    expect(resizeFilename('photo.jpeg', 16384, 3906, 'png')).toBe('photo-16384x3906.png');
  });

  it('strips only the final extension and keeps dots in the stem', () => {
    expect(resizeFilename('archive.tar.gz', 100, 100, 'webp')).toBe('archive.tar-100x100.webp');
    expect(resizeFilename('my.photo.final.JPEG', 200, 150, 'jpeg')).toBe(
      'my.photo.final-200x150.jpg',
    );
  });

  it('removes control characters and neutralizes path separators', () => {
    expect(resizeFilename('bad\u0000name\u001f.jpg', 100, 100, 'webp')).toBe(
      'badname-100x100.webp',
    );
    expect(resizeFilename('folder/sub\\my photo.PNG', 640, 480, 'png')).toBe(
      'folder-sub-my photo-640x480.png',
    );
    expect(resizeFilename('..\\..\\secret.png', 10, 20, 'webp')).toBe(
      '..-..-secret-10x20.webp',
    );
  });

  it('falls back to image when the name has no usable stem', () => {
    expect(resizeFilename('', 100, 100, 'webp')).toBe('image-100x100.webp');
    expect(resizeFilename('   ', 2, 2, 'jpeg')).toBe('image-2x2.jpg');
    expect(resizeFilename('...', 1, 1, 'png')).toBe('image-1x1.png');
  });

  it('keeps non-ASCII letters in the stem', () => {
    expect(resizeFilename('ảnh đại diện.png', 200, 150, 'jpeg')).toBe(
      'ảnh đại diện-200x150.jpg',
    );
  });
});

describe('resizeImageFile dimension validation', () => {
  const file = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'photo.jpg', {
    type: 'image/jpeg',
  });
  const run = (width: number, height: number, format: ImageFormat = 'webp') =>
    resizeImageFile(file, { width, height, format, quality: 90 });

  it('rejects sides outside the allowed range before decoding', async () => {
    await expect(run(0, 100)).rejects.toBeInstanceOf(RangeError);
    await expect(run(0, 100)).rejects.toThrow(/between 1 and 16384 pixels/);
    await expect(run(20000, 100)).rejects.toThrow(/between 1 and 16384 pixels/);
    await expect(run(800.5, 550)).rejects.toThrow(RangeError);
    await expect(run(800, 550.5)).rejects.toThrow(RangeError);
    await expect(run(100, Number.NaN)).rejects.toThrow(RangeError);
    await expect(run(20000, 10000)).rejects.toThrow(/between 1 and 16384 pixels/);
  });

  it('rejects outputs above the pixel budget before decoding', async () => {
    await expect(run(10000, 10000)).rejects.toBeInstanceOf(RangeError);
    await expect(run(10000, 10000)).rejects.toThrow(/64 megapixel/);
    await expect(run(8001, 8000, 'png')).rejects.toThrow(/64 megapixel/);
  });
});
