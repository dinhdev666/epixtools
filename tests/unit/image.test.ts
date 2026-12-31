import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ImageError,
  MAX_DECODED_PIXELS,
  decodeImageFile,
  readImageHeaderDimensions,
} from '@/lib/image/io';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function pngHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width, false);
  view.setUint32(20, height, false);
  return bytes;
}

function webpVp8xHeader(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(30);
  bytes.set([0x52, 0x49, 0x46, 0x46], 0);
  bytes.set([0x57, 0x45, 0x42, 0x50], 8);
  bytes.set([0x56, 0x50, 0x38, 0x58], 12);
  const w = width - 1;
  const h = height - 1;
  bytes[24] = w & 0xff;
  bytes[25] = (w >> 8) & 0xff;
  bytes[26] = (w >> 16) & 0xff;
  bytes[27] = h & 0xff;
  bytes[28] = (h >> 8) & 0xff;
  bytes[29] = (h >> 16) & 0xff;
  return bytes;
}

describe('raster header dimensions', () => {
  it('reads PNG, JPEG, and WebP dimensions without decoding', async () => {
    const png = new File([pngHeader(8000, 7000)], 'a.png', { type: 'image/png' });
    expect(await readImageHeaderDimensions(png)).toEqual({ width: 8000, height: 7000 });

    const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x02, 0x00, 0x03, 0x00]);
    const jpeg = new File([jpegBytes], 'a.jpg', { type: 'image/jpeg' });
    expect(await readImageHeaderDimensions(jpeg)).toEqual({ width: 768, height: 512 });

    const webp = new File([webpVp8xHeader(8000, 6000)], 'a.webp', { type: 'image/webp' });
    expect(await readImageHeaderDimensions(webp)).toEqual({ width: 8000, height: 6000 });
  });

  it('returns null for truncated or unrecognized headers', async () => {
    expect(await readImageHeaderDimensions(new File([], 'empty.png', { type: 'image/png' }))).toBeNull();
    expect(
      await readImageHeaderDimensions(new File([new Uint8Array(8)], 'x.png', { type: 'image/png' })),
    ).toBeNull();
  });
});

describe('decoded pixel budget', () => {
  it('rejects oversized headers before decoding', async () => {
    const createImageBitmap = vi.fn();
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    const file = new File([pngHeader(8001, 8000)], 'bomb.png', { type: 'image/png' });
    await expect(decodeImageFile(file)).rejects.toMatchObject({ name: 'ImageError', code: 'decode' });
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('releases an oversized decoded bitmap and throws an ImageError', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 8001, height: 8000, close }));
    const file = new File([new Uint8Array(4)], 'opaque.png', { type: 'image/png' });
    await expect(decodeImageFile(file)).rejects.toBeInstanceOf(ImageError);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('accepts exactly the 64 megapixel budget and releases on demand', async () => {
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue({ width: 8000, height: 8000, close }));
    const file = new File([new Uint8Array(4)], 'limit.png', { type: 'image/png' });
    const decoded = await decodeImageFile(file);
    expect(decoded.width * decoded.height).toBe(MAX_DECODED_PIXELS);
    decoded.release();
    expect(close).toHaveBeenCalledTimes(1);
  });
});
