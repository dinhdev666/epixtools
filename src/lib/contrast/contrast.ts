import type { Rgb } from '@/lib/color/color';

export interface ContrastEvaluation {
  ratio: number;
  normal: { aa: boolean; aaa: boolean };
  large: { aa: boolean; aaa: boolean };
}

function assertRgb(rgb: Rgb): void {
  for (const channel of [rgb.r, rgb.g, rgb.b]) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError('RGB channels must be whole numbers from 0 to 255.');
    }
  }
}

function linearChannel(channel: number): number {
  const srgb = channel / 255;
  return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

/** WCAG 2.x relative luminance for opaque sRGB channels. */
export function relativeLuminance(rgb: Rgb): number {
  assertRgb(rgb);
  return (
    0.2126 * linearChannel(rgb.r) +
    0.7152 * linearChannel(rgb.g) +
    0.0722 * linearChannel(rgb.b)
  );
}

export function contrastRatio(foreground: Rgb, background: Rgb): number {
  const a = relativeLuminance(foreground);
  const b = relativeLuminance(background);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

export function evaluateContrast(foreground: Rgb, background: Rgb): ContrastEvaluation {
  const ratio = contrastRatio(foreground, background);
  return {
    ratio,
    normal: { aa: ratio >= 4.5, aaa: ratio >= 7 },
    large: { aa: ratio >= 3, aaa: ratio >= 4.5 },
  };
}

/** Truncate to two decimals for display so failing ratios never round up to a threshold. */
export function truncateContrastRatio(ratio: number): number {
  if (!Number.isFinite(ratio) || ratio <= 0) return 0;
  return Math.floor((ratio + 1e-9) * 100) / 100;
}

function mixRgb(from: Rgb, to: Rgb, amount: number): Rgb {
  return {
    r: Math.round(from.r + (to.r - from.r) * amount),
    g: Math.round(from.g + (to.g - from.g) * amount),
    b: Math.round(from.b + (to.b - from.b) * amount),
  };
}

function distance(a: Rgb, b: Rgb): number {
  return Math.hypot(a.r - b.r, a.g - b.g, a.b - b.b);
}

/**
 * Find the closest color to `foreground` along a straight sRGB blend toward
 * black or white that reaches `target` contrast against the fixed background.
 */
export function suggestAccessibleColor(
  foreground: Rgb,
  background: Rgb,
  target = 4.5,
): Rgb | null {
  assertRgb(foreground);
  assertRgb(background);
  if (!Number.isFinite(target) || target <= 1 || target > 21) {
    throw new RangeError('Contrast target must be greater than 1 and at most 21.');
  }
  if (contrastRatio(foreground, background) >= target) return foreground;

  let best: Rgb | null = null;
  for (const endpoint of [{ r: 0, g: 0, b: 0 }, { r: 255, g: 255, b: 255 }]) {
    if (contrastRatio(endpoint, background) < target) continue;
    let low = 0;
    let high = 1;
    for (let step = 0; step < 24; step += 1) {
      const middle = (low + high) / 2;
      if (contrastRatio(mixRgb(foreground, endpoint, middle), background) >= target) {
        high = middle;
      } else {
        low = middle;
      }
    }
    let candidate = mixRgb(foreground, endpoint, high);
    // Rounding can land a hair below target; step toward the endpoint until it passes.
    let guard = 0;
    while (contrastRatio(candidate, background) < target && high < 1 && guard < 16) {
      high = Math.min(1, high + 1 / 1024);
      candidate = mixRgb(foreground, endpoint, high);
      guard += 1;
    }
    if (contrastRatio(candidate, background) < target) continue;
    if (!best || distance(foreground, candidate) < distance(foreground, best)) best = candidate;
  }
  return best;
}
