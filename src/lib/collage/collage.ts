import { parseHex, rgbToHex } from '@/lib/color/color';
import { detectImageFormat } from '@/lib/image/format';
import {
  ImageError,
  decodeImageFile,
  encodeCanvasToBlob,
  extensionForImageFormat,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';

export type CollageColumns = 'auto' | 1 | 2 | 3;

export const COLLAGE_COLUMNS: readonly CollageColumns[] = ['auto', 1, 2, 3];

export const COLLAGE_MIN_IMAGES = 2;
export const COLLAGE_MAX_IMAGES = 9;
export const COLLAGE_CELL_MIN = 128;
export const COLLAGE_CELL_MAX = 1024;
export const COLLAGE_CELL_DEFAULT = 512;
export const COLLAGE_GAP_MIN = 0;
export const COLLAGE_GAP_MAX = 80;
export const COLLAGE_GAP_DEFAULT = 8;
export const COLLAGE_QUALITY_MIN = 40;
export const COLLAGE_QUALITY_MAX = 100;
export const COLLAGE_QUALITY_DEFAULT = 90;
export const COLLAGE_DEFAULT_BACKGROUND = '#FFFFFF';

export type CollageErrorCode =
  | 'count'
  | 'type'
  | 'size'
  | 'invalid'
  | 'decode'
  | 'encode'
  | 'format'
  | 'read'
  | 'empty';

export class CollageError extends Error {
  readonly code: CollageErrorCode;

  constructor(code: CollageErrorCode, message?: string) {
    super(message ?? `Collage failed: ${code}`);
    this.name = 'CollageError';
    this.code = code;
  }
}

export interface CollageOptions {
  columns: CollageColumns;
  cellSize: number;
  gap: number;
  background: string;
  format: ImageFormat;
  quality?: number;
}

export interface CollageCell {
  index: number;
  column: number;
  row: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface CollageLayout {
  columns: number;
  rows: number;
  width: number;
  height: number;
  cells: CollageCell[];
}

export interface CollageResult {
  blob: Blob;
  filename: string;
  width: number;
  height: number;
  columns: number;
  rows: number;
  count: number;
  outputBytes: number;
}

export interface CoverRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clampInt(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function normalizeCollageOptions(input?: Partial<CollageOptions> | null): CollageOptions {
  const source = input ?? {};
  const columns: CollageColumns =
    source.columns === 'auto' || source.columns === 1 || source.columns === 2 || source.columns === 3
      ? source.columns
      : 'auto';
  const parsedBackground =
    typeof source.background === 'string' ? parseHex(source.background) : null;
  const format: ImageFormat = source.format === 'jpeg' ? 'jpeg' : 'png';
  return {
    columns,
    cellSize: clampInt(source.cellSize, COLLAGE_CELL_DEFAULT, COLLAGE_CELL_MIN, COLLAGE_CELL_MAX),
    gap: clampInt(source.gap, COLLAGE_GAP_DEFAULT, COLLAGE_GAP_MIN, COLLAGE_GAP_MAX),
    background: parsedBackground ? rgbToHex(parsedBackground) : COLLAGE_DEFAULT_BACKGROUND,
    format,
    quality: clampInt(source.quality, COLLAGE_QUALITY_DEFAULT, COLLAGE_QUALITY_MIN, COLLAGE_QUALITY_MAX),
  };
}

/** Resolve the column count for a given number of images. Auto picks 1-3 columns close to a square. */
export function resolveCollageColumns(columns: CollageColumns, count: number): number {
  if (columns === 1 || columns === 2 || columns === 3) return columns;
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  return Math.min(3, Math.max(1, Math.ceil(Math.sqrt(safeCount))));
}

/** Lay out square cells in a grid with a uniform gap. */
export function computeCollageLayout(input: {
  count: number;
  columns: CollageColumns;
  cellSize: number;
  gap: number;
}): CollageLayout {
  const count = Math.round(finiteOr(input.count, 0));
  if (count < COLLAGE_MIN_IMAGES || count > COLLAGE_MAX_IMAGES) {
    throw new RangeError(`Collage needs between ${COLLAGE_MIN_IMAGES} and ${COLLAGE_MAX_IMAGES} images.`);
  }
  const columns = resolveCollageColumns(input.columns, count);
  const cellSize = clampInt(input.cellSize, COLLAGE_CELL_DEFAULT, COLLAGE_CELL_MIN, COLLAGE_CELL_MAX);
  const gap = clampInt(input.gap, COLLAGE_GAP_DEFAULT, COLLAGE_GAP_MIN, COLLAGE_GAP_MAX);
  const rows = Math.ceil(count / columns);
  const width = columns * cellSize + (columns - 1) * gap;
  const height = rows * cellSize + (rows - 1) * gap;
  const cells: CollageCell[] = [];
  for (let index = 0; index < count; index += 1) {
    const column = index % columns;
    const row = Math.floor(index / columns);
    cells.push({
      index,
      column,
      row,
      x: column * (cellSize + gap),
      y: row * (cellSize + gap),
      width: cellSize,
      height: cellSize,
    });
  }
  return { columns, rows, width, height, cells };
}

/** Center crop rectangle (a square in practice) that fits the target cell aspect. */
export function coverSourceRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth?: number,
  targetHeight?: number,
): CoverRect {
  const width = Math.max(1, Math.round(finiteOr(sourceWidth, 1)));
  const height = Math.max(1, Math.round(finiteOr(sourceHeight, 1)));
  const targetRatio =
    targetWidth && targetHeight && targetWidth > 0 && targetHeight > 0
      ? targetWidth / targetHeight
      : 1;
  const sourceRatio = width / height;
  if (sourceRatio > targetRatio) {
    const cropWidth = Math.max(1, Math.round(height * targetRatio));
    return { x: Math.floor((width - cropWidth) / 2), y: 0, width: cropWidth, height };
  }
  const cropHeight = Math.max(1, Math.round(width / targetRatio));
  return { x: 0, y: Math.floor((height - cropHeight) / 2), width, height: cropHeight };
}

export function collageFilename(count: number, format: ImageFormat): string {
  const safeCount = Math.max(1, Math.round(finiteOr(count, 1)));
  return `collage-${safeCount}.${extensionForImageFormat(format)}`;
}

function mapImageError(error: unknown, fallback: 'decode' | 'encode'): CollageError {
  if (error instanceof CollageError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new CollageError('decode');
    if (error.code === 'format') return new CollageError('format');
    if (error.code === 'read') return new CollageError('read');
    return new CollageError('encode');
  }
  return new CollageError(fallback);
}

/**
 * Decode each local raster one at a time, center-crop it into its grid cell,
 * and encode a real PNG or JPEG collage Blob.
 */
export async function buildCollage(
  files: readonly File[],
  options?: Partial<CollageOptions> | null,
): Promise<CollageResult> {
  if (files.length < COLLAGE_MIN_IMAGES || files.length > COLLAGE_MAX_IMAGES) {
    throw new CollageError('count');
  }
  for (const file of files) {
    const check = validateRasterFile(file);
    if (check === 'type' || !detectImageFormat(file)) throw new CollageError('type');
    if (check === 'size') throw new CollageError('size');
  }
  const resolved = normalizeCollageOptions(options);
  if (resolved.format !== 'png' && resolved.format !== 'jpeg') throw new CollageError('format');
  const layout = computeCollageLayout({
    count: files.length,
    columns: resolved.columns,
    cellSize: resolved.cellSize,
    gap: resolved.gap,
  });

  const canvas = document.createElement('canvas');
  canvas.width = layout.width;
  canvas.height = layout.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new CollageError('encode');
  ctx.fillStyle = resolved.background;
  ctx.fillRect(0, 0, layout.width, layout.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  for (let index = 0; index < files.length; index += 1) {
    let decoded: DecodedImage | null = null;
    try {
      try {
        decoded = await decodeImageFile(files[index]!);
      } catch (error) {
        throw mapImageError(error, 'decode');
      }
      const cell = layout.cells[index]!;
      const crop = coverSourceRect(decoded.width, decoded.height, cell.width, cell.height);
      ctx.drawImage(
        decoded.source,
        crop.x,
        crop.y,
        crop.width,
        crop.height,
        cell.x,
        cell.y,
        cell.width,
        cell.height,
      );
    } finally {
      decoded?.release();
    }
  }

  const blob = await encodeCanvasToBlob(canvas, resolved.format, resolved.quality);
  if (blob.size === 0) throw new CollageError('empty');
  return {
    blob,
    filename: collageFilename(files.length, resolved.format),
    width: layout.width,
    height: layout.height,
    columns: layout.columns,
    rows: layout.rows,
    count: files.length,
    outputBytes: blob.size,
  };
}
