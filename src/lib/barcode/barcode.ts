/**
 * Pure barcode encoding and SVG layout for Code 128 (subset B) and EAN-13.
 * Everything here is deterministic and side-effect free so both the SVG renderer
 * and the canvas PNG exporter share the exact same geometry.
 */

export type BarcodeType = 'code128' | 'ean13';

export type BarcodeErrorCode =
  | 'empty'
  | 'charset'
  | 'length'
  | 'format'
  | 'checksum'
  | 'color'
  | 'size'
  | 'too-large';

export class BarcodeError extends Error {
  readonly code: BarcodeErrorCode;

  constructor(code: BarcodeErrorCode, message: string) {
    super(message);
    this.name = 'BarcodeError';
    this.code = code;
  }
}

export const CODE128_MAX_LENGTH = 64;
export const CODE128_QUIET_ZONE = 10;
export const EAN13_QUIET_ZONE = 11;
export const BARCODE_MIN_CONTRAST = 4.5;
export const BARCODE_DEFAULT_SCALE = 4;
export const BARCODE_DEFAULT_BAR_HEIGHT = 80;
export const BARCODE_MIN_SCALE = 1;
export const BARCODE_MAX_SCALE = 16;
export const BARCODE_MIN_BAR_HEIGHT = 24;
export const BARCODE_MAX_BAR_HEIGHT = 400;
export const BARCODE_MAX_PIXELS = 8192;

/** Code 128 element widths for values 0–106 (106 is the stop pattern). */
export const CODE128_PATTERNS: readonly string[] = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212', '221213',
  '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221', '223211', '221132',
  '221231', '213212', '223112', '312131', '311222', '321122', '321221', '312212', '322112', '322211',
  '212123', '212321', '232121', '111323', '131123', '131321', '112313', '132113', '132311', '211313',
  '231113', '231311', '112133', '112331', '132131', '113123', '113321', '133121', '313121', '211331',
  '231131', '213113', '213311', '213131', '311123', '311321', '331121', '312113', '312311', '332111',
  '314111', '221411', '431111', '111224', '111422', '121124', '121421', '141122', '141221', '112214',
  '112412', '122114', '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111',
  '111242', '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311', '113141',
  '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
];

export const CODE128_START_B = 104;
export const CODE128_STOP = 106;
export const CODE128_MODULUS = 103;

/** EAN-13 left-hand odd (L) parity patterns for digits 0–9. */
export const EAN13_L = [
  '0001101', '0011001', '0010011', '0111101', '0100011',
  '0110001', '0101111', '0111011', '0110111', '0001011',
] as const;

/** EAN-13 left-hand even (G) parity patterns for digits 0–9. */
export const EAN13_G = [
  '0100111', '0110011', '0011011', '0100001', '0011101',
  '0111001', '0000101', '0010001', '0001001', '0010111',
] as const;

/** EAN-13 right-hand (R) patterns for digits 0–9. */
export const EAN13_R = [
  '1110010', '1100110', '1101100', '1000010', '1011100',
  '1001110', '1010000', '1000100', '1001000', '1110100',
] as const;

/** Left-six parity pattern selected by the leading EAN-13 digit. */
export const EAN13_PARITY = [
  'LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG',
  'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL',
] as const;

export const EAN13_GUARD_START = '101';
export const EAN13_GUARD_CENTER = '01010';
export const EAN13_GUARD_END = '101';

export interface BarcodeOptions {
  type: BarcodeType;
  data: string;
  scale?: number;
  barHeight?: number;
  showText?: boolean;
  foreground?: string;
  background?: string;
  quietZone?: number;
}

export interface BarcodeScene {
  type: BarcodeType;
  /** Normalized raw data (13 EAN digits or the original Code 128 payload). */
  data: string;
  /** Text printed under the bars. */
  humanText: string;
  /** One entry per module: 1 = bar, 0 = space. Quiet zones excluded. */
  bits: Uint8Array;
  moduleCount: number;
  quietZone: number;
  scale: number;
  barHeight: number;
  showText: boolean;
  fontSize: number;
  textGap: number;
  paddingY: number;
  foreground: string;
  background: string;
  widthPx: number;
  heightPx: number;
  contrastRatio: number;
  lowContrast: boolean;
}

function fail(code: BarcodeErrorCode, message: string): never {
  throw new BarcodeError(code, message);
}

/** Accept #rgb, #rrggbb or the same without a hash; return lowercase #rrggbb. */
export function normalizeBarcodeColor(input: string): string | null {
  if (typeof input !== 'string') return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!match) return null;
  const raw = match[1]!.toLowerCase();
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((channel) => channel + channel)
          .join('')
      : raw;
  return `#${full}`;
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** WCAG contrast ratio between two normalized hex colors; invalid input yields 1. */
export function barcodeContrast(foreground: string, background: string): number {
  const parse = (hex: string): [number, number, number] | null => {
    const normalized = normalizeBarcodeColor(hex);
    if (!normalized) return null;
    return [
      Number.parseInt(normalized.slice(1, 3), 16),
      Number.parseInt(normalized.slice(3, 5), 16),
      Number.parseInt(normalized.slice(5, 7), 16),
    ];
  };
  const first = parse(foreground);
  const second = parse(background);
  if (!first || !second) return 1;
  const luminance = (rgb: [number, number, number]) =>
    0.2126 * channelLuminance(rgb[0]) +
    0.7152 * channelLuminance(rgb[1]) +
    0.0722 * channelLuminance(rgb[2]);
  const a = luminance(first);
  const b = luminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function patternToBits(pattern: string): number[] {
  const bits: number[] = [];
  for (let index = 0; index < pattern.length; index += 1) {
    const width = Number(pattern[index]);
    const isBar = index % 2 === 0;
    for (let step = 0; step < width; step += 1) bits.push(isBar ? 1 : 0);
  }
  return bits;
}

/** Validate Code 128B payloads: non-empty printable ASCII (32–126), bounded length. */
export function normalizeCode128(input: string): string {
  if (typeof input !== 'string' || input.length === 0) {
    fail('empty', 'Enter data to encode.');
  }
  if (input.length > CODE128_MAX_LENGTH) {
    fail('length', 'Code 128 data is too long.');
  }
  for (let index = 0; index < input.length; index += 1) {
    const code = input.charCodeAt(index);
    if (code < 32 || code > 126) {
      fail('charset', 'Code 128 supports ASCII characters 32 to 126 only.');
    }
  }
  return input;
}

/** Code 128 checksum for an already validated payload. */
export function code128Checksum(input: string): number {
  const data = normalizeCode128(input);
  let sum = CODE128_START_B;
  for (let index = 0; index < data.length; index += 1) {
    sum += (data.charCodeAt(index) - 32) * (index + 1);
  }
  return sum % CODE128_MODULUS;
}

/** Encode a Code 128B payload into a module bit array (quiet zone excluded). */
export function encodeCode128Bits(input: string): Uint8Array {
  const data = normalizeCode128(input);
  const values = [CODE128_START_B];
  for (let index = 0; index < data.length; index += 1) {
    values.push(data.charCodeAt(index) - 32);
  }
  values.push(code128Checksum(data), CODE128_STOP);
  const bits: number[] = [];
  for (const value of values) {
    const pattern = CODE128_PATTERNS[value];
    if (!pattern) fail('charset', 'Unsupported Code 128 value.');
    bits.push(...patternToBits(pattern));
  }
  return Uint8Array.from(bits);
}

/** Compute the EAN-13 check digit from the leading 12 digits. */
export function ean13CheckDigit(twelveDigits: string): number {
  if (typeof twelveDigits !== 'string' || !/^\d{12}$/.test(twelveDigits)) {
    fail('format', 'EAN-13 needs exactly 12 digits to compute the check digit.');
  }
  let sum = 0;
  for (let index = 0; index < 12; index += 1) {
    const digit = Number(twelveDigits[index]);
    sum += index % 2 === 0 ? digit : digit * 3;
  }
  return (10 - (sum % 10)) % 10;
}

export interface Ean13Normalized {
  digits: string;
  checkDigit: number;
  /** True when the input had 12 digits and the check digit was appended. */
  corrected: boolean;
}

/** Accept 12 digits (check digit appended) or 13 digits with a valid check digit. */
export function normalizeEan13(input: string): Ean13Normalized {
  const trimmed = typeof input === 'string' ? input.trim() : '';
  if (trimmed.length === 0) fail('empty', 'Enter an EAN-13 number.');
  if (!/^\d{12,13}$/.test(trimmed)) {
    fail('format', 'EAN-13 needs exactly 12 or 13 digits.');
  }
  const checkDigit = ean13CheckDigit(trimmed.slice(0, 12));
  if (trimmed.length === 12) {
    return { digits: `${trimmed}${checkDigit}`, checkDigit, corrected: true };
  }
  if (Number(trimmed[12]) !== checkDigit) {
    fail('checksum', 'That EAN-13 check digit is wrong.');
  }
  return { digits: trimmed, checkDigit, corrected: false };
}

/** Encode a 13-digit EAN-13 number into a 95-module bit array (guards included). */
export function encodeEan13Bits(input: string): Uint8Array {
  const { digits } = normalizeEan13(input);
  const parity = EAN13_PARITY[Number(digits[0])]!;
  let bitString = EAN13_GUARD_START;
  for (let index = 0; index < 6; index += 1) {
    const digit = Number(digits[index + 1]);
    bitString += parity[index] === 'G' ? EAN13_G[digit] : EAN13_L[digit];
  }
  bitString += EAN13_GUARD_CENTER;
  for (let index = 0; index < 6; index += 1) {
    bitString += EAN13_R[Number(digits[index + 7])];
  }
  bitString += EAN13_GUARD_END;
  return Uint8Array.from(bitString, (char) => (char === '1' ? 1 : 0));
}

/** Build the shared scene (bits, geometry, colors, contrast) for SVG and PNG output. */
export function createBarcodeScene(options: BarcodeOptions): BarcodeScene {
  const type = options.type;
  if (type !== 'code128' && type !== 'ean13') {
    fail('format', 'Unsupported barcode format.');
  }

  let data: string;
  let humanText: string;
  let bits: Uint8Array;
  let defaultQuietZone: number;
  if (type === 'code128') {
    data = normalizeCode128(options.data);
    humanText = data;
    bits = encodeCode128Bits(data);
    defaultQuietZone = CODE128_QUIET_ZONE;
  } else {
    const normalized = normalizeEan13(options.data);
    data = normalized.digits;
    humanText = `${data.slice(0, 1)} ${data.slice(1, 7)} ${data.slice(7)}`;
    bits = encodeEan13Bits(data);
    defaultQuietZone = EAN13_QUIET_ZONE;
  }

  const scale = options.scale ?? BARCODE_DEFAULT_SCALE;
  if (!Number.isInteger(scale) || scale < BARCODE_MIN_SCALE || scale > BARCODE_MAX_SCALE) {
    fail('size', 'Scale must be a whole number between 1 and 16.');
  }
  const barHeight = options.barHeight ?? BARCODE_DEFAULT_BAR_HEIGHT;
  if (
    !Number.isInteger(barHeight) ||
    barHeight < BARCODE_MIN_BAR_HEIGHT ||
    barHeight > BARCODE_MAX_BAR_HEIGHT
  ) {
    fail('size', 'Bar height must be a whole number between 24 and 400.');
  }
  const quietZone = options.quietZone ?? defaultQuietZone;
  if (!Number.isInteger(quietZone) || quietZone < 0 || quietZone > 32) {
    fail('size', 'Quiet zone must be a whole number between 0 and 32.');
  }

  const foreground = normalizeBarcodeColor(options.foreground ?? '#000000');
  const background = normalizeBarcodeColor(options.background ?? '#ffffff');
  if (!foreground || !background) {
    fail('color', 'Barcode colors must be valid hex values.');
  }

  const showText = options.showText ?? true;
  const fontSize = showText ? Math.max(12, Math.round(barHeight * 0.22)) : 0;
  const textGap = showText ? Math.max(2, Math.round(fontSize * 0.35)) : 0;
  const paddingY = Math.max(4, Math.round(barHeight * 0.08));
  const widthPx = (bits.length + quietZone * 2) * scale;
  const heightPx = paddingY * 2 + barHeight + (showText ? textGap + fontSize : 0);
  if (widthPx > BARCODE_MAX_PIXELS || heightPx > BARCODE_MAX_PIXELS) {
    fail('too-large', 'The barcode would be too large to export.');
  }

  const ratio = barcodeContrast(foreground, background);
  return {
    type,
    data,
    humanText,
    bits,
    moduleCount: bits.length,
    quietZone,
    scale,
    barHeight,
    showText,
    fontSize,
    textGap,
    paddingY,
    foreground,
    background,
    widthPx,
    heightPx,
    contrastRatio: ratio,
    lowContrast: ratio < BARCODE_MIN_CONTRAST,
  };
}

export interface BarRun {
  start: number;
  length: number;
}

/** Merge adjacent bar modules into runs for compact SVG and pixel-aligned PNG output. */
export function barRuns(bits: Uint8Array): BarRun[] {
  const runs: BarRun[] = [];
  let start = -1;
  for (let index = 0; index <= bits.length; index += 1) {
    const isBar = index < bits.length && bits[index] === 1;
    if (isBar && start < 0) start = index;
    if (!isBar && start >= 0) {
      runs.push({ start, length: index - start });
      start = -1;
    }
  }
  return runs;
}

/** Render a complete, self-contained SVG document string. */
export function renderBarcodeSvg(options: BarcodeOptions): string {
  const scene = createBarcodeScene(options);
  const {
    bits,
    quietZone,
    scale,
    barHeight,
    paddingY,
    widthPx,
    heightPx,
    foreground,
    background,
    showText,
    fontSize,
    textGap,
    humanText,
    lowContrast,
  } = scene;

  const rects = barRuns(bits).map((run) => {
    const x = (quietZone + run.start) * scale;
    return `<rect x="${x}" y="${paddingY}" width="${run.length * scale}" height="${barHeight}"/>`;
  });

  const text = showText
    ? `<text x="${widthPx / 2}" y="${paddingY + barHeight + textGap + fontSize * 0.8}" fill="${foreground}" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="${fontSize}" font-weight="600" text-anchor="middle" xml:space="preserve">${escapeXml(humanText)}</text>`
    : '';

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${widthPx} ${heightPx}" role="img" aria-label="${escapeXml(humanText)}" data-contrast="${lowContrast ? 'low' : 'ok'}">` +
    `<rect width="${widthPx}" height="${heightPx}" fill="${background}"/>` +
    `<g fill="${foreground}">${rects.join('')}</g>` +
    text +
    '</svg>'
  );
}
