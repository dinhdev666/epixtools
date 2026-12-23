/**
 * Pure math for the Screen DPI Checker.
 *
 * Browsers expose the device pixel ratio and logical screen geometry, never
 * the physical density of a panel. Everything here that turns those values
 * into PPI or dot pitch is therefore an estimate; only the inputs reported
 * by the browser are measured.
 */

/** CSS reference density: one CSS inch is defined as 96 CSS pixels. */
export const CSS_DPI = 96;

/** ISO/IEC 7810 ID-1 card width in millimetres. */
export const CARD_WIDTH_MM = 85.6;

/** ISO/IEC 7810 ID-1 card height in millimetres. */
export const CARD_HEIGHT_MM = 53.98;

export const MM_PER_INCH = 25.4;

/** On-screen card width bounds, in CSS pixels, for the calibration slider. */
export const CARD_WIDTH_MIN_PX = 160;
export const CARD_WIDTH_MAX_PX = 760;
export const CARD_WIDTH_DEFAULT_PX = 324;

/** Inclusive diagonal range, in inches, accepted by the estimator. */
export const DIAGONAL_MIN_INCHES = 3;
export const DIAGONAL_MAX_INCHES = 200;

/** Placeholder used whenever a value is absent or not computable. */
export const MISSING_VALUE = '—';

export interface ScreenSize {
  width: number;
  height: number;
}

export interface CalibrationResult {
  /** Estimated physical density of one CSS pixel, in CSS pixels per inch. */
  cssPpi: number;
  /** Estimated physical density of one device pixel, in pixels per inch. */
  devicePpi: number;
  /** Estimated distance between neighbouring device pixels, in millimetres. */
  dotPitchMm: number;
}

/**
 * Estimate the device-pixel resolution from a logical screen size and a DPR.
 * Rounds each axis to whole pixels. Non-finite or non-positive inputs collapse
 * to zero so callers never display NaN or Infinity.
 */
export function deviceResolution(screenSize: ScreenSize, dpr: number): ScreenSize {
  if (!Number.isFinite(dpr) || dpr <= 0) return { width: 0, height: 0 };
  const axis = (value: number): number => {
    if (!Number.isFinite(value) || value <= 0) return 0;
    const scaled = Math.round(value * dpr);
    return Number.isFinite(scaled) ? scaled : 0;
  };
  return { width: axis(screenSize.width), height: axis(screenSize.height) };
}

/** True when a diagonal is a finite number of inches within the inclusive 3–200 range. */
export function isValidDiagonal(diagonalInches: number): boolean {
  return (
    Number.isFinite(diagonalInches) &&
    diagonalInches >= DIAGONAL_MIN_INCHES &&
    diagonalInches <= DIAGONAL_MAX_INCHES
  );
}

/**
 * Estimate pixels per inch from a pixel grid and an advertised diagonal.
 * Returns null unless both pixel axes are finite and positive and the diagonal
 * is between 3 and 200 inches inclusive.
 */
export function ppiFromDiagonal(
  widthPx: number,
  heightPx: number,
  diagonalInches: number,
): number | null {
  if (
    !Number.isFinite(widthPx) ||
    !Number.isFinite(heightPx) ||
    widthPx <= 0 ||
    heightPx <= 0 ||
    !isValidDiagonal(diagonalInches)
  ) {
    return null;
  }
  return Math.hypot(widthPx, heightPx) / diagonalInches;
}

/**
 * Millimetres between neighbouring pixels for a positive pixels-per-inch value.
 * Returns null for unusable densities.
 */
export function dotPitchFromPpi(ppi: number): number | null {
  if (!Number.isFinite(ppi) || ppi <= 0) return null;
  return MM_PER_INCH / ppi;
}

/**
 * Estimate physical density by matching an on-screen card of known physical
 * width. The CSS PPI comes from how many CSS pixels the card spans; the device
 * PPI and dot pitch additionally depend on the reported device pixel ratio.
 * Returns null for non-finite or non-positive inputs.
 */
export function calibrationFromCardWidth(
  cardCssPx: number,
  dpr: number,
): CalibrationResult | null {
  if (
    !Number.isFinite(cardCssPx) ||
    cardCssPx <= 0 ||
    !Number.isFinite(dpr) ||
    dpr <= 0
  ) {
    return null;
  }
  const cssPpi = (cardCssPx * MM_PER_INCH) / CARD_WIDTH_MM;
  const devicePpi = cssPpi * dpr;
  const dotPitchMm = MM_PER_INCH / devicePpi;
  return { cssPpi, devicePpi, dotPitchMm };
}

/**
 * Format a density-like number for display with a fixed number of fraction
 * digits. Uses the requested locale, falling back to en-US for unusable tags.
 * Non-finite values render as an em dash.
 */
export function formatDensity(value: number, locale: string, digits = 1): string {
  if (!Number.isFinite(value)) return MISSING_VALUE;
  const fractionDigits = Number.isFinite(digits)
    ? Math.min(20, Math.max(0, Math.trunc(digits)))
    : 1;
  const options: Intl.NumberFormatOptions = {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  };
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return new Intl.NumberFormat('en-US', options).format(value);
  }
}
