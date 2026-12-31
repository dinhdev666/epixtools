import { parseHex, rgbToHex } from '@/lib/color/color';
import type { Rgb } from '@/lib/color/color';

export type ColorVisionType =
  | 'normal'
  | 'protanopia'
  | 'deuteranopia'
  | 'tritanopia'
  | 'achromatopsia';

export type ColorMatrix = readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
];

export type ColorVisionErrorCode = 'color' | 'type';

const COLOR_VISION_ERROR_MESSAGES: Record<ColorVisionErrorCode, string> = {
  color: 'Colors must be opaque 3-digit or 6-digit HEX values.',
  type: 'Unsupported color vision type.',
};

export class ColorVisionError extends Error {
  readonly code: ColorVisionErrorCode;

  constructor(code: ColorVisionErrorCode, message?: string) {
    super(message ?? COLOR_VISION_ERROR_MESSAGES[code]);
    this.name = 'ColorVisionError';
    this.code = code;
  }
}

export const COLOR_VISION_TYPES: readonly ColorVisionType[] = [
  'normal',
  'protanopia',
  'deuteranopia',
  'tritanopia',
  'achromatopsia',
];

/**
 * Full-severity simulation matrices applied in linear RGB.
 * Protanopia, deuteranopia and tritanopia use the Machado, Oliveira & Fernandes (2009) matrices;
 * achromatopsia uses Rec. 709 luminance weights, which preserves relative brightness.
 */
export const COLOR_VISION_MATRICES: Record<ColorVisionType, ColorMatrix> = {
  normal: [
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ],
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
  achromatopsia: [
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
    [0.2126, 0.7152, 0.0722],
  ],
};

/** Decodes one 0-255 sRGB channel into linear light. */
export function srgbToLinear(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Encodes linear light back into a rounded 0-255 sRGB channel, clamping out-of-range values. */
export function linearToSrgb(value: number): number {
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
  const encoded =
    clamped <= 0.0031308 ? clamped * 12.92 : 1.055 * clamped ** (1 / 2.4) - 0.055;
  return Math.round(encoded * 255);
}

/** Simulates one color vision type for an opaque HEX color and returns the canonical HEX result. */
export function simulateColor(hex: string, type: ColorVisionType): string {
  const matrix = COLOR_VISION_MATRICES[type];
  if (!matrix) throw new ColorVisionError('type');
  const rgb = typeof hex === 'string' ? parseHex(hex) : null;
  if (!rgb) throw new ColorVisionError('color');

  const linear = [srgbToLinear(rgb.r), srgbToLinear(rgb.g), srgbToLinear(rgb.b)] as const;
  const simulated = matrix.map((row) =>
    linearToSrgb(row[0] * linear[0] + row[1] * linear[1] + row[2] * linear[2]),
  );
  const result: Rgb = { r: simulated[0]!, g: simulated[1]!, b: simulated[2]! };
  return rgbToHex(result);
}

/** Simulates every supported vision type, keyed by type, in COLOR_VISION_TYPES order. */
export function simulateAll(hex: string): Record<ColorVisionType, string> {
  const results = {} as Record<ColorVisionType, string>;
  for (const type of COLOR_VISION_TYPES) results[type] = simulateColor(hex, type);
  return results;
}
