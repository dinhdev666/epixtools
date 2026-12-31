import { detectImageFormat } from '@/lib/image/format';
import {
  ImageError,
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  safeFileStem,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';

export type BlurMode = 'blur' | 'pixelate';

export const BLUR_MODES: readonly BlurMode[] = ['blur', 'pixelate'];

export const BLUR_STRENGTH_MIN = 1;
export const BLUR_STRENGTH_MAX = 100;
export const BLUR_STRENGTH_DEFAULT = 40;
export const BLUR_QUALITY_MIN = 40;
export const BLUR_QUALITY_MAX = 100;
export const BLUR_QUALITY_DEFAULT = 90;

export type BlurErrorCode =
  | 'type'
  | 'size'
  | 'invalid'
  | 'region'
  | 'decode'
  | 'encode'
  | 'format'
  | 'read'
  | 'empty';

export class BlurError extends Error {
  readonly code: BlurErrorCode;

  constructor(code: BlurErrorCode, message?: string) {
    super(message ?? `Blur failed: ${code}`);
    this.name = 'BlurError';
    this.code = code;
  }
}

/** Axis-aligned region in natural image pixels. */
export interface BlurRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface BlurSettings {
  region: BlurRegion;
  mode: BlurMode;
  strength: number;
  format: ImageFormat;
  quality?: number;
}

export interface BlurResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  outputBytes: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

export function isBlurMode(value: unknown): value is BlurMode {
  return value === 'blur' || value === 'pixelate';
}

/** Clamp the effect strength to a whole number from 1 to 100. */
export function clampBlurStrength(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return BLUR_STRENGTH_DEFAULT;
  return Math.min(BLUR_STRENGTH_MAX, Math.max(BLUR_STRENGTH_MIN, Math.round(value)));
}

export function clampBlurQuality(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return BLUR_QUALITY_DEFAULT;
  return Math.min(BLUR_QUALITY_MAX, Math.max(BLUR_QUALITY_MIN, Math.round(value)));
}

function imageSize(value: number): number {
  return Math.max(1, Math.round(finiteOr(value, 1)));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Default selection: a centered square covering half of each image side. */
export function defaultBlurRegion(imageWidth: number, imageHeight: number): BlurRegion {
  const width = imageSize(imageWidth);
  const height = imageSize(imageHeight);
  const regionWidth = Math.max(1, Math.round(width / 2));
  const regionHeight = Math.max(1, Math.round(height / 2));
  return {
    x: Math.round((width - regionWidth) / 2),
    y: Math.round((height - regionHeight) / 2),
    width: regionWidth,
    height: regionHeight,
  };
}

/** Clamp any rectangle to whole pixels inside the image, at least 1x1. */
export function clampBlurRegion(
  region: Partial<BlurRegion> | null | undefined,
  imageWidth: number,
  imageHeight: number,
): BlurRegion {
  const boundsWidth = imageSize(imageWidth);
  const boundsHeight = imageSize(imageHeight);
  const source = region ?? {};
  const width = clamp(
    Math.round(finiteOr(source.width ?? boundsWidth, boundsWidth)),
    1,
    boundsWidth,
  );
  const height = clamp(
    Math.round(finiteOr(source.height ?? boundsHeight, boundsHeight)),
    1,
    boundsHeight,
  );
  const x = clamp(Math.round(finiteOr(source.x ?? 0, 0)), 0, boundsWidth - width);
  const y = clamp(Math.round(finiteOr(source.y ?? 0, 0)), 0, boundsHeight - height);
  return { x, y, width, height };
}

/** Build a normalized region from two drag points (any corner order). */
export function regionFromPoints(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  imageWidth: number,
  imageHeight: number,
): BlurRegion {
  const width = imageSize(imageWidth);
  const height = imageSize(imageHeight);
  const x1 = clamp(Math.round(finiteOr(startX, 0)), 0, width);
  const y1 = clamp(Math.round(finiteOr(startY, 0)), 0, height);
  const x2 = clamp(Math.round(finiteOr(endX, 0)), 0, width);
  const y2 = clamp(Math.round(finiteOr(endY, 0)), 0, height);
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  return clampBlurRegion(
    { x: left, y: top, width: Math.max(1, Math.abs(x2 - x1)), height: Math.max(1, Math.abs(y2 - y1)) },
    width,
    height,
  );
}

/** Pixelate block size in pixels derived from region size and strength. */
export function pixelateBlockSize(region: BlurRegion, strength: number): number {
  const shortSide = Math.max(1, Math.min(imageSize(region.width), imageSize(region.height)));
  const level = clampBlurStrength(strength);
  return Math.max(2, Math.round((shortSide * level) / 200));
}

/** Gaussian blur radius in pixels derived from region size and strength. */
export function blurRadius(region: BlurRegion, strength: number): number {
  const shortSide = Math.max(1, Math.min(imageSize(region.width), imageSize(region.height)));
  const level = clampBlurStrength(strength);
  return Math.max(1, Math.round((shortSide * level) / 600));
}

export function blurFilename(originalName: string, format: ImageFormat): string {
  return `${safeFileStem(originalName)}-blurred.${extensionForImageFormat(format)}`;
}

function mapImageError(error: unknown, fallback: 'decode' | 'encode'): BlurError {
  if (error instanceof BlurError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new BlurError('decode');
    if (error.code === 'format') return new BlurError('format');
    if (error.code === 'read') return new BlurError('read');
    return new BlurError('encode');
  }
  return new BlurError(fallback);
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function applyPixelate(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  region: BlurRegion,
  strength: number,
): void {
  const block = pixelateBlockSize(region, strength);
  const smallWidth = Math.max(1, Math.ceil(region.width / block));
  const smallHeight = Math.max(1, Math.ceil(region.height / block));
  const temp = createCanvas(smallWidth, smallHeight);
  const tempCtx = temp.getContext('2d');
  if (!tempCtx) throw new BlurError('encode');
  tempCtx.imageSmoothingEnabled = true;
  tempCtx.imageSmoothingQuality = 'high';
  tempCtx.drawImage(
    source,
    region.x,
    region.y,
    region.width,
    region.height,
    0,
    0,
    smallWidth,
    smallHeight,
  );
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    temp,
    0,
    0,
    smallWidth,
    smallHeight,
    region.x,
    region.y,
    region.width,
    region.height,
  );
  ctx.restore();
}

function applyBlur(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  region: BlurRegion,
  strength: number,
  imageWidth: number,
  imageHeight: number,
): void {
  const radius = blurRadius(region, strength);
  const pad = Math.min(radius * 2, Math.max(0, Math.floor(Math.min(region.width, region.height) / 2)));
  const startX = Math.max(0, region.x - pad);
  const startY = Math.max(0, region.y - pad);
  const endX = Math.min(imageWidth, region.x + region.width + pad);
  const endY = Math.min(imageHeight, region.y + region.height + pad);
  const sourceWidth = Math.max(1, endX - startX);
  const sourceHeight = Math.max(1, endY - startY);
  const temp = createCanvas(sourceWidth, sourceHeight);
  const tempCtx = temp.getContext('2d');
  if (!tempCtx) throw new BlurError('encode');

  const supportsFilter = typeof tempCtx.filter === 'string';
  if (supportsFilter) {
    tempCtx.filter = `blur(${radius}px)`;
    tempCtx.drawImage(
      source,
      startX,
      startY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      sourceWidth,
      sourceHeight,
    );
  } else {
    const factor = Math.max(2, Math.min(radius, Math.max(2, Math.round(Math.min(sourceWidth, sourceHeight) / 2))));
    const smallWidth = Math.max(1, Math.round(sourceWidth / factor));
    const smallHeight = Math.max(1, Math.round(sourceHeight / factor));
    const small = createCanvas(smallWidth, smallHeight);
    const smallCtx = small.getContext('2d');
    if (!smallCtx) throw new BlurError('encode');
    smallCtx.imageSmoothingEnabled = true;
    smallCtx.imageSmoothingQuality = 'high';
    smallCtx.drawImage(
      source,
      startX,
      startY,
      sourceWidth,
      sourceHeight,
      0,
      0,
      smallWidth,
      smallHeight,
    );
    tempCtx.imageSmoothingEnabled = true;
    tempCtx.imageSmoothingQuality = 'high';
    tempCtx.drawImage(small, 0, 0, smallWidth, smallHeight, 0, 0, sourceWidth, sourceHeight);
  }

  ctx.save();
  ctx.drawImage(temp, startX, startY, sourceWidth, sourceHeight);
  ctx.restore();
}

/** Decode a local raster, apply the blur or pixelate region, and encode a real Blob. */
export async function blurImageFile(file: File, settings: BlurSettings): Promise<BlurResult> {
  const check = validateRasterFile(file);
  if (check === 'type') throw new BlurError('type');
  if (check === 'size') throw new BlurError('size');
  if (!detectImageFormat(file)) throw new BlurError('type');
  if (!isBlurMode(settings.mode)) throw new BlurError('invalid');
  if (settings.format !== 'png' && settings.format !== 'jpeg') throw new BlurError('format');
  if (
    !settings.region ||
    ![settings.region.x, settings.region.y, settings.region.width, settings.region.height].every(
      (value) => typeof value === 'number' && Number.isFinite(value),
    )
  ) {
    throw new BlurError('region');
  }
  const strength = clampBlurStrength(settings.strength);

  let decoded: DecodedImage | null = null;
  try {
    try {
      decoded = await decodeImageFile(file);
    } catch (error) {
      throw mapImageError(error, 'decode');
    }
    const width = decoded.width;
    const height = decoded.height;
    const region = clampBlurRegion(settings.region, width, height);
    const canvas = drawRaster(decoded, { targetWidth: width, targetHeight: height, format: settings.format });
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new BlurError('encode');

    if (settings.mode === 'pixelate') {
      applyPixelate(ctx, decoded.source, region, strength);
    } else {
      applyBlur(ctx, decoded.source, region, strength, width, height);
    }

    const blob = await encodeCanvasToBlob(canvas, settings.format, clampBlurQuality(settings.quality));
    if (blob.size === 0) throw new BlurError('empty');
    return {
      blob,
      filename: blurFilename(file.name, settings.format),
      format: settings.format,
      width,
      height,
      outputBytes: blob.size,
    };
  } catch (error) {
    throw mapImageError(error, 'encode');
  } finally {
    decoded?.release();
  }
}
