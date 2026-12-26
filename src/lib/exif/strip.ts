import {
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  ImageError,
  safeFileStem,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';
import { detectImageFormat } from '@/lib/image/format';

export const STRIP_QUALITY = 92;

export type StripErrorCode = 'type' | 'size' | 'decode' | 'format' | 'encode' | 'read' | 'empty';

export class StripError extends Error {
  readonly code: StripErrorCode;

  constructor(code: StripErrorCode, message?: string) {
    super(message ?? `Metadata removal failed: ${code}`);
    this.name = 'StripError';
    this.code = code;
  }
}

export interface StripResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  originalBytes: number;
  outputBytes: number;
}

export function stripMetadataFilename(originalName: string, format: ImageFormat): string {
  return `${safeFileStem(originalName)}-no-exif.${extensionForImageFormat(format)}`;
}

function mapError(error: unknown): StripError {
  if (error instanceof StripError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new StripError('decode');
    if (error.code === 'format') return new StripError('format');
    if (error.code === 'read') return new StripError('read');
    return new StripError('encode');
  }
  if (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotReadableError'
  ) {
    return new StripError('read');
  }
  return new StripError('encode');
}

/**
 * Strip EXIF/GPS and other embedded metadata by redrawing the decoded pixels on
 * a fresh canvas and re-encoding in the source format. The input file is never
 * mutated and the original visible dimensions/orientation are kept.
 */
export async function stripImageMetadata(file: File): Promise<StripResult> {
  const check = validateRasterFile(file);
  if (check === 'type') throw new StripError('type');
  if (check === 'size') throw new StripError('size');
  const format = detectImageFormat(file);
  if (!format) throw new StripError('type');
  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    throw mapError(error);
  }
  try {
    const { width, height } = decoded;
    const canvas = drawRaster(decoded, {
      targetWidth: width,
      targetHeight: height,
      format,
    });
    const blob = await encodeCanvasToBlob(canvas, format, STRIP_QUALITY);
    if (blob.size === 0) throw new StripError('empty');
    return {
      blob,
      filename: stripMetadataFilename(file.name, format),
      format,
      width,
      height,
      originalBytes: file.size,
      outputBytes: blob.size,
    };
  } catch (error) {
    throw mapError(error);
  } finally {
    decoded.release();
  }
}
