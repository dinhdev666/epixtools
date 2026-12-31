import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BLUR_STRENGTH_DEFAULT,
  BlurError,
  blurFilename,
  blurImageFile,
  blurRadius,
  clampBlurQuality,
  clampBlurRegion,
  clampBlurStrength,
  defaultBlurRegion,
  isBlurMode,
  pixelateBlockSize,
  regionFromPoints,
} from '@/lib/blur/blur';

function fakeFile(name: string, type: string, size = 64): File {
  return { name, type, size } as File;
}

describe('blur controls', () => {
  it('clamps strength and quality into range', () => {
    expect(clampBlurStrength(undefined)).toBe(BLUR_STRENGTH_DEFAULT);
    expect(clampBlurStrength(Number.NaN)).toBe(BLUR_STRENGTH_DEFAULT);
    expect(clampBlurStrength(0)).toBe(1);
    expect(clampBlurStrength(101)).toBe(100);
    expect(clampBlurStrength(49.6)).toBe(50);
    expect(clampBlurQuality(undefined)).toBe(90);
    expect(clampBlurQuality(10)).toBe(40);
    expect(clampBlurQuality(120)).toBe(100);
  });

  it('recognizes blur modes', () => {
    expect(isBlurMode('blur')).toBe(true);
    expect(isBlurMode('pixelate')).toBe(true);
    expect(isBlurMode('sharpen')).toBe(false);
  });

  it('builds a centered default region', () => {
    expect(defaultBlurRegion(1000, 600)).toEqual({ x: 250, y: 150, width: 500, height: 300 });
    expect(defaultBlurRegion(1, 1)).toEqual({ x: 0, y: 0, width: 1, height: 1 });
  });
});

describe('blur regions', () => {
  it('clamps rectangles inside the image with a 1x1 minimum', () => {
    expect(clampBlurRegion({ x: -20, y: -10, width: 50, height: 40 }, 200, 100)).toEqual({
      x: 0,
      y: 0,
      width: 50,
      height: 40,
    });
    expect(clampBlurRegion({ x: 500, y: 500, width: 50, height: 40 }, 200, 100)).toEqual({
      x: 150,
      y: 60,
      width: 50,
      height: 40,
    });
    expect(clampBlurRegion({ x: 10, y: 10, width: 0, height: -4 }, 200, 100)).toEqual({
      x: 10,
      y: 10,
      width: 1,
      height: 1,
    });
    expect(clampBlurRegion(null, 200, 100)).toEqual({ x: 0, y: 0, width: 200, height: 100 });
    expect(clampBlurRegion({ width: Number.NaN }, 20, 10)).toEqual({
      x: 0,
      y: 0,
      width: 20,
      height: 10,
    });
  });

  it('normalizes drag points in any direction', () => {
    expect(regionFromPoints(300, 200, 100, 50, 400, 300)).toEqual({
      x: 100,
      y: 50,
      width: 200,
      height: 150,
    });
    expect(regionFromPoints(10, 10, 10, 10, 400, 300)).toEqual({
      x: 10,
      y: 10,
      width: 1,
      height: 1,
    });
    expect(regionFromPoints(-50, -50, 9999, 9999, 400, 300)).toEqual({
      x: 0,
      y: 0,
      width: 400,
      height: 300,
    });
  });

  it('derives block size and blur radius from region size and strength', () => {
    expect(pixelateBlockSize({ x: 0, y: 0, width: 200, height: 200 }, 50)).toBe(50);
    expect(pixelateBlockSize({ x: 0, y: 0, width: 4, height: 4 }, 1)).toBe(2);
    expect(pixelateBlockSize({ x: 0, y: 0, width: 200, height: 200 }, 500)).toBe(100);
    expect(blurRadius({ x: 0, y: 0, width: 300, height: 300 }, 50)).toBe(25);
    expect(blurRadius({ x: 0, y: 0, width: 10, height: 10 }, 1)).toBe(1);
    expect(blurRadius({ x: 0, y: 0, width: 300, height: 300 }, 100)).toBe(50);
  });

  it('sanitizes output file names', () => {
    expect(blurFilename('portrait.png', 'png')).toBe('portrait-blurred.png');
    expect(blurFilename('   ', 'jpeg')).toBe('image-blurred.jpg');
  });
});

describe('blur pipeline validation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const settings = {
    region: { x: 0, y: 0, width: 10, height: 10 },
    mode: 'blur' as const,
    strength: 40,
    format: 'png' as const,
  };

  it('rejects bad files before decoding', async () => {
    await expect(blurImageFile(fakeFile('a.gif', 'image/gif'), settings)).rejects.toMatchObject({
      code: 'type',
    });
    await expect(
      blurImageFile(fakeFile('huge.png', 'image/png', 26 * 1024 * 1024), settings),
    ).rejects.toMatchObject({ code: 'size' });
  });

  it('rejects malformed settings', async () => {
    const file = fakeFile('a.png', 'image/png');
    await expect(
      blurImageFile(file, { ...settings, mode: 'swirl' as 'blur' }),
    ).rejects.toBeInstanceOf(BlurError);
    await expect(
      blurImageFile(file, { ...settings, format: 'webp' as 'png' }),
    ).rejects.toMatchObject({ code: 'format' });
    await expect(
      blurImageFile(file, { ...settings, region: { x: Number.NaN, y: 0, width: 1, height: 1 } }),
    ).rejects.toMatchObject({ code: 'region' });
  });
});
