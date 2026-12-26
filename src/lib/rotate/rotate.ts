import {
  decodeImageFile,
  encodeCanvasToBlob,
  extensionForImageFormat,
  safeFileStem,
  validateRasterFile,
  ImageError,
  MAX_RASTER_BYTES,
} from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';
import { detectImageFormat } from '@/lib/image/format';

export type RotateDegrees = 0 | 90 | 180 | 270;

export const ROTATE_DEGREES: readonly RotateDegrees[] = [0, 90, 180, 270];

export const ROTATE_QUALITY_MIN = 40;
export const ROTATE_QUALITY_MAX = 100;
export const ROTATE_DEFAULT_QUALITY = 90;

export type RotateErrorCode =
  | 'type'
  | 'size'
  | 'invalid'
  | 'decode'
  | 'format'
  | 'encode'
  | 'read'
  | 'empty';

export class RotateError extends Error {
  readonly code: RotateErrorCode;

  constructor(code: RotateErrorCode, message?: string) {
    super(message ?? `Image rotation failed: ${code}`);
    this.name = 'RotateError';
    this.code = code;
  }
}

export interface RotateOptions {
  rotation: RotateDegrees;
  flipHorizontal: boolean;
  flipVertical: boolean;
  format: ImageFormat;
  quality?: number;
}

export interface RotateResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  outputBytes: number;
  rotation: RotateDegrees;
  flipHorizontal: boolean;
  flipVertical: boolean;
}

interface ResolvedRotateOptions {
  rotation: RotateDegrees;
  flipHorizontal: boolean;
  flipVertical: boolean;
  format: ImageFormat;
  quality: number;
}

function isRotateDegrees(value: unknown): value is RotateDegrees {
  return ROTATE_DEGREES.some((degree) => degree === value);
}

function resolveRotateOptions(options: unknown): ResolvedRotateOptions {
  if (typeof options !== 'object' || options === null) throw new RotateError('invalid');
  const candidate = options as Partial<RotateOptions>;
  const { rotation, flipHorizontal, flipVertical, format } = candidate;
  if (!isRotateDegrees(rotation)) throw new RotateError('invalid');
  if (typeof flipHorizontal !== 'boolean' || typeof flipVertical !== 'boolean') {
    throw new RotateError('invalid');
  }
  if (format !== 'png' && format !== 'jpeg' && format !== 'webp') {
    throw new RotateError('invalid');
  }
  return {
    rotation,
    flipHorizontal,
    flipVertical,
    format,
    quality: clampRotateQuality(candidate.quality),
  };
}

function mapImageError(error: unknown, fallback: 'decode' | 'encode'): RotateError {
  if (error instanceof RotateError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new RotateError('decode');
    if (error.code === 'format') return new RotateError('format');
    if (error.code === 'read') return new RotateError('read');
    return new RotateError('encode');
  }
  if (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotReadableError'
  ) {
    return new RotateError('read');
  }
  return new RotateError(fallback);
}

/** Output dimensions after a clockwise quarter turn; 90 and 270 swap the axes. */
export function rotatedDimensions(
  width: number,
  height: number,
  rotation: RotateDegrees,
): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Image dimensions must be positive finite numbers.');
  }
  if (!isRotateDegrees(rotation)) {
    throw new RangeError('Rotation must be 0, 90, 180, or 270 degrees.');
  }
  return rotation === 90 || rotation === 270 ? { width: height, height: width } : { width, height };
}

export function clampRotateQuality(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) return ROTATE_DEFAULT_QUALITY;
  return Math.min(ROTATE_QUALITY_MAX, Math.max(ROTATE_QUALITY_MIN, Math.round(value)));
}

export function rotateFilename(
  originalName: string,
  rotation: RotateDegrees,
  flipHorizontal: boolean,
  flipVertical: boolean,
  format: ImageFormat,
): string {
  const parts = [`rot${rotation}`];
  if (flipHorizontal) parts.push('fliph');
  if (flipVertical) parts.push('flipv');
  return `${safeFileStem(originalName)}-${parts.join('-')}.${extensionForImageFormat(format)}`;
}

/**
 * Decode one local raster, redraw it on a fresh canvas rotated clockwise and
 * then flipped in output space, and encode a real Blob in the target format.
 */
export async function rotateImageFile(
  file: File,
  options: RotateOptions,
): Promise<RotateResult> {
  const check = validateRasterFile(file);
  if (check === 'type') throw new RotateError('type');
  if (check === 'size') {
    throw new RotateError('size', `Image exceeds the ${MAX_RASTER_BYTES}-byte limit.`);
  }
  if (!detectImageFormat(file)) throw new RotateError('type');
  const resolved = resolveRotateOptions(options);

  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    throw mapImageError(error, 'decode');
  }

  try {
    const { width, height } = rotatedDimensions(
      decoded.width,
      decoded.height,
      resolved.rotation,
    );
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { alpha: resolved.format !== 'jpeg' });
    if (!context) throw new RotateError('encode', 'Canvas 2D is not available.');
    if (resolved.format === 'jpeg') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
    }
    context.translate(width / 2, height / 2);
    context.scale(resolved.flipHorizontal ? -1 : 1, resolved.flipVertical ? -1 : 1);
    context.rotate((resolved.rotation * Math.PI) / 180);
    context.drawImage(
      decoded.source,
      -decoded.width / 2,
      -decoded.height / 2,
      decoded.width,
      decoded.height,
    );

    const blob = await encodeCanvasToBlob(canvas, resolved.format, resolved.quality);
    if (blob.size === 0) throw new RotateError('empty');
    return {
      blob,
      filename: rotateFilename(
        file.name,
        resolved.rotation,
        resolved.flipHorizontal,
        resolved.flipVertical,
        resolved.format,
      ),
      format: resolved.format,
      width,
      height,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      originalBytes: file.size,
      outputBytes: blob.size,
      rotation: resolved.rotation,
      flipHorizontal: resolved.flipHorizontal,
      flipVertical: resolved.flipVertical,
    };
  } catch (error) {
    throw mapImageError(error, 'encode');
  } finally {
    decoded.release();
  }
}
