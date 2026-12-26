import {
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  ImageError,
  safeFileStem,
  validateRasterFile,
} from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import type { DecodedImage } from '@/lib/image/io';
import { detectImageFormat } from '@/lib/image/format';

export const CONVERT_QUALITY_MIN = 40;
export const CONVERT_QUALITY_MAX = 100;
export const CONVERT_DEFAULT_QUALITY = 90;
export const CONVERT_TARGETS: readonly ImageFormat[] = ['png', 'jpeg', 'webp'];

export type ConvertErrorCode =
  | 'type'
  | 'size'
  | 'same'
  | 'invalid'
  | 'decode'
  | 'format'
  | 'encode'
  | 'read'
  | 'empty';

export class ConvertError extends Error {
  readonly code: ConvertErrorCode;

  constructor(code: ConvertErrorCode, message?: string) {
    super(message ?? `Image conversion failed: ${code}`);
    this.name = 'ConvertError';
    this.code = code;
  }
}

export interface ConvertOptions {
  format: ImageFormat;
  quality: number;
}

export interface ConvertResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  sourceFormat: ImageFormat;
  width: number;
  height: number;
  originalBytes: number;
  outputBytes: number;
  quality: number;
}

export function clampConvertQuality(value: number): number {
  if (!Number.isFinite(value)) return CONVERT_DEFAULT_QUALITY;
  return Math.min(CONVERT_QUALITY_MAX, Math.max(CONVERT_QUALITY_MIN, Math.round(value)));
}

export function defaultConvertTarget(source: ImageFormat): ImageFormat {
  return source === 'webp' ? 'png' : 'webp';
}

export function convertFilename(originalName: string, format: ImageFormat): string {
  return `${safeFileStem(originalName)}-converted.${extensionForImageFormat(format)}`;
}

function mapImageError(error: unknown): ConvertError {
  if (error instanceof ConvertError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new ConvertError('decode');
    if (error.code === 'format') return new ConvertError('format');
    if (error.code === 'read') return new ConvertError('read');
    return new ConvertError('encode');
  }
  if (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotReadableError'
  ) {
    return new ConvertError('read');
  }
  return new ConvertError('encode');
}

/**
 * Decode one local raster, redraw it at its original dimensions in the target
 * format, and encode a real Blob. Transparent pixels become white for JPEG.
 */
export async function convertImageFile(file: File, options: ConvertOptions): Promise<ConvertResult> {
  const check = validateRasterFile(file);
  if (check === 'type') throw new ConvertError('type');
  if (check === 'size') throw new ConvertError('size');
  const sourceFormat = detectImageFormat(file);
  if (!sourceFormat) throw new ConvertError('type');
  if (!CONVERT_TARGETS.includes(options.format)) throw new ConvertError('invalid');
  if (options.format === sourceFormat) throw new ConvertError('same');
  const quality = clampConvertQuality(options.quality);

  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    throw mapImageError(error);
  }
  try {
    const width = decoded.width;
    const height = decoded.height;
    const canvas = drawRaster(decoded, {
      targetWidth: width,
      targetHeight: height,
      format: options.format,
    });
    const blob = await encodeCanvasToBlob(canvas, options.format, quality);
    if (blob.size === 0) throw new ConvertError('empty');
    return {
      blob,
      filename: convertFilename(file.name, options.format),
      format: options.format,
      sourceFormat,
      width,
      height,
      originalBytes: file.size,
      outputBytes: blob.size,
      quality,
    };
  } catch (error) {
    throw mapImageError(error);
  } finally {
    decoded.release();
  }
}
