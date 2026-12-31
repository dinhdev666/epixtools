/** Unicode-aware, dependency-free slug generation. */

export const SLUG_MAX_INPUT = 200_000;
export const SLUG_MIN_LENGTH = 1;
export const SLUG_MAX_LENGTH = 200;
export const SLUG_SEPARATORS = ['-', '_'] as const;
export type SlugSeparator = (typeof SLUG_SEPARATORS)[number];

export interface SlugOptions {
  separator: SlugSeparator;
  lowercase: boolean;
  maxLength: number | null;
}

export const SLUG_DEFAULT_OPTIONS: SlugOptions = {
  separator: '-',
  lowercase: true,
  maxLength: null,
};

export type SlugErrorCode = 'too-large' | 'invalid-separator' | 'invalid-max-length';

export class SlugError extends Error {
  readonly code: SlugErrorCode;

  constructor(code: SlugErrorCode) {
    super(code);
    this.name = 'SlugError';
    this.code = code;
  }
}

/** Letters that NFD does not decompose into ASCII plus a combining mark. */
const TRANSLITERATIONS: Readonly<Record<string, string>> = {
  đ: 'd',
  Đ: 'D',
  ð: 'd',
  Ð: 'D',
  ł: 'l',
  Ł: 'L',
  ø: 'o',
  Ø: 'O',
  æ: 'ae',
  Æ: 'AE',
  œ: 'oe',
  Œ: 'OE',
  ß: 'ss',
  ẞ: 'SS',
  þ: 'th',
  Þ: 'TH',
  ı: 'i',
  ħ: 'h',
  Ħ: 'H',
  ŋ: 'n',
  Ŋ: 'N',
  ŧ: 't',
  Ŧ: 'T',
  ĸ: 'k',
  ſ: 's',
};

function transliterate(value: string): string {
  let output = '';
  for (const char of value) output += TRANSLITERATIONS[char] ?? char;
  return output;
}

/**
 * Convert text into a URL slug: NFD-decompose, strip combining marks, transliterate
 * accented Latin and Vietnamese đ/Đ, optionally lowercase, replace non-alphanumeric
 * runs with the separator, collapse and trim separators, then apply the max length.
 */
export function slugify(input: string, options: Partial<SlugOptions> = {}): string {
  const separator = options.separator ?? SLUG_DEFAULT_OPTIONS.separator;
  if (!(SLUG_SEPARATORS as readonly string[]).includes(separator)) {
    throw new SlugError('invalid-separator');
  }
  const lowercase = options.lowercase ?? SLUG_DEFAULT_OPTIONS.lowercase;
  const maxLength = options.maxLength ?? SLUG_DEFAULT_OPTIONS.maxLength;
  if (
    maxLength !== null &&
    (!Number.isInteger(maxLength) ||
      maxLength < SLUG_MIN_LENGTH ||
      maxLength > SLUG_MAX_LENGTH)
  ) {
    throw new SlugError('invalid-max-length');
  }
  if (input.length > SLUG_MAX_INPUT) throw new SlugError('too-large');

  let value = transliterate(input.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  if (lowercase) value = value.toLowerCase();
  value = value.replace(lowercase ? /[^a-z0-9]+/g : /[^A-Za-z0-9]+/g, separator);
  value = value
    .split(separator)
    .filter((part) => part.length > 0)
    .join(separator);
  if (maxLength !== null && value.length > maxLength) {
    value = value.slice(0, maxLength);
    while (value.endsWith(separator)) value = value.slice(0, -separator.length);
  }
  return value;
}
