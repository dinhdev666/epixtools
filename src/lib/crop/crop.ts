import {
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  safeFileStem,
} from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';

/** Axis-aligned crop rectangle in natural image pixels. */
export interface CropRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type CropAspect = 'free' | 'original' | '1:1' | '4:3' | '3:2' | '16:9';

/** Corner handles; the named corner is the one that moves during a resize. */
export type CropHandle = 'nw' | 'ne' | 'sw' | 'se';

export interface CropResult {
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

const MIN_DIMENSION = 1;

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function imageSize(value: number): number {
  return Math.max(MIN_DIMENSION, Math.round(finiteOr(value, MIN_DIMENSION)));
}

function isUsableRatio(ratio: number | null | undefined): ratio is number {
  return typeof ratio === 'number' && Number.isFinite(ratio) && ratio > 0;
}

/** Resolve an aspect preset to a width/height ratio; free returns null. */
export function ratioForAspect(
  aspect: CropAspect,
  imageWidth: number,
  imageHeight: number,
): number | null {
  switch (aspect) {
    case 'free':
      return null;
    case 'original':
      return imageSize(imageWidth) / imageSize(imageHeight);
    case '1:1':
      return 1;
    case '4:3':
      return 4 / 3;
    case '3:2':
      return 3 / 2;
    case '16:9':
      return 16 / 9;
  }
}

/** Largest centered integer rectangle with the given ratio that fits the image. */
export function fitAspectRect(
  imageWidth: number,
  imageHeight: number,
  ratio: number | null,
): CropRect {
  const width = imageSize(imageWidth);
  const height = imageSize(imageHeight);
  if (!isUsableRatio(ratio)) return { x: 0, y: 0, width, height };

  let fittedWidth: number;
  let fittedHeight: number;
  if (width / height > ratio) {
    fittedHeight = height;
    fittedWidth = clamp(Math.round(height * ratio), MIN_DIMENSION, width);
  } else {
    fittedWidth = width;
    fittedHeight = clamp(Math.round(width / ratio), MIN_DIMENSION, height);
  }
  return {
    x: Math.floor((width - fittedWidth) / 2),
    y: Math.floor((height - fittedHeight) / 2),
    width: fittedWidth,
    height: fittedHeight,
  };
}

/** Normalize any rectangle to integer pixels fully inside the image, at least 1×1. */
export function clampCropRect(rect: CropRect, imageWidth: number, imageHeight: number): CropRect {
  const boundsWidth = imageSize(imageWidth);
  const boundsHeight = imageSize(imageHeight);
  const width = clamp(
    Math.round(finiteOr(rect.width, MIN_DIMENSION)),
    MIN_DIMENSION,
    boundsWidth,
  );
  const height = clamp(
    Math.round(finiteOr(rect.height, MIN_DIMENSION)),
    MIN_DIMENSION,
    boundsHeight,
  );
  const x = clamp(Math.round(finiteOr(rect.x, 0)), 0, boundsWidth - width);
  const y = clamp(Math.round(finiteOr(rect.y, 0)), 0, boundsHeight - height);
  return { x, y, width, height };
}

/**
 * Fit integer dimensions with a locked ratio inside an available box.
 * Width drives the result; both dimensions stay at least `minSize` when the box allows it.
 */
function fitRatioDimensions(
  requestedWidth: number,
  ratio: number,
  availableWidth: number,
  availableHeight: number,
  minSize: number,
): { width: number; height: number } {
  const boxWidth = Math.max(MIN_DIMENSION, availableWidth);
  const boxHeight = Math.max(MIN_DIMENSION, availableHeight);
  const maxWidth = Math.min(boxWidth, boxHeight * ratio);
  const minWidth = Math.min(minSize * Math.max(1, ratio), maxWidth);
  const widthFloat = clamp(finiteOr(requestedWidth, minWidth), minWidth, maxWidth);
  let width = clamp(Math.round(widthFloat), MIN_DIMENSION, boxWidth);
  let height = Math.max(MIN_DIMENSION, Math.round(width / ratio));

  // Rounding can push a boundary dimension a fraction past the available box.
  if (height > boxHeight) {
    height = boxHeight;
    width = Math.min(width, Math.max(MIN_DIMENSION, Math.round(height * ratio)));
  }
  if (width > boxWidth) {
    width = boxWidth;
    height = Math.min(boxHeight, Math.max(MIN_DIMENSION, Math.round(width / ratio)));
  }
  if (height < minSize && minSize <= boxHeight) {
    height = minSize;
    width = Math.min(boxWidth, Math.max(MIN_DIMENSION, Math.round(height * ratio)));
  }
  return { width, height };
}

/**
 * Re-fit a rectangle to a locked ratio. The requested width drives the size and the
 * height is derived from it; the named corner stays anchored and the rectangle shrinks
 * proportionally if it would cross the image bounds. A null or invalid ratio just clamps.
 *
 * Callers editing a height field under a locked ratio should pre-scale the width
 * (width ≈ height × ratio) so the new height drives the result.
 */
export function applyCropAspect(
  rect: CropRect,
  ratio: number | null,
  imageWidth: number,
  imageHeight: number,
  anchor: CropHandle = 'se',
): CropRect {
  if (!isUsableRatio(ratio)) return clampCropRect(rect, imageWidth, imageHeight);

  const boundsWidth = imageSize(imageWidth);
  const boundsHeight = imageSize(imageHeight);
  const roundedX = Math.round(finiteOr(rect.x, 0));
  const roundedY = Math.round(finiteOr(rect.y, 0));
  const requestedWidth = Math.max(MIN_DIMENSION, Math.round(finiteOr(rect.width, MIN_DIMENSION)));
  const requestedHeight = Math.max(MIN_DIMENSION, Math.round(finiteOr(rect.height, MIN_DIMENSION)));

  let anchorX = 0;
  let anchorY = 0;
  let availableWidth = boundsWidth;
  let availableHeight = boundsHeight;
  switch (anchor) {
    case 'se':
      anchorX = clamp(roundedX, 0, boundsWidth - 1);
      anchorY = clamp(roundedY, 0, boundsHeight - 1);
      availableWidth = boundsWidth - anchorX;
      availableHeight = boundsHeight - anchorY;
      break;
    case 'nw':
      anchorX = clamp(roundedX + requestedWidth, 1, boundsWidth);
      anchorY = clamp(roundedY + requestedHeight, 1, boundsHeight);
      availableWidth = anchorX;
      availableHeight = anchorY;
      break;
    case 'ne':
      anchorX = clamp(roundedX, 0, boundsWidth - 1);
      anchorY = clamp(roundedY + requestedHeight, 1, boundsHeight);
      availableWidth = boundsWidth - anchorX;
      availableHeight = anchorY;
      break;
    case 'sw':
      anchorX = clamp(roundedX + requestedWidth, 1, boundsWidth);
      anchorY = clamp(roundedY, 0, boundsHeight - 1);
      availableWidth = anchorX;
      availableHeight = boundsHeight - anchorY;
      break;
  }

  const { width, height } = fitRatioDimensions(
    requestedWidth,
    ratio,
    availableWidth,
    availableHeight,
    MIN_DIMENSION,
  );

  switch (anchor) {
    case 'se':
      return { x: anchorX, y: anchorY, width, height };
    case 'nw':
      return { x: anchorX - width, y: anchorY - height, width, height };
    case 'ne':
      return { x: anchorX, y: anchorY - height, width, height };
    case 'sw':
      return { x: anchorX - width, y: anchorY, width, height };
  }
}

/** Translate a rectangle by a pixel delta, stopping at the image bounds without resizing. */
export function moveCropRect(
  rect: CropRect,
  dx: number,
  dy: number,
  imageWidth: number,
  imageHeight: number,
): CropRect {
  const boundsWidth = imageSize(imageWidth);
  const boundsHeight = imageSize(imageHeight);
  const base = clampCropRect(rect, boundsWidth, boundsHeight);
  const stepX = finiteOr(dx, 0);
  const stepY = finiteOr(dy, 0);
  return {
    x: clamp(Math.round(base.x + stepX), 0, boundsWidth - base.width),
    y: clamp(Math.round(base.y + stepY), 0, boundsHeight - base.height),
    width: base.width,
    height: base.height,
  };
}

/** Grow an undersized rectangle to the minimum size, keeping the corner opposite `handle` fixed when possible. */
function growEdgesToMinimum(
  left: number,
  top: number,
  right: number,
  bottom: number,
  handle: CropHandle,
  minWidth: number,
  minHeight: number,
  boundsWidth: number,
  boundsHeight: number,
): { left: number; top: number; right: number; bottom: number } {
  let nextLeft = left;
  let nextTop = top;
  let nextRight = right;
  let nextBottom = bottom;
  if (nextRight - nextLeft < minWidth) {
    if (handle === 'se' || handle === 'ne') {
      // Left edge fixed: grow to the right, then slide back inside the image if needed.
      nextRight = Math.min(boundsWidth, nextLeft + minWidth);
      nextLeft = Math.max(0, nextRight - minWidth);
    } else {
      // Right edge fixed: grow to the left, then slide forward inside the image if needed.
      nextLeft = Math.max(0, nextRight - minWidth);
      nextRight = Math.min(boundsWidth, nextLeft + minWidth);
    }
  }
  if (nextBottom - nextTop < minHeight) {
    if (handle === 'se' || handle === 'sw') {
      // Top edge fixed: grow downward, then slide up inside the image if needed.
      nextBottom = Math.min(boundsHeight, nextTop + minHeight);
      nextTop = Math.max(0, nextBottom - minHeight);
    } else {
      // Bottom edge fixed: grow upward, then slide down inside the image if needed.
      nextTop = Math.max(0, nextBottom - minHeight);
      nextBottom = Math.min(boundsHeight, nextTop + minHeight);
    }
  }
  return { left: nextLeft, top: nextTop, right: nextRight, bottom: nextBottom };
}

/**
 * Resize a rectangle from one corner. The opposite corner stays fixed, edges never
 * cross, the result stays inside the image, and a locked ratio is preserved using
 * whichever pointer axis moved more. All outputs are integer pixels ≥ minSize.
 */
export function resizeCropRect(
  rect: CropRect,
  handle: CropHandle,
  dx: number,
  dy: number,
  imageWidth: number,
  imageHeight: number,
  ratio: number | null,
  minSize = 1,
): CropRect {
  const boundsWidth = imageSize(imageWidth);
  const boundsHeight = imageSize(imageHeight);
  const base = clampCropRect(rect, boundsWidth, boundsHeight);
  const stepX = finiteOr(dx, 0);
  const stepY = finiteOr(dy, 0);
  const requestedMin = Math.max(
    MIN_DIMENSION,
    Math.ceil(finiteOr(minSize, MIN_DIMENSION)),
  );

  if (!isUsableRatio(ratio)) {
    const minWidth = Math.min(requestedMin, boundsWidth);
    const minHeight = Math.min(requestedMin, boundsHeight);
    const stepXInt = Math.round(stepX);
    const stepYInt = Math.round(stepY);
    const grown = growEdgesToMinimum(
      base.x,
      base.y,
      base.x + base.width,
      base.y + base.height,
      handle,
      minWidth,
      minHeight,
      boundsWidth,
      boundsHeight,
    );
    let left = grown.left;
    let top = grown.top;
    let right = grown.right;
    let bottom = grown.bottom;
    switch (handle) {
      case 'nw':
        left = clamp(base.x + stepXInt, 0, right - minWidth);
        top = clamp(base.y + stepYInt, 0, bottom - minHeight);
        break;
      case 'ne':
        right = clamp(right + stepXInt, left + minWidth, boundsWidth);
        top = clamp(top + stepYInt, 0, bottom - minHeight);
        break;
      case 'sw':
        left = clamp(left + stepXInt, 0, right - minWidth);
        bottom = clamp(bottom + stepYInt, top + minHeight, boundsHeight);
        break;
      case 'se':
        right = clamp(right + stepXInt, left + minWidth, boundsWidth);
        bottom = clamp(bottom + stepYInt, top + minHeight, boundsHeight);
        break;
    }
    return { x: left, y: top, width: right - left, height: bottom - top };
  }

  // The smallest ratio-consistent rectangle the image can hold at this minimum size.
  const effectiveMin = Math.min(requestedMin, boundsWidth, boundsHeight);
  const floor = fitRatioDimensions(1, ratio, boundsWidth, boundsHeight, effectiveMin);
  const grown = growEdgesToMinimum(
    base.x,
    base.y,
    base.x + base.width,
    base.y + base.height,
    handle,
    floor.width,
    floor.height,
    boundsWidth,
    boundsHeight,
  );
  const baseWidth = grown.right - grown.left;
  const baseHeight = grown.bottom - grown.top;

  let anchorX = 0;
  let anchorY = 0;
  let availableWidth = boundsWidth;
  let availableHeight = boundsHeight;
  let widthSign = 1;
  let heightSign = 1;
  switch (handle) {
    case 'se':
      anchorX = grown.left;
      anchorY = grown.top;
      availableWidth = boundsWidth - anchorX;
      availableHeight = boundsHeight - anchorY;
      break;
    case 'sw':
      anchorX = grown.right;
      anchorY = grown.top;
      availableWidth = anchorX;
      availableHeight = boundsHeight - anchorY;
      widthSign = -1;
      break;
    case 'ne':
      anchorX = grown.left;
      anchorY = grown.bottom;
      availableWidth = boundsWidth - anchorX;
      availableHeight = anchorY;
      heightSign = -1;
      break;
    case 'nw':
      anchorX = grown.right;
      anchorY = grown.bottom;
      availableWidth = anchorX;
      availableHeight = anchorY;
      widthSign = -1;
      heightSign = -1;
      break;
  }

  const rawWidth =
    Math.abs(stepX) >= Math.abs(stepY)
      ? baseWidth + widthSign * stepX
      : (baseHeight + heightSign * stepY) * ratio;
  const { width, height } = fitRatioDimensions(
    rawWidth,
    ratio,
    availableWidth,
    availableHeight,
    effectiveMin,
  );

  let x: number;
  let y: number;
  switch (handle) {
    case 'se':
      x = anchorX;
      y = anchorY;
      break;
    case 'sw':
      x = anchorX - width;
      y = anchorY;
      break;
    case 'ne':
      x = anchorX;
      y = anchorY - height;
      break;
    case 'nw':
      x = anchorX - width;
      y = anchorY - height;
      break;
  }
  return clampCropRect({ x, y, width, height }, boundsWidth, boundsHeight);
}

/** Build the download name for a cropped image, sanitizing the original stem. */
export function cropFilename(
  originalName: string,
  width: number,
  height: number,
  format: ImageFormat,
): string {
  const stem = safeFileStem(originalName);
  const outputWidth = Math.max(MIN_DIMENSION, Math.round(finiteOr(width, MIN_DIMENSION)));
  const outputHeight = Math.max(MIN_DIMENSION, Math.round(finiteOr(height, MIN_DIMENSION)));
  return `${stem}-cropped-${outputWidth}x${outputHeight}.${extensionForImageFormat(format)}`;
}

/**
 * Decode the file, clamp the requested rectangle to the decoded bounds, draw that
 * source region at 1:1 pixels, encode it, and always release the decoded image.
 */
export async function cropImageFile(
  file: File,
  rect: CropRect,
  format: ImageFormat,
  quality: number,
): Promise<CropResult> {
  const decoded = await decodeImageFile(file);
  try {
    const safeRect = clampCropRect(rect, decoded.width, decoded.height);
    const canvas = drawRaster(decoded, {
      targetWidth: safeRect.width,
      targetHeight: safeRect.height,
      format,
      sourceRect: safeRect,
    });
    const blob = await encodeCanvasToBlob(canvas, format, quality);
    return {
      blob,
      filename: cropFilename(file.name, safeRect.width, safeRect.height, format),
      format,
      width: safeRect.width,
      height: safeRect.height,
      originalWidth: decoded.width,
      originalHeight: decoded.height,
      originalBytes: file.size,
      outputBytes: blob.size,
    };
  } finally {
    decoded.release();
  }
}
