import jsQR from 'jsqr';
import { ImageError, decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { DecodedImage } from '@/lib/image/io';
import { fitDecodeDimensions } from './geometry';

export { fitDecodeDimensions } from './geometry';
export type { DecodeDimensions } from './geometry';

export type QrScanErrorCode = 'type' | 'size' | 'decode' | 'read' | 'no-qr';

/** Typed failure raised by the local QR image decoder. */
export class QrScanError extends Error {
  readonly code: QrScanErrorCode;

  constructor(code: QrScanErrorCode, message: string) {
    super(message);
    this.name = 'QrScanError';
    this.code = code;
  }
}

const MAX_IMAGE_DECODE_SIDE = 2048;
const MAX_FRAME_DECODE_SIDE = 1024;

function decodeSource(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSide: number,
  reusableCanvas?: HTMLCanvasElement,
): string | null {
  const target = fitDecodeDimensions(width, height, maxSide);
  const canvas = reusableCanvas ?? document.createElement('canvas');
  canvas.width = target.width;
  canvas.height = target.height;

  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new QrScanError('decode', 'Canvas 2D is not available.');

  // Paint an opaque white backdrop first so transparent QR PNGs keep dark modules
  // readable instead of turning transparent pixels into unknown/black values.
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, target.width, target.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(source, 0, 0, target.width, target.height);

  const imageData = context.getImageData(0, 0, target.width, target.height);
  const result = jsQR(imageData.data, imageData.width, imageData.height, {
    inversionAttempts: 'attemptBoth',
  });
  if (result && result.data.length > 0) return result.data;
  return null;
}

/**
 * Decode one local JPG/PNG/WebP image entirely in the browser.
 * Validation, image-decoding, absent-QR, and canvas failures get distinct codes.
 */
export async function decodeQrImageFile(file: File): Promise<string> {
  const validation = validateRasterFile(file);
  if (validation === 'type') {
    throw new QrScanError('type', 'Choose a JPG, PNG, or WebP image.');
  }
  if (validation === 'size') {
    throw new QrScanError('size', 'That image is larger than 25 MB.');
  }

  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    if (error instanceof QrScanError) throw error;
    if (error instanceof ImageError) {
      throw new QrScanError(error.code === 'read' ? 'read' : 'decode', error.message);
    }
    throw new QrScanError('read', 'This file could not be read.');
  }

  try {
    let raw: string | null;
    try {
      raw = decodeSource(decoded.source, decoded.width, decoded.height, MAX_IMAGE_DECODE_SIDE);
    } catch (error) {
      if (error instanceof QrScanError) {
        throw new QrScanError('decode', error.message);
      }
      throw new QrScanError('decode', 'This image could not be decoded.');
    }
    if (raw === null) {
      throw new QrScanError('no-qr', 'No QR code was found in this image.');
    }
    return raw;
  } finally {
    decoded.release();
  }
}

/**
 * Decode one live camera frame with the same white-backdrop draw path as images.
 * Returns null when no QR is visible or the frame has no usable dimensions yet.
 * An optional reusable canvas avoids allocating a new canvas on every frame.
 */
export function decodeQrFromMediaFrame(
  source: CanvasImageSource,
  width: number,
  height: number,
  maxSide = MAX_FRAME_DECODE_SIDE,
  reusableCanvas?: HTMLCanvasElement,
): string | null {
  try {
    return decodeSource(source, width, height, maxSide, reusableCanvas);
  } catch (error) {
    if (error instanceof RangeError) return null;
    if (error instanceof QrScanError) throw error;
    throw new QrScanError('decode', 'This camera frame could not be decoded.');
  }
}
