import type { ImageFormat } from './io';

const FORMAT_BY_MIME: Record<string, ImageFormat> = {
  'image/jpeg': 'jpeg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const FORMAT_BY_EXTENSION: Record<string, ImageFormat> = {
  jpg: 'jpeg',
  jpeg: 'jpeg',
  png: 'png',
  webp: 'webp',
};

/** Detect a supported raster format from MIME type, falling back to extension when MIME is absent. */
export function detectImageFormat(file: Pick<File, 'name' | 'type'>): ImageFormat | null {
  const type = (file.type || '').toLowerCase().split(';')[0]!.trim();
  if (type) return FORMAT_BY_MIME[type] ?? null;
  const lower = file.name.toLowerCase();
  const lastDot = lower.lastIndexOf('.');
  if (lastDot < 0) return null;
  const extension = lower.slice(lastDot + 1);
  return FORMAT_BY_EXTENSION[extension] ?? null;
}
