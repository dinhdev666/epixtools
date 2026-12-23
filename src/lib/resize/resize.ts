import {
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  safeFileStem,
} from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';

export type { ImageFormat } from '@/lib/image/io';

export interface Dimensions {
  width: number;
  height: number;
}

export const MIN_RESIZE = 1;
export const MAX_RESIZE_SIDE = 16384;
export const MAX_RESIZE_PIXELS = 64_000_000;

export interface ResizeResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  originalBytes: number;
  outputBytes: number;
}

export interface ResizeImageOptions {
  width: number;
  height: number;
  format: ImageFormat;
  quality: number;
}

const RANGE_ERROR = 'Resize dimensions must be whole numbers between 1 and 16384 pixels.';
const PIXEL_ERROR = 'Resize output exceeds the 64 megapixel limit.';

/** Round to whole pixels and clamp into the supported side range. */
function clampSide(value: number): number {
  if (Number.isNaN(value) || value === Number.NEGATIVE_INFINITY) return MIN_RESIZE;
  if (value === Number.POSITIVE_INFINITY) return MAX_RESIZE_SIDE;
  return Math.min(MAX_RESIZE_SIDE, Math.max(MIN_RESIZE, Math.round(value)));
}

function positiveOriginal(original: Dimensions): Dimensions {
  return {
    width: Number.isFinite(original.width) && original.width > 0 ? original.width : 1,
    height: Number.isFinite(original.height) && original.height > 0 ? original.height : 1,
  };
}

/**
 * Recompute the partner side from the original aspect ratio while locked.
 * Unlocked, both requested sides are rounded and clamped independently.
 */
export function linkedResize(
  original: Dimensions,
  requested: Dimensions,
  changed: 'width' | 'height',
  lock: boolean,
): Dimensions {
  const width = clampSide(requested.width);
  const height = clampSide(requested.height);
  if (!lock) return { width, height };

  const source = positiveOriginal(original);
  if (changed === 'width') {
    return {
      width,
      height: clampSide(Math.round((width * source.height) / source.width)),
    };
  }
  return {
    width: clampSide(Math.round((height * source.width) / source.height)),
    height,
  };
}

/** Scale both sides of the original by a percentage, rounding and clamping each side. */
export function scaleByPercent(original: Dimensions, percent: number): Dimensions {
  const factor = Number.isFinite(percent) ? percent / 100 : 1;
  const sourceSide = (value: number): number =>
    Number.isFinite(value) ? Math.round(value) : clampSide(value);
  return {
    width: clampSide(sourceSide(original.width) * factor),
    height: clampSide(sourceSide(original.height) * factor),
  };
}

/**
 * Validate whole-pixel output dimensions. Side limits are checked before the
 * pixel budget so callers can distinguish an uneditable field from a huge canvas.
 */
export function validateDimensions(dimensions: Dimensions): 'ok' | 'range' | 'pixels' {
  const { width, height } = dimensions;
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < MIN_RESIZE ||
    height < MIN_RESIZE ||
    width > MAX_RESIZE_SIDE ||
    height > MAX_RESIZE_SIDE
  ) {
    return 'range';
  }
  if (width * height > MAX_RESIZE_PIXELS) return 'pixels';
  return 'ok';
}

/** Build a safe, descriptive download name such as `photo-800x550.webp`. */
export function resizeFilename(
  originalName: string,
  width: number,
  height: number,
  format: ImageFormat,
): string {
  return `${safeFileStem(originalName)}-${width}x${height}.${extensionForImageFormat(format)}`;
}

/**
 * Decode a local raster, draw it at the requested size, and encode it using the
 * shared canvas pipeline. The decoded bitmap or fallback URL is always released.
 */
export async function resizeImageFile(
  file: File,
  options: ResizeImageOptions,
): Promise<ResizeResult> {
  const { width, height, format, quality } = options;
  const validation = validateDimensions({ width, height });
  if (validation === 'range') throw new RangeError(RANGE_ERROR);
  if (validation === 'pixels') throw new RangeError(PIXEL_ERROR);

  const decoded = await decodeImageFile(file);
  try {
    const canvas = drawRaster(decoded, {
      targetWidth: width,
      targetHeight: height,
      format,
    });
    const blob = await encodeCanvasToBlob(canvas, format, quality);
    return {
      blob,
      filename: resizeFilename(file.name, width, height, format),
      format,
      width,
      height,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      originalBytes: file.size,
      outputBytes: blob.size,
    };
  } finally {
    decoded.release();
  }
}
