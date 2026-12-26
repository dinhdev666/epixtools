export interface Rgb {
  r: number;
  g: number;
  b: number;
}

export interface Hsl {
  h: number;
  s: number;
  l: number;
}

export type ColorInputFormat = 'hex' | 'rgb' | 'hsl';

export interface ParsedColor {
  format: ColorInputFormat;
  rgb: Rgb;
  hsl: Hsl;
  hex: string;
  rgbCss: string;
  hslCss: string;
}

function assertRgb(rgb: Rgb): void {
  for (const channel of [rgb.r, rgb.g, rgb.b]) {
    if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
      throw new RangeError('RGB channels must be whole numbers from 0 to 255.');
    }
  }
}

function normalizeHue(h: number): number {
  if (!Number.isFinite(h)) throw new RangeError('Hue must be a finite number.');
  const wrapped = ((h % 360) + 360) % 360;
  return wrapped === 360 ? 0 : wrapped;
}

function roundHue(h: number): number {
  return Math.round(normalizeHue(h)) % 360;
}

function clampPercent(value: number): number {
  if (!Number.isFinite(value)) throw new RangeError('Saturation and lightness must be finite.');
  return Math.min(100, Math.max(0, value));
}

export function rgbToHex(rgb: Rgb): string {
  assertRgb(rgb);
  return `#${[rgb.r, rgb.g, rgb.b]
    .map((channel) => channel.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()}`;
}

export function parseHex(input: string): Rgb | null {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!match) return null;
  const digits = match[1]!;
  const full =
    digits.length === 3
      ? digits
          .split('')
          .map((digit) => digit + digit)
          .join('')
      : digits;
  return {
    r: Number.parseInt(full.slice(0, 2), 16),
    g: Number.parseInt(full.slice(2, 4), 16),
    b: Number.parseInt(full.slice(4, 6), 16),
  };
}

export function hexToRgb(input: string): Rgb {
  const rgb = parseHex(input);
  if (!rgb) throw new RangeError('Invalid HEX color.');
  return rgb;
}

function functionArguments(input: string, name: 'rgb' | 'hsl'): string[] | null {
  const match = new RegExp(`^${name}\\(\\s*([^)]*)\\s*\\)$`, 'i').exec(input.trim());
  if (!match) return null;
  const body = match[1]!.trim();
  if (!body) return null;
  const parts = body.includes(',')
    ? body.split(',').map((part) => part.trim())
    : body.split(/\s+/);
  if (parts.length !== 3 || parts.some((part) => part.length === 0)) return null;
  return parts;
}

export function parseRgb(input: string): Rgb | null {
  const parts = functionArguments(input, 'rgb');
  if (!parts) return null;
  const channels: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const value = Number(part);
    if (!Number.isInteger(value) || value < 0 || value > 255) return null;
    channels.push(value);
  }
  return { r: channels[0]!, g: channels[1]!, b: channels[2]! };
}

export function parseHsl(input: string): Hsl | null {
  const parts = functionArguments(input, 'hsl');
  if (!parts) return null;
  const hueMatch = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))(?:deg)?$/i.exec(parts[0]!);
  if (!hueMatch) return null;
  const h = Number(hueMatch[1]);
  if (!Number.isFinite(h)) return null;
  const percent = (part: string): number | null => {
    const match = /^([+-]?(?:\d+(?:\.\d+)?|\.\d+))%?$/.exec(part);
    if (!match) return null;
    const value = Number(match[1]);
    return Number.isFinite(value) && value >= 0 && value <= 100 ? value : null;
  };
  const s = percent(parts[1]!);
  const l = percent(parts[2]!);
  if (s === null || l === null) return null;
  return { h: roundHue(h), s: Math.round(s), l: Math.round(l) };
}

export function rgbToHsl(rgb: Rgb): Hsl {
  assertRgb(rgb);
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return { h: 0, s: 0, l: Math.round(l * 100) };
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return {
    h: roundHue(h * 60),
    s: Math.round(s * 100),
    l: Math.round(l * 100),
  };
}

export function hslToRgb(hsl: Hsl): Rgb {
  const h = normalizeHue(hsl.h);
  const s = clampPercent(hsl.s) / 100;
  const l = clampPercent(hsl.l) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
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

export function formatRgb(rgb: Rgb): string {
  assertRgb(rgb);
  return `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`;
}

export function formatHsl(hsl: Hsl): string {
  return `hsl(${roundHue(hsl.h)}, ${Math.round(clampPercent(hsl.s))}%, ${Math.round(clampPercent(hsl.l))}%)`;
}

/** Alpha syntaxes are detected separately so the UI can explain why they are rejected. */
export function hasAlphaColor(input: string): boolean {
  const trimmed = input.trim();
  if (
    /^#(?:[0-9a-f]{4}|[0-9a-f]{8})$/i.test(trimmed) ||
    /^rgba\s*\(/i.test(trimmed) ||
    /^hsla\s*\(/i.test(trimmed)
  ) {
    return true;
  }
  const match = /^(?:rgb|hsl)\(\s*([^)]*)\)$/i.exec(trimmed);
  if (!match) return false;
  const body = match[1]!.trim();
  // CSS Color 4 allows a slash before alpha, while comma syntax adds a fourth component.
  return body.includes('/') || (body.includes(',') && body.split(',').length === 4);
}

export function parseColor(input: string): ParsedColor | null {
  const trimmed = input.trim();
  if (!trimmed || hasAlphaColor(trimmed)) return null;
  let format: ColorInputFormat;
  let rgb: Rgb | null;
  let hsl: Hsl | null;
  if (/^#?[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(trimmed)) {
    format = 'hex';
    rgb = parseHex(trimmed);
    hsl = rgb ? rgbToHsl(rgb) : null;
  } else if (/^rgb\s*\(/i.test(trimmed)) {
    format = 'rgb';
    rgb = parseRgb(trimmed);
    hsl = rgb ? rgbToHsl(rgb) : null;
  } else if (/^hsl\s*\(/i.test(trimmed)) {
    format = 'hsl';
    hsl = parseHsl(trimmed);
    rgb = hsl ? hslToRgb(hsl) : null;
  } else {
    return null;
  }
  if (!rgb || !hsl) return null;
  return {
    format,
    rgb,
    hsl,
    hex: rgbToHex(rgb),
    rgbCss: formatRgb(rgb),
    hslCss: formatHsl(hsl),
  };
}
