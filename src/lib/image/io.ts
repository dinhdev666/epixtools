export type ImageFormat = 'webp' | 'jpeg' | 'png';

export type ImageErrorCode = 'decode' | 'encode' | 'format' | 'read';

export class ImageError extends Error {
  readonly code: ImageErrorCode;

  constructor(code: ImageErrorCode, message: string) {
    super(message);
    this.name = 'ImageError';
    this.code = code;
  }
}

export const MAX_RASTER_BYTES = 25 * 1024 * 1024;
/** Decoded pixel ceiling shared by every raster pipeline (64 megapixels). */
export const MAX_DECODED_PIXELS = 64_000_000;
const PIXEL_BUDGET_ERROR = 'This image exceeds the 64 megapixel limit.';

export const ACCEPTED_RASTER_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
const ACCEPTED_EXTENSIONS = new Set(['jpg', 'jpeg', 'png', 'webp']);

const MIME_BY_FORMAT: Record<ImageFormat, string> = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const EXTENSION_BY_FORMAT: Record<ImageFormat, string> = {
  webp: 'webp',
  jpeg: 'jpg',
  png: 'png',
};

export function mimeTypeForImageFormat(format: ImageFormat): string {
  return MIME_BY_FORMAT[format];
}

export function extensionForImageFormat(format: ImageFormat): string {
  return EXTENSION_BY_FORMAT[format];
}

export function isAcceptedRaster(file: Pick<File, 'name' | 'type'>): boolean {
  const type = (file.type || '').toLowerCase();
  if (type) return (ACCEPTED_RASTER_MIME_TYPES as readonly string[]).includes(type);
  return ACCEPTED_EXTENSIONS.has(file.name.toLowerCase().split('.').pop() ?? '');
}

/** Validate one image before decoding; returns type first, then size. */
export function validateRasterFile(
  file: Pick<File, 'name' | 'type' | 'size'>,
): 'ok' | 'type' | 'size' {
  if (!isAcceptedRaster(file)) return 'type';
  if (file.size > MAX_RASTER_BYTES) return 'size';
  return 'ok';
}

export interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

export interface RasterDimensions {
  width: number;
  height: number;
}

const JPEG_SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

function fourCc(bytes: Uint8Array, offset: number): string {
  return String.fromCharCode(bytes[offset]!, bytes[offset + 1]!, bytes[offset + 2]!, bytes[offset + 3]!);
}

/**
 * Read intrinsic dimensions from a PNG, JPEG, or WebP header before decoding,
 * so a decompression bomb can be rejected without allocating its pixels.
 * Returns null when the header is absent, truncated, or unrecognized.
 */
export async function readImageHeaderDimensions(file: Blob): Promise<RasterDimensions | null> {
  let buffer: ArrayBuffer;
  try {
    buffer = await file.slice(0, 256 * 1024).arrayBuffer();
  } catch {
    return null;
  }
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);
  const length = bytes.length;
  if (
    length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 3 < length) {
      if (bytes[offset] !== 0xff) {
        offset += 1;
        continue;
      }
      let marker = bytes[offset + 1]!;
      while (marker === 0xff && offset + 2 < length) {
        offset += 1;
        marker = bytes[offset + 1]!;
      }
      offset += 2;
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (offset + 1 >= length) break;
      const segmentLength = view.getUint16(offset, false);
      if (segmentLength < 2) break;
      if (JPEG_SOF_MARKERS.has(marker)) {
        if (offset + 6 >= length) break;
        const height = view.getUint16(offset + 3, false);
        const width = view.getUint16(offset + 5, false);
        return width > 0 && height > 0 ? { width, height } : null;
      }
      if (marker === 0xda) break;
      offset += segmentLength;
    }
    return null;
  }
  if (length >= 30 && fourCc(bytes, 0) === 'RIFF' && fourCc(bytes, 8) === 'WEBP') {
    const chunk = fourCc(bytes, 12);
    if (chunk === 'VP8X') {
      const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      return { width, height };
    }
    if (chunk === 'VP8 ' && bytes[23] === 0x9d && bytes[24] === 0x01 && bytes[25] === 0x2a) {
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (chunk === 'VP8L' && bytes[20] === 0x2f) {
      const bits =
        (bytes[21]! | (bytes[22]! << 8) | (bytes[23]! << 16) | (bytes[24]! << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return { width, height };
    }
  }
  return null;
}

function assertPixelBudget(width: number, height: number): void {
  if (width * height > MAX_DECODED_PIXELS) {
    throw new ImageError('decode', PIXEL_BUDGET_ERROR);
  }
}

/** Decode an image locally with EXIF orientation honored where supported. */
export async function decodeImageFile(file: File): Promise<DecodedImage> {
  const header = await readImageHeaderDimensions(file);
  if (header) assertPixelBudget(header.width, header.height);
  if (typeof createImageBitmap === 'function') {
    let bitmap: ImageBitmap | null = null;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch {
      // Fall back to the <img> decoder for browsers with limited createImageBitmap options.
    }
    if (bitmap) {
      if (bitmap.width > 0 && bitmap.height > 0) {
        if (bitmap.width * bitmap.height > MAX_DECODED_PIXELS) {
          bitmap.close();
          throw new ImageError('decode', PIXEL_BUDGET_ERROR);
        }
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        };
      }
      bitmap.close();
    }
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new ImageError('decode', 'This image could not be decoded.');
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.decoding = 'async';
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Image decode failed'));
      image.src = url;
    });
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) {
      throw new Error('Image has no dimensions');
    }
    if (image.naturalWidth * image.naturalHeight > MAX_DECODED_PIXELS) {
      throw new ImageError('decode', PIXEL_BUDGET_ERROR);
    }
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch (error) {
    URL.revokeObjectURL(url);
    if (error instanceof ImageError) throw error;
    throw new ImageError('decode', 'This image could not be decoded.');
  }
}

export interface RasterDrawOptions {
  targetWidth: number;
  targetHeight: number;
  format: ImageFormat;
  sourceRect?: { x: number; y: number; width: number; height: number };
}

/** Draw a decoded image (or a source region of it) onto a fresh output canvas. */
export function drawRaster(decoded: DecodedImage, options: RasterDrawOptions): HTMLCanvasElement {
  const { targetWidth, targetHeight, format, sourceRect } = options;
  if (!Number.isFinite(targetWidth) || !Number.isFinite(targetHeight)) {
    throw new RangeError('Invalid output dimensions.');
  }
  const width = Math.round(targetWidth);
  const height = Math.round(targetHeight);
  if (width < 1 || height < 1) throw new RangeError('Invalid output dimensions.');
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: format !== 'jpeg' });
  if (!ctx) throw new Error('Canvas 2D is not available.');
  if (format === 'jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  if (sourceRect) {
    ctx.drawImage(
      decoded.source,
      sourceRect.x,
      sourceRect.y,
      sourceRect.width,
      sourceRect.height,
      0,
      0,
      width,
      height,
    );
  } else {
    ctx.drawImage(decoded.source, 0, 0, width, height);
  }
  return canvas;
}

/** Encode a canvas to the requested real image MIME type. */
export function encodeCanvasToBlob(
  canvas: HTMLCanvasElement,
  format: ImageFormat,
  quality = 90,
): Promise<Blob> {
  const mimeType = mimeTypeForImageFormat(format);
  const normalizedQuality = Math.min(100, Math.max(1, Number.isFinite(quality) ? quality : 90));
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new ImageError('encode', 'The browser could not encode this image.'));
            return;
          }
          if (blob.type.toLowerCase() !== mimeType) {
            reject(new ImageError('format', `The browser could not create ${mimeType} output.`));
            return;
          }
          resolve(blob);
        },
        mimeType,
        format === 'png' ? undefined : normalizedQuality / 100,
      );
    } catch {
      reject(new ImageError('encode', 'The browser could not encode this image.'));
    }
  });
}

/** Sanitize an original filename's stem before building a derived output name. */
export function safeFileStem(originalName: string): string {
  const sanitized = originalName
    .replace(/\p{Cc}/gu, '')
    .replace(/[\\/]+/g, '-')
    .trim();
  const lastDot = sanitized.lastIndexOf('.');
  const stem = (lastDot > 0 ? sanitized.slice(0, lastDot) : sanitized).trim();
  return !stem || stem === '.' || stem === '..' ? 'image' : stem;
}
