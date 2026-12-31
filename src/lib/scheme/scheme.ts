import { hslToRgb, parseHex, rgbToHex, rgbToHsl } from '@/lib/color/color';

export type SchemeKind =
  | 'complementary'
  | 'analogous'
  | 'triadic'
  | 'splitComplementary'
  | 'monochromatic';

export type SchemeErrorCode = 'color' | 'kind';

const SCHEME_ERROR_MESSAGES: Record<SchemeErrorCode, string> = {
  color: 'Colors must be opaque 3-digit or 6-digit HEX values.',
  kind: 'Unsupported color scheme kind.',
};

export class SchemeError extends Error {
  readonly code: SchemeErrorCode;

  constructor(code: SchemeErrorCode, message?: string) {
    super(message ?? SCHEME_ERROR_MESSAGES[code]);
    this.name = 'SchemeError';
    this.code = code;
  }
}

export const SCHEME_KINDS: readonly SchemeKind[] = [
  'complementary',
  'analogous',
  'triadic',
  'splitComplementary',
  'monochromatic',
];

export const SCHEME_SIZE = 5;
export const DEFAULT_SCHEME_BASE = '#2A9D8F';
export const DEFAULT_SCHEME_KIND: SchemeKind = 'analogous';

interface SchemeStep {
  hueOffset: number;
  lightnessDelta: number;
}

/** Five-step recipes: hue rotation in degrees and lightness delta in percentage points. */
const SCHEME_RECIPES: Record<SchemeKind, readonly SchemeStep[]> = {
  complementary: [
    { hueOffset: 0, lightnessDelta: 0 },
    { hueOffset: 0, lightnessDelta: 18 },
    { hueOffset: 0, lightnessDelta: -18 },
    { hueOffset: 180, lightnessDelta: 0 },
    { hueOffset: 180, lightnessDelta: 18 },
  ],
  analogous: [
    { hueOffset: -60, lightnessDelta: 0 },
    { hueOffset: -30, lightnessDelta: 0 },
    { hueOffset: 0, lightnessDelta: 0 },
    { hueOffset: 30, lightnessDelta: 0 },
    { hueOffset: 60, lightnessDelta: 0 },
  ],
  triadic: [
    { hueOffset: 0, lightnessDelta: 0 },
    { hueOffset: 120, lightnessDelta: 0 },
    { hueOffset: 240, lightnessDelta: 0 },
    { hueOffset: 0, lightnessDelta: 18 },
    { hueOffset: 0, lightnessDelta: -18 },
  ],
  splitComplementary: [
    { hueOffset: 0, lightnessDelta: 0 },
    { hueOffset: 150, lightnessDelta: 0 },
    { hueOffset: 210, lightnessDelta: 0 },
    { hueOffset: 0, lightnessDelta: 18 },
    { hueOffset: 0, lightnessDelta: -18 },
  ],
  monochromatic: [
    { hueOffset: 0, lightnessDelta: -30 },
    { hueOffset: 0, lightnessDelta: -15 },
    { hueOffset: 0, lightnessDelta: 0 },
    { hueOffset: 0, lightnessDelta: 15 },
    { hueOffset: 0, lightnessDelta: 30 },
  ],
};

function normalizeColor(color: string): string {
  if (typeof color !== 'string') throw new SchemeError('color');
  const rgb = parseHex(color);
  if (!rgb) throw new SchemeError('color');
  return rgbToHex(rgb);
}

/** Accepts any opaque HEX color and returns its canonical uppercase 6-digit form. */
export function normalizeBaseColor(input: string): string {
  return normalizeColor(input);
}

/** Generates five harmonious HEX swatches from a base color. Pure and deterministic. */
export function generateScheme(base: string, kind: SchemeKind): string[] {
  const recipe = SCHEME_RECIPES[kind];
  if (!recipe) throw new SchemeError('kind');
  const baseHex = normalizeColor(base);
  const hsl = rgbToHsl(parseHex(baseHex)!);
  return recipe.map(({ hueOffset, lightnessDelta }) => {
    // Keep the untouched base swatch byte-for-byte exact instead of round-tripping through HSL.
    if (hueOffset === 0 && lightnessDelta === 0) return baseHex;
    return rgbToHex(
      hslToRgb({
        h: hsl.h + hueOffset,
        s: hsl.s,
        l: Math.min(100, Math.max(0, hsl.l + lightnessDelta)),
      }),
    );
  });
}

/** Builds a `:root` CSS variables block for a five-color palette. */
export function buildSchemeCss(colors: readonly string[]): string {
  if (!Array.isArray(colors) || colors.length !== SCHEME_SIZE) throw new SchemeError('color');
  const lines = colors.map((color, index) => `  --scheme-${index + 1}: ${normalizeColor(color)};`);
  return [':root {', ...lines, '}'].join('\n');
}
