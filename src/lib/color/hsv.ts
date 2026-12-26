import type { Rgb } from './color';

export interface Hsv {
  /** Hue in degrees, 0–360. */
  h: number;
  /** Saturation percentage, 0–100. */
  s: number;
  /** Brightness value percentage, 0–100. */
  v: number;
}

function assertRgb(rgb: Rgb): void {
  for (const channel of [rgb.r, rgb.g, rgb.b]) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError('RGB channels must be whole numbers from 0 to 255.');
    }
  }
}

function normalizeHue(h: number): number {
  if (!Number.isFinite(h)) throw new RangeError('Hue must be finite.');
  const wrapped = ((h % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Saturation and value must be finite.');
  return Math.min(100, Math.max(0, value));
}

export function rgbToHsv(rgb: Rgb): Hsv {
  assertRgb(rgb);
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return {
    h,
    s: max === 0 ? 0 : (delta / max) * 100,
    v: max * 100,
  };
}

export function hsvToRgb(hsv: Hsv): Rgb {
  const h = normalizeHue(hsv.h);
  const s = clampPercent(hsv.s) / 100;
  const v = clampPercent(hsv.v) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let rPrime: number;
  let gPrime: number;
  let bPrime: number;
  if (h < 60) [rPrime, gPrime, bPrime] = [c, x, 0];
  else if (h < 120) [rPrime, gPrime, bPrime] = [x, c, 0];
  else if (h < 180) [rPrime, gPrime, bPrime] = [0, c, x];
  else if (h < 240) [rPrime, gPrime, bPrime] = [0, x, c];
  else if (h < 300) [rPrime, gPrime, bPrime] = [x, 0, c];
  else [rPrime, gPrime, bPrime] = [c, 0, x];
  return {
    r: Math.round((rPrime + m) * 255),
    g: Math.round((gPrime + m) * 255),
    b: Math.round((bPrime + m) * 255),
  };
}
