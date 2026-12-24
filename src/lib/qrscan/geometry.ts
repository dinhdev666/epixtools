export interface DecodeDimensions {
  width: number;
  height: number;
  scale: number;
}

/**
 * Plan a bounded raster size for QR decoding. Images are never upscaled, the
 * aspect ratio is preserved within rounding, and both sides stay at least 1 px.
 * Throws RangeError for non-positive/non-finite sizes or a max side below 1 px.
 */
export function fitDecodeDimensions(width: number, height: number, maxSide = 2048): DecodeDimensions {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new RangeError('Image dimensions must be positive finite numbers.');
  }
  if (!Number.isFinite(maxSide) || maxSide < 1) {
    throw new RangeError('Maximum decode side must be a finite number of at least 1 pixel.');
  }

  // Flooring the bound keeps rounded integer output at or under a fractional maxSide.
  const cap = Math.floor(maxSide);
  const longest = Math.max(width, height);
  if (longest <= cap) {
    return {
      width: Math.max(1, Math.round(width)),
      height: Math.max(1, Math.round(height)),
      scale: 1,
    };
  }

  const scale = cap / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
    scale,
  };
}
