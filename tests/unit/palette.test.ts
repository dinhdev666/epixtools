import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_RASTER_BYTES } from '@/lib/image/io';
import {
  PaletteError,
  clampPaletteCount,
  extractPalette,
  extractPaletteFromFile,
} from '@/lib/palette/palette';
import type { RgbaImage } from '@/lib/palette/palette';

type Rgba = readonly [number, number, number, number];

function makeImage(width: number, height: number, pixels: readonly Rgba[] = []): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  pixels.forEach((pixel, index) => {
    data.set(pixel, index * 4);
  });
  return { width, height, data };
}

function solid(width: number, height: number, pixel: Rgba): RgbaImage {
  return makeImage(
    width,
    height,
    Array.from({ length: width * height }, (): Rgba => pixel),
  );
}

function expectPaletteError(fn: () => unknown, code: 'empty' | 'invalid', label?: string): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught, label).toBeInstanceOf(PaletteError);
  expect(caught, label).toMatchObject({ name: 'PaletteError', code });
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject.');
}

interface PaletteCanvasOptions {
  data?: Uint8ClampedArray;
  contextMissing?: boolean;
  throwOnDraw?: boolean;
  throwOnRead?: boolean;
}

function stubPaletteCanvas(options: PaletteCanvasOptions = {}) {
  const data = options.data ?? new Uint8ClampedArray(0);
  const drawImage = vi.fn((..._args: unknown[]) => {
    if (options.throwOnDraw) throw new Error('Canvas draw failed.');
  });
  const getImageData = vi.fn((_x: number, _y: number, width: number, height: number) => {
    if (options.throwOnRead) throw new Error('Pixel read failed.');
    return { data, width, height };
  });
  const ctx = { drawImage, getImageData };
  const contextCalls: Array<{ id: string; options?: CanvasRenderingContext2DSettings }> = [];
  const rawCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn((id: string, contextOptions?: CanvasRenderingContext2DSettings) => {
      contextCalls.push({ id, options: contextOptions });
      return options.contextMissing ? null : ctx;
    }),
  };
  const canvas = rawCanvas as unknown as HTMLCanvasElement;
  const createCanvas = vi.fn(() => canvas);
  return { canvas, rawCanvas, drawImage, getImageData, contextCalls, createCanvas };
}

function stubPaletteBrowser(
  width: number,
  height: number,
  canvasStub: ReturnType<typeof stubPaletteCanvas>,
) {
  const bitmap = { width, height, close: vi.fn() };
  const createImageBitmapMock = vi.fn().mockResolvedValue(bitmap);
  vi.stubGlobal('createImageBitmap', createImageBitmapMock);
  vi.stubGlobal('document', { createElement: canvasStub.createCanvas });
  return { bitmap, createImageBitmapMock, createElement: canvasStub.createCanvas };
}

function opaquePixels(count: number, pixel: Rgba = [0, 0, 0, 255]): Uint8ClampedArray {
  const data = new Uint8ClampedArray(count * 4);
  for (let index = 0; index < count; index += 1) {
    data.set(pixel, index * 4);
  }
  return data;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('clampPaletteCount', () => {
  it('rounds and clamps counts to the supported two-to-eight range', () => {
    expect(clampPaletteCount(2)).toBe(2);
    expect(clampPaletteCount(8)).toBe(8);
    expect(clampPaletteCount(1)).toBe(2);
    expect(clampPaletteCount(0)).toBe(2);
    expect(clampPaletteCount(-4)).toBe(2);
    expect(clampPaletteCount(9)).toBe(8);
    expect(clampPaletteCount(100)).toBe(8);
    expect(clampPaletteCount(4.4)).toBe(4);
    expect(clampPaletteCount(4.5)).toBe(5);
    expect(clampPaletteCount(7.6)).toBe(8);
  });

  it('falls back to five for non-finite or missing counts', () => {
    expect(clampPaletteCount(Number.NaN)).toBe(5);
    expect(clampPaletteCount(Number.POSITIVE_INFINITY)).toBe(5);
    expect(clampPaletteCount(Number.NEGATIVE_INFINITY)).toBe(5);
    expect(clampPaletteCount(undefined)).toBe(5);
  });
});

describe('extractPalette', () => {
  it('returns one full-share color for a solid opaque image', () => {
    const palette = extractPalette(solid(4, 4, [255, 0, 0, 255]));
    expect(palette).toEqual([
      { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 }, hsl: { h: 0, s: 100, l: 50 }, share: 1 },
    ]);
  });

  it('recovers four quadrant colors with equal shares in deterministic order', () => {
    const image = makeImage(2, 2, [
      [0, 0, 0, 255],
      [255, 255, 255, 255],
      [255, 0, 0, 255],
      [0, 0, 255, 255],
    ]);
    const palette = extractPalette(image, { count: 4 });
    expect(palette).toEqual([
      { hex: '#000000', rgb: { r: 0, g: 0, b: 0 }, hsl: { h: 0, s: 0, l: 0 }, share: 0.25 },
      { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 }, hsl: { h: 240, s: 100, l: 50 }, share: 0.25 },
      { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 }, hsl: { h: 0, s: 100, l: 50 }, share: 0.25 },
      { hex: '#FFFFFF', rgb: { r: 255, g: 255, b: 255 }, hsl: { h: 0, s: 0, l: 100 }, share: 0.25 },
    ]);
  });

  it('splits the widest channel at the median and rounds the averages', () => {
    const image = makeImage(4, 1, [
      [0, 0, 255, 255],
      [0, 255, 0, 255],
      [255, 0, 0, 255],
      [255, 0, 0, 255],
    ]);
    const palette = extractPalette(image, { count: 2 });
    expect(palette).toEqual([
      { hex: '#008080', rgb: { r: 0, g: 128, b: 128 }, hsl: { h: 180, s: 100, l: 25 }, share: 0.5 },
      { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 }, hsl: { h: 0, s: 100, l: 50 }, share: 0.5 },
    ]);
  });

  it('ignores alpha below 128 and includes alpha at the threshold', () => {
    const image = makeImage(2, 2, [
      [255, 0, 0, 127],
      [0, 255, 0, 128],
      [0, 0, 255, 255],
      [12, 34, 56, 0],
    ]);
    const palette = extractPalette(image, { count: 2 });
    expect(palette).toEqual([
      { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 }, hsl: { h: 240, s: 100, l: 50 }, share: 0.5 },
      { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 }, hsl: { h: 120, s: 100, l: 50 }, share: 0.5 },
    ]);
    expect(extractPalette(solid(2, 2, [0, 255, 0, 128]), { count: 2 })).toEqual([
      { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 }, hsl: { h: 120, s: 100, l: 50 }, share: 1 },
    ]);
  });

  it('throws empty when no sampled pixel is opaque', () => {
    expectPaletteError(() => extractPalette(makeImage(3, 3)), 'empty', 'fully transparent');
    expectPaletteError(
      () => extractPalette(solid(2, 2, [255, 0, 0, 127])),
      'empty',
      'alpha below threshold',
    );
  });

  it('rejects malformed images with invalid', () => {
    const cases: Array<[string, RgbaImage]> = [
      ['zero width', { width: 0, height: 1, data: new Uint8ClampedArray(4) }],
      ['zero height', { width: 1, height: 0, data: new Uint8ClampedArray(4) }],
      ['negative height', { width: 1, height: -1, data: new Uint8ClampedArray(4) }],
      ['fractional width', { width: 1.5, height: 1, data: new Uint8ClampedArray(16) }],
      ['NaN width', { width: Number.NaN, height: 1, data: new Uint8ClampedArray(4) }],
      ['infinite height', { width: 1, height: Number.POSITIVE_INFINITY, data: new Uint8ClampedArray(4) }],
      ['short data', { width: 2, height: 2, data: new Uint8ClampedArray(15) }],
      [
        'plain array data',
        { width: 1, height: 1, data: [1, 2, 3, 255] as unknown as Uint8ClampedArray },
      ],
      ['null image', null as unknown as RgbaImage],
    ];
    for (const [label, image] of cases) {
      expectPaletteError(() => extractPalette(image), 'invalid', label);
    }
  });

  it('accepts buffers larger than the required RGBA length', () => {
    const data = new Uint8ClampedArray(8);
    data.set([255, 0, 0, 255], 0);
    const palette = extractPalette({ width: 1, height: 1, data }, { count: 2 });
    expect(palette).toEqual([
      { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 }, hsl: { h: 0, s: 100, l: 50 }, share: 1 },
    ]);
  });

  it('rejects counts outside 2..8 or non-integers without clamping', () => {
    const image = solid(2, 2, [10, 20, 30, 255]);
    for (const count of [1, 0, -3, 9, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectPaletteError(() => extractPalette(image, { count }), 'invalid', `count ${count}`);
    }
  });

  it('accepts the count bounds and rejects invalid sample budgets', () => {
    const image = solid(2, 2, [10, 20, 30, 255]);
    expect(extractPalette(image, { count: 2 })).toHaveLength(1);
    expect(extractPalette(image, { count: 8 })).toHaveLength(1);
    expect(extractPalette(image, { count: 2, maxSamples: 1 })).toHaveLength(1);
    for (const maxSamples of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expectPaletteError(
        () => extractPalette(image, { maxSamples }),
        'invalid',
        `maxSamples ${maxSamples}`,
      );
    }
  });

  it('uses five colors by default and stops early for low-variety images', () => {
    const image = makeImage(6, 1, [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [0, 255, 255, 255],
      [255, 0, 255, 255],
    ]);
    const palette = extractPalette(image);
    expect(palette).toHaveLength(5);
    expect(new Set(palette.map((color) => color.hex)).size).toBe(5);
    expect(extractPalette(solid(2, 2, [9, 9, 9, 255]), { count: 8 })).toHaveLength(1);
  });

  it('merges boxes that round to the same color and returns fewer colors', () => {
    const image = makeImage(4, 1, [
      [0, 0, 0, 255],
      [1, 0, 0, 255],
      [1, 0, 0, 255],
      [1, 0, 0, 255],
    ]);
    const palette = extractPalette(image, { count: 2 });
    expect(palette).toHaveLength(1);
    expect(palette[0]).toMatchObject({ hex: '#010000', rgb: { r: 1, g: 0, b: 0 }, share: 1 });
  });

  it('strides through the image so sampled pixels never exceed maxSamples', () => {
    const pixels: Rgba[] = Array.from({ length: 8 }, (): Rgba => [0, 255, 0, 255]);
    pixels[0] = [255, 0, 0, 255];
    pixels[4] = [0, 0, 255, 255];
    const palette = extractPalette(makeImage(8, 1, pixels), { count: 2, maxSamples: 2 });
    expect(palette).toEqual([
      { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 }, hsl: { h: 240, s: 100, l: 50 }, share: 0.5 },
      { hex: '#FF0000', rgb: { r: 255, g: 0, b: 0 }, hsl: { h: 0, s: 100, l: 50 }, share: 0.5 },
    ]);
  });

  it('scans for opaque pixels when the stride only hits transparency', () => {
    const image = makeImage(4, 1, [
      [0, 0, 0, 0],
      [0, 255, 0, 255],
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    const palette = extractPalette(image, { count: 2, maxSamples: 1 });
    expect(palette).toEqual([
      { hex: '#00FF00', rgb: { r: 0, g: 255, b: 0 }, hsl: { h: 120, s: 100, l: 50 }, share: 1 },
    ]);
  });

  it('extracts a stable, sorted palette from a synthetic gradient', () => {
    const width = 24;
    const height = 12;
    const pixels: Rgba[] = [];
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        pixels.push([(x * 11) % 256, (y * 21) % 256, (x * 7 + y * 13) % 256, 255]);
      }
    }
    const image = makeImage(width, height, pixels);
    const first = extractPalette(image, { count: 6 });
    const second = extractPalette(image, { count: 6 });
    expect(first).toEqual(second);
    expect(first.length).toBeGreaterThan(0);
    expect(first.length).toBeLessThanOrEqual(6);
    let totalShare = 0;
    let previousShare = Number.POSITIVE_INFINITY;
    for (const color of first) {
      expect(color.hex).toMatch(/^#[0-9A-F]{6}$/);
      expect(color.share).toBeGreaterThan(0);
      expect(color.share).toBeLessThanOrEqual(1);
      expect(color.share).toBeLessThanOrEqual(previousShare);
      previousShare = color.share;
      expect(color.rgb).toEqual({
        r: Number.parseInt(color.hex.slice(1, 3), 16),
        g: Number.parseInt(color.hex.slice(3, 5), 16),
        b: Number.parseInt(color.hex.slice(5, 7), 16),
      });
      totalShare += color.share;
    }
    expect(totalShare).toBeCloseTo(1, 10);
    expect(new Set(first.map((color) => color.hex)).size).toBe(first.length);
  });
});

describe('extractPaletteFromFile', () => {
  it('rejects wrong types and oversized files before decoding', async () => {
    const createImageBitmapMock = vi.fn();
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);
    const cases: Array<[File, 'type' | 'size']> = [
      [new File([new Uint8Array(8)], 'x.gif', { type: 'image/gif' }), 'type'],
      [new File([new Uint8Array(8)], 'x.bin', { type: 'application/octet-stream' }), 'type'],
      [
        { name: 'x.png', type: 'image/png', size: MAX_RASTER_BYTES + 1 } as File,
        'size',
      ],
    ];
    for (const [file, code] of cases) {
      const error = await captureError(extractPaletteFromFile(file, 4));
      expect(error, file.name).toBeInstanceOf(PaletteError);
      expect(error, file.name).toMatchObject({ name: 'PaletteError', code });
    }
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });

  it('maps an undecodable PNG to PaletteError decode', async () => {
    const file = new File([new Uint8Array(64)], 'broken.png', { type: 'image/png' });
    const error = await captureError(extractPaletteFromFile(file, 4));
    expect(error).toBeInstanceOf(PaletteError);
    expect(error).toMatchObject({ name: 'PaletteError', code: 'decode' });
  });

  it('decodes, downsamples to the 256 px sample side, extracts colors, and releases', async () => {
    const sampleData = new Uint8ClampedArray(256 * 128 * 4);
    for (let offset = 0; offset < sampleData.length; offset += 4) {
      sampleData[offset + 2] = 255;
      sampleData[offset + 3] = 255;
    }
    const canvasStub = stubPaletteCanvas({ data: sampleData });
    const { bitmap, createImageBitmapMock, createElement } = stubPaletteBrowser(
      1000,
      500,
      canvasStub,
    );
    const file = new File([new Uint8Array(64)], 'photo.png', { type: 'image/png' });

    const result = await extractPaletteFromFile(file, 4);

    expect(createImageBitmapMock).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(createElement).toHaveBeenCalledWith('canvas');
    expect(canvasStub.rawCanvas.width).toBe(256);
    expect(canvasStub.rawCanvas.height).toBe(128);
    expect(canvasStub.contextCalls).toEqual([
      { id: '2d', options: { willReadFrequently: true } },
    ]);
    expect(canvasStub.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, 256, 128);
    expect(canvasStub.getImageData).toHaveBeenCalledWith(0, 0, 256, 128);
    expect(result).toEqual({
      colors: [
        { hex: '#0000FF', rgb: { r: 0, g: 0, b: 255 }, hsl: { h: 240, s: 100, l: 50 }, share: 1 },
      ],
      width: 1000,
      height: 500,
    });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('preserves aspect ratio without upscaling and keeps sampled sides at least one pixel', async () => {
    const cases: Array<{ source: [number, number]; sampled: [number, number] }> = [
      { source: [500, 1000], sampled: [128, 256] },
      { source: [100, 50], sampled: [100, 50] },
      { source: [1000, 1], sampled: [256, 1] },
      { source: [1, 1000], sampled: [1, 256] },
      { source: [513, 513], sampled: [256, 256] },
    ];
    for (const { source, sampled } of cases) {
      const data = opaquePixels(sampled[0] * sampled[1]);
      const canvasStub = stubPaletteCanvas({ data });
      const { bitmap } = stubPaletteBrowser(source[0], source[1], canvasStub);
      const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

      const result = await extractPaletteFromFile(file, 2);

      const label = `${source[0]}x${source[1]}`;
      expect([canvasStub.rawCanvas.width, canvasStub.rawCanvas.height], label).toEqual(sampled);
      expect(canvasStub.drawImage).toHaveBeenCalledWith(bitmap, 0, 0, sampled[0], sampled[1]);
      expect(canvasStub.getImageData).toHaveBeenCalledWith(0, 0, sampled[0], sampled[1]);
      expect(result.width, label).toBe(source[0]);
      expect(result.height, label).toBe(source[1]);
      expect(bitmap.close, label).toHaveBeenCalledTimes(1);
      vi.unstubAllGlobals();
    }
  });

  it('uses five colors by default when no count is supplied', async () => {
    const data = new Uint8ClampedArray(6 * 4);
    const pixels: Rgba[] = [
      [255, 0, 0, 255],
      [0, 255, 0, 255],
      [0, 0, 255, 255],
      [255, 255, 0, 255],
      [0, 255, 255, 255],
      [255, 0, 255, 255],
    ];
    pixels.forEach((pixel, index) => data.set(pixel, index * 4));
    const canvasStub = stubPaletteCanvas({ data });
    const { bitmap } = stubPaletteBrowser(6, 1, canvasStub);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const result = await extractPaletteFromFile(file);

    expect(result.colors).toHaveLength(5);
    expect(new Set(result.colors.map((color) => color.hex)).size).toBe(5);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('rejects unsupported counts via extractPalette and still releases', async () => {
    const data = new Uint8ClampedArray(4);
    data.set([255, 0, 0, 255]);
    const canvasStub = stubPaletteCanvas({ data });
    const { bitmap } = stubPaletteBrowser(1, 1, canvasStub);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(extractPaletteFromFile(file, 1));

    expect(error).toBeInstanceOf(PaletteError);
    expect(error).toMatchObject({ name: 'PaletteError', code: 'invalid' });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('passes PaletteError empty through when sampled pixels are all transparent', async () => {
    const canvasStub = stubPaletteCanvas({ data: new Uint8ClampedArray(2 * 2 * 4) });
    const { bitmap } = stubPaletteBrowser(2, 2, canvasStub);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(extractPaletteFromFile(file, 3));

    expect(error).toBeInstanceOf(PaletteError);
    expect(error).toMatchObject({ name: 'PaletteError', code: 'empty' });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('maps missing 2D context and pixel read failures to decode while releasing', async () => {
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const missing = stubPaletteCanvas({ contextMissing: true });
    const first = stubPaletteBrowser(4, 4, missing);
    let error = await captureError(extractPaletteFromFile(file, 2));
    expect(error).toBeInstanceOf(PaletteError);
    expect(error).toMatchObject({ name: 'PaletteError', code: 'decode' });
    expect(missing.drawImage).not.toHaveBeenCalled();
    expect(first.bitmap.close).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();

    const unreadable = stubPaletteCanvas({
      data: new Uint8ClampedArray(4),
      throwOnRead: true,
    });
    const second = stubPaletteBrowser(1, 1, unreadable);
    error = await captureError(extractPaletteFromFile(file, 2));
    expect(error).toBeInstanceOf(PaletteError);
    expect(error).toMatchObject({ name: 'PaletteError', code: 'decode' });
    expect(second.bitmap.close).toHaveBeenCalledTimes(1);
  });
});
