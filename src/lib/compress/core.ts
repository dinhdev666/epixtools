import { downloadBlob } from '@/lib/download';
import { computeSavings, clampQuality } from './format';
import { mimeTypeForFormat, outputFilename } from './names';
import { targetDimensions } from './resize';
import { CompressError } from './types';
import type { CompressResult, CompressSettings, OutputFormat } from './types';
import { ZIPPED_IMAGES_FILENAME, buildResultsZip } from './zip';

export {
  DEFAULT_QUALITY,
  QUALITY_MAX,
  QUALITY_MIN,
  formatBytes,
  formatPercent,
} from './format';
export { extensionForFormat, mimeTypeForFormat, outputFilename } from './names';
export { targetDimensions } from './resize';
export {
  MAX_FILE_BYTES,
  MAX_IMAGES,
  isAcceptedImage,
  validateIncomingFiles,
} from './validate';
export { ZIPPED_IMAGES_FILENAME, buildResultsZip } from './zip';
export type { ZipEntry } from './zip';
export type {
  CompressErrorCode,
  CompressResult,
  CompressSettings,
  OutputFormat,
} from './types';
export { CompressError };

export const DEFAULT_COMPRESS_SETTINGS: CompressSettings = {
  quality: 82,
  maxWidth: null,
  format: 'webp',
};

export const WIDTH_OPTIONS: ReadonlyArray<number | null> = [null, 1920, 1280, 800, 640];

function inputFormat(file: File): OutputFormat | null {
  const type = file.type.toLowerCase();
  if (type === 'image/jpeg') return 'jpeg';
  if (type === 'image/png') return 'png';
  if (type === 'image/webp') return 'webp';
  const extension = file.name.toLowerCase().split('.').pop();
  if (extension === 'jpg' || extension === 'jpeg') return 'jpeg';
  if (extension === 'png') return 'png';
  if (extension === 'webp') return 'webp';
  return null;
}

interface DecodedImage {
  source: CanvasImageSource;
  width: number;
  height: number;
  release: () => void;
}

async function decodeImage(file: File): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        release: () => bitmap.close(),
      };
    } catch {
      // Fall through to the <img> decoder for browsers with limited createImageBitmap options.
    }
  }
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    throw new CompressError('decode', 'This image could not be decoded.');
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
    throw new CompressError('decode', 'This image could not be decoded.');
  }
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new CompressError('encode', 'The browser could not encode this image.'));
            return;
          }
          if (blob.type.toLowerCase() !== mimeType) {
            reject(
              new CompressError(
                'format',
                `The browser could not create ${mimeType} output.`,
              ),
            );
            return;
          }
          resolve(blob);
        },
        mimeType,
        mimeType === 'image/png' ? undefined : quality / 100,
      );
    } catch {
      reject(new CompressError('encode', 'The browser could not encode this image.'));
    }
  });
}

/**
 * Decode, resize, and re-encode one image in the browser.
 * Same-format outputs that would grow are replaced by the original bytes.
 */
export async function compressImage(
  file: File,
  settings: CompressSettings,
): Promise<CompressResult> {
  const format = settings.format;
  const mimeType = mimeTypeForFormat(format);
  const quality = clampQuality(settings.quality);
  const decoded = await decodeImage(file);
  const originalWidth = decoded.width;
  const originalHeight = decoded.height;
  const target = targetDimensions(originalWidth, originalHeight, settings.maxWidth);

  let encoded: Blob;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = target.width;
    canvas.height = target.height;
    // Opaque JPEG has no alpha channel; WebP and PNG keep transparency.
    const ctx = canvas.getContext('2d', { alpha: format !== 'jpeg' });
    if (!ctx) throw new CompressError('generic', 'Canvas 2D is not available.');
    if (format === 'jpeg') {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, target.width, target.height);
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(decoded.source, 0, 0, target.width, target.height);
    encoded = await encodeCanvas(canvas, mimeType, quality);
  } catch (error) {
    if (error instanceof CompressError) throw error;
    throw new CompressError('generic', 'The image could not be processed.');
  } finally {
    decoded.release();
  }

  const sameFormat = inputFormat(file) === format;
  const sameSize =
    target.width === originalWidth && target.height === originalHeight;
  const keptOriginal = sameFormat && sameSize && encoded.size >= file.size;
  const outputBlob = keptOriginal ? file : encoded;
  const savings = computeSavings(file.size, outputBlob.size);

  return {
    blob: outputBlob,
    filename: outputFilename(file.name, format),
    format,
    mimeType: keptOriginal && file.type ? file.type : mimeType,
    width: target.width,
    height: target.height,
    originalWidth,
    originalHeight,
    originalBytes: file.size,
    outputBytes: outputBlob.size,
    savedBytes: savings.savedBytes,
    savedRatio: savings.savedRatio,
    savedPercent: savings.savedPercent,
    keptOriginal,
  };
}

export function downloadCompressedImage(result: CompressResult): void {
  downloadBlob(result.blob, result.filename);
}

export async function downloadResultsZip(results: readonly CompressResult[]): Promise<void> {
  const blob = await buildResultsZip(
    results.map((result) => ({ filename: result.filename, blob: result.blob })),
  );
  downloadBlob(blob, ZIPPED_IMAGES_FILENAME);
}
