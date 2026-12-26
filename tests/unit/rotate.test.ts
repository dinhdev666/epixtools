import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ImageFormat } from '@/lib/image/io';
import { MAX_RASTER_BYTES } from '@/lib/image/io';
import {
  RotateError,
  clampRotateQuality,
  rotateFilename,
  rotateImageFile,
  rotatedDimensions,
} from '@/lib/rotate/rotate';
import type { RotateDegrees, RotateErrorCode, RotateOptions } from '@/lib/rotate/rotate';

function fakeFile(name: string, type: string, size = 64): File {
  return { name, type, size } as File;
}

function baseOptions(overrides: Partial<RotateOptions> = {}): RotateOptions {
  return {
    rotation: 0,
    flipHorizontal: false,
    flipVertical: false,
    format: 'webp',
    quality: 90,
    ...overrides,
  };
}

async function captureError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error('Expected the promise to reject.');
}

interface CanvasStubOptions {
  blobType?: string | null;
  empty?: boolean;
  throwOnDraw?: boolean;
}

function stubCanvas(options: CanvasStubOptions = {}) {
  const ops: Array<[string, ...unknown[]]> = [];
  let fillStyle = '';
  const ctx = {
    get fillStyle() {
      return fillStyle;
    },
    set fillStyle(value: string) {
      fillStyle = value;
      ops.push(['fillStyle', value]);
    },
    fillRect: vi.fn((x: number, y: number, width: number, height: number) => {
      ops.push(['fillRect', x, y, width, height]);
    }),
    translate: vi.fn((x: number, y: number) => {
      ops.push(['translate', x, y]);
    }),
    scale: vi.fn((x: number, y: number) => {
      ops.push(['scale', x, y]);
    }),
    rotate: vi.fn((angle: number) => {
      ops.push(['rotate', angle]);
    }),
    drawImage: vi.fn((...args: unknown[]) => {
      if (options.throwOnDraw) throw new Error('Canvas draw failed.');
      ops.push(['drawImage', ...args]);
    }),
  };
  const contextCalls: Array<{ id: string; options?: CanvasRenderingContext2DSettings }> = [];
  const toBlobCalls: Array<{ type: string | undefined; quality: number | undefined }> = [];
  const rawCanvas = {
    width: 0,
    height: 0,
    getContext: vi.fn((id: string, contextOptions?: CanvasRenderingContext2DSettings) => {
      contextCalls.push({ id, options: contextOptions });
      return ctx;
    }),
    toBlob: vi.fn((callback: BlobCallback, type?: string, quality?: number) => {
      toBlobCalls.push({ type, quality });
      if (options.blobType === null) {
        callback(null);
        return;
      }
      const mime = options.blobType ?? type ?? 'image/png';
      callback(options.empty ? new Blob([], { type: mime }) : new Blob(['encoded'], { type: mime }));
    }),
  };
  return {
    canvas: rawCanvas as unknown as HTMLCanvasElement,
    rawCanvas,
    ops,
    contextCalls,
    toBlobCalls,
  };
}

function stubBrowser(width: number, height: number, canvas: HTMLCanvasElement) {
  const bitmap = { width, height, close: vi.fn() };
  const createImageBitmapMock = vi.fn().mockResolvedValue(bitmap);
  const createElement = vi.fn(() => canvas);
  vi.stubGlobal('createImageBitmap', createImageBitmapMock);
  vi.stubGlobal('document', { createElement });
  return { bitmap, createImageBitmapMock, createElement };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('rotatedDimensions', () => {
  it('keeps the dimensions for 0 and 180 degrees', () => {
    expect(rotatedDimensions(1600, 1100, 0)).toEqual({ width: 1600, height: 1100 });
    expect(rotatedDimensions(1600, 1100, 180)).toEqual({ width: 1600, height: 1100 });
    expect(rotatedDimensions(1, 1, 90)).toEqual({ width: 1, height: 1 });
  });

  it('swaps the dimensions for quarter turns', () => {
    expect(rotatedDimensions(1600, 1100, 90)).toEqual({ width: 1100, height: 1600 });
    expect(rotatedDimensions(1600, 1100, 270)).toEqual({ width: 1100, height: 1600 });
    expect(rotatedDimensions(1, 500, 90)).toEqual({ width: 500, height: 1 });
  });

  it('rejects non-positive and non-finite dimensions', () => {
    for (const [width, height] of [
      [0, 100],
      [100, 0],
      [-1, 100],
      [100, -1],
      [Number.NaN, 100],
      [100, Number.POSITIVE_INFINITY],
      [Number.NEGATIVE_INFINITY, 100],
    ] as const) {
      expect(() => rotatedDimensions(width, height, 90)).toThrow(RangeError);
    }
  });

  it('rejects rotations outside the supported quarter turns', () => {
    expect(() => rotatedDimensions(10, 20, 45 as unknown as RotateDegrees)).toThrow(RangeError);
    expect(() => rotatedDimensions(10, 20, -90 as unknown as RotateDegrees)).toThrow(RangeError);
  });
});

describe('clampRotateQuality', () => {
  it('rounds and clamps quality to the 40 to 100 range', () => {
    expect(clampRotateQuality(40)).toBe(40);
    expect(clampRotateQuality(100)).toBe(100);
    expect(clampRotateQuality(39)).toBe(40);
    expect(clampRotateQuality(-20)).toBe(40);
    expect(clampRotateQuality(101)).toBe(100);
    expect(clampRotateQuality(250)).toBe(100);
    expect(clampRotateQuality(87.6)).toBe(88);
    expect(clampRotateQuality(40.4)).toBe(40);
    expect(clampRotateQuality(99.5)).toBe(100);
  });

  it('falls back to 90 for non-finite or missing quality', () => {
    expect(clampRotateQuality(Number.NaN)).toBe(90);
    expect(clampRotateQuality(Number.POSITIVE_INFINITY)).toBe(90);
    expect(clampRotateQuality(Number.NEGATIVE_INFINITY)).toBe(90);
    expect(clampRotateQuality(undefined)).toBe(90);
  });
});

describe('rotateFilename', () => {
  it('describes the rotation, flips, and output extension', () => {
    expect(rotateFilename('photo.png', 90, true, true, 'webp')).toBe('photo-rot90-fliph-flipv.webp');
    expect(rotateFilename('photo.jpeg', 0, false, false, 'jpeg')).toBe('photo-rot0.jpg');
    expect(rotateFilename('photo.png', 180, true, false, 'png')).toBe('photo-rot180-fliph.png');
    expect(rotateFilename('photo.png', 270, false, true, 'webp')).toBe('photo-rot270-flipv.webp');
  });

  it('sanitizes path separators, control characters, and empty stems', () => {
    expect(rotateFilename('folder/sub\\my photo.PNG', 180, false, false, 'png')).toBe(
      'folder-sub-my photo-rot180.png',
    );
    expect(rotateFilename('../../etc/passwd.png', 90, false, true, 'webp')).toBe(
      '..-..-etc-passwd-rot90-flipv.webp',
    );
    expect(rotateFilename('bad\u0000name\u001f.png', 270, false, false, 'jpeg')).toBe(
      'badname-rot270.jpg',
    );
    expect(rotateFilename('.hidden', 0, false, false, 'png')).toBe('.hidden-rot0.png');
    expect(rotateFilename('..', 90, true, false, 'webp')).toBe('image-rot90-fliph.webp');
    expect(rotateFilename('   ', 0, false, false, 'png')).toBe('image-rot0.png');
    expect(rotateFilename('', 0, false, false, 'jpeg')).toBe('image-rot0.jpg');
  });
});

describe('rotateImageFile validation', () => {
  it('rejects invalid files and options before decoding', async () => {
    const createImageBitmapMock = vi.fn();
    vi.stubGlobal('createImageBitmap', createImageBitmapMock);
    const valid = baseOptions();
    const cases: Array<[string, File | null, RotateOptions | null, RotateErrorCode]> = [
      ['gif MIME', fakeFile('x.gif', 'image/gif'), valid, 'type'],
      ['unknown MIME', fakeFile('x.bin', 'application/octet-stream'), valid, 'type'],
      ['oversized raster', fakeFile('x.png', 'image/png', MAX_RASTER_BYTES + 1), valid, 'size'],
      ['unknown rotation', fakeFile('x.png', 'image/png'), { ...valid, rotation: 45 as unknown as RotateDegrees }, 'invalid'],
      ['string rotation', fakeFile('x.png', 'image/png'), { ...valid, rotation: '90' as unknown as RotateDegrees }, 'invalid'],
      ['unknown format', fakeFile('x.png', 'image/png'), { ...valid, format: 'gif' as unknown as ImageFormat }, 'invalid'],
      ['numeric horizontal flip', fakeFile('x.png', 'image/png'), { ...valid, flipHorizontal: 1 as unknown as boolean }, 'invalid'],
      ['null vertical flip', fakeFile('x.png', 'image/png'), { ...valid, flipVertical: null as unknown as boolean }, 'invalid'],
      ['missing options', fakeFile('x.png', 'image/png'), null, 'invalid'],
    ];
    for (const [label, file, options, code] of cases) {
      const error = await captureError(
        rotateImageFile(file as File, options as RotateOptions),
      );
      expect(error, label).toBeInstanceOf(RotateError);
      expect(error, label).toMatchObject({ name: 'RotateError', code });
    }
    expect(createImageBitmapMock).not.toHaveBeenCalled();
  });

  it('maps an undecodable PNG to RotateError decode', async () => {
    const file = fakeFile('broken.png', 'image/png');
    const error = await captureError(rotateImageFile(file, baseOptions()));
    expect(error).toBeInstanceOf(RotateError);
    expect(error).toMatchObject({ name: 'RotateError', code: 'decode' });
  });
});

describe('rotateImageFile pipeline', () => {
  it('rotates 90 degrees clockwise, swaps output dimensions, and returns metadata', async () => {
    const canvas = stubCanvas();
    const { bitmap, createImageBitmapMock, createElement } = stubBrowser(400, 200, canvas.canvas);
    const file = new File([new Uint8Array(64)], 'photo.png', { type: 'image/png' });

    const result = await rotateImageFile(
      file,
      baseOptions({ rotation: 90, format: 'webp', quality: 77.5 }),
    );

    expect(createImageBitmapMock).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
    expect(createElement).toHaveBeenCalledWith('canvas');
    expect(canvas.rawCanvas.width).toBe(200);
    expect(canvas.rawCanvas.height).toBe(400);
    expect(canvas.contextCalls).toEqual([{ id: '2d', options: { alpha: true } }]);
    expect(canvas.ops).toEqual([
      ['translate', 100, 200],
      ['scale', 1, 1],
      ['rotate', Math.PI / 2],
      ['drawImage', bitmap, -200, -100, 400, 200],
    ]);
    expect(canvas.toBlobCalls).toEqual([{ type: 'image/webp', quality: 0.78 }]);
    expect(result).toMatchObject({
      filename: 'photo-rot90.webp',
      format: 'webp',
      width: 200,
      height: 400,
      originalWidth: 400,
      originalHeight: 200,
      originalBytes: 64,
      outputBytes: 7,
      rotation: 90,
      flipHorizontal: false,
      flipVertical: false,
    });
    expect(result.blob.type).toBe('image/webp');
    expect(result.outputBytes).toBe(result.blob.size);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('fills white for JPEG and flips in output space after a 270 degree rotation', async () => {
    const canvas = stubCanvas();
    const { bitmap } = stubBrowser(400, 200, canvas.canvas);
    const file = new File([new Uint8Array(32)], 'photo.png', { type: 'image/png' });

    const result = await rotateImageFile(
      file,
      baseOptions({ rotation: 270, flipHorizontal: true, format: 'jpeg', quality: 90 }),
    );

    expect(canvas.contextCalls).toEqual([{ id: '2d', options: { alpha: false } }]);
    expect(canvas.rawCanvas.width).toBe(200);
    expect(canvas.rawCanvas.height).toBe(400);
    expect(canvas.ops).toEqual([
      ['fillStyle', '#ffffff'],
      ['fillRect', 0, 0, 200, 400],
      ['translate', 100, 200],
      ['scale', -1, 1],
      ['rotate', (270 * Math.PI) / 180],
      ['drawImage', bitmap, -200, -100, 400, 200],
    ]);
    expect(canvas.toBlobCalls).toEqual([{ type: 'image/jpeg', quality: 0.9 }]);
    expect(result).toMatchObject({
      filename: 'photo-rot270-fliph.jpg',
      format: 'jpeg',
      width: 200,
      height: 400,
      originalWidth: 400,
      originalHeight: 200,
      rotation: 270,
      flipHorizontal: true,
      flipVertical: false,
    });
    expect(result.blob.type).toBe('image/jpeg');
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('keeps PNG output transparent and flips both axes', async () => {
    const canvas = stubCanvas();
    const { bitmap } = stubBrowser(400, 200, canvas.canvas);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const result = await rotateImageFile(
      file,
      baseOptions({ rotation: 0, flipHorizontal: true, flipVertical: true, format: 'png' }),
    );

    expect(canvas.contextCalls).toEqual([{ id: '2d', options: { alpha: true } }]);
    expect(canvas.ops).toEqual([
      ['translate', 200, 100],
      ['scale', -1, -1],
      ['rotate', 0],
      ['drawImage', bitmap, -200, -100, 400, 200],
    ]);
    expect(canvas.toBlobCalls).toEqual([{ type: 'image/png', quality: undefined }]);
    expect(result).toMatchObject({
      filename: 'photo-rot0-fliph-flipv.png',
      format: 'png',
      width: 400,
      height: 200,
      rotation: 0,
      flipHorizontal: true,
      flipVertical: true,
    });
    expect(result.blob.type).toBe('image/png');
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('maps missing encoder output to encode and still releases the bitmap', async () => {
    const canvas = stubCanvas({ blobType: null });
    const { bitmap } = stubBrowser(40, 20, canvas.canvas);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(rotateImageFile(file, baseOptions()));

    expect(error).toBeInstanceOf(RotateError);
    expect(error).toMatchObject({ name: 'RotateError', code: 'encode' });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('maps a mismatched encoder MIME type to format and still releases', async () => {
    const canvas = stubCanvas({ blobType: 'image/png' });
    const { bitmap } = stubBrowser(40, 20, canvas.canvas);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(rotateImageFile(file, baseOptions({ format: 'webp' })));

    expect(error).toBeInstanceOf(RotateError);
    expect(error).toMatchObject({ name: 'RotateError', code: 'format' });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('rejects an empty encoded blob as empty and still releases', async () => {
    const canvas = stubCanvas({ empty: true });
    const { bitmap } = stubBrowser(40, 20, canvas.canvas);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(rotateImageFile(file, baseOptions()));

    expect(error).toBeInstanceOf(RotateError);
    expect(error).toMatchObject({ name: 'RotateError', code: 'empty' });
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('maps draw failures to encode, skips encoding, and still releases', async () => {
    const canvas = stubCanvas({ throwOnDraw: true });
    const { bitmap } = stubBrowser(40, 20, canvas.canvas);
    const file = new File([new Uint8Array(16)], 'photo.png', { type: 'image/png' });

    const error = await captureError(rotateImageFile(file, baseOptions()));

    expect(error).toBeInstanceOf(RotateError);
    expect(error).toMatchObject({ name: 'RotateError', code: 'encode' });
    expect(canvas.toBlobCalls).toHaveLength(0);
    expect(bitmap.close).toHaveBeenCalledTimes(1);
  });
});
