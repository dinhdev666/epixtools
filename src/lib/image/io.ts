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

/** Decode an image locally with EXIF orientation honored where supported. */
export async function decodeImageFile(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      if (bitmap.width > 0 && bitmap.height > 0) {
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          release: () => bitmap.close(),
        };
      }
      bitmap.close();
    } catch {
      // Fall back to the <img> decoder for browsers with limited createImageBitmap options.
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
    return {
      source: image,
      width: image.naturalWidth,
      height: image.naturalHeight,
      release: () => URL.revokeObjectURL(url),
    };
  } catch {
    URL.revokeObjectURL(url);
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
