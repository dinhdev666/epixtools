/**
 * Pure integer base conversion with arbitrary precision (BigInt).
 * Supports bases 2 through 36, optional leading signs and grouped digits.
 */

export const BASE_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz';
export const MIN_BASE = 2;
export const MAX_BASE = 36;
/** Longest digit string accepted after signs and separators are removed. */
export const MAX_BASE_INPUT_LENGTH = 10_000;

export type BaseErrorCode = 'base' | 'empty' | 'digits' | 'too-large';

const BASE_ERROR_MESSAGES: Record<BaseErrorCode, string> = {
  base: 'The base must be a whole number between 2 and 36.',
  empty: 'Enter a number to convert.',
  digits: 'The input contains a digit that is not valid for the selected base.',
  'too-large': 'The input is longer than the 10,000 digit limit.',
};

/** Typed failure so callers can map base, digit and size problems separately. */
export class BaseError extends Error {
  readonly code: BaseErrorCode;

  constructor(code: BaseErrorCode, message?: string) {
    super(message ?? BASE_ERROR_MESSAGES[code]);
    this.name = 'BaseError';
    this.code = code;
  }
}

export function isValidBase(base: number): boolean {
  return Number.isInteger(base) && base >= MIN_BASE && base <= MAX_BASE;
}

function assertBase(base: number): void {
  if (!isValidBase(base)) throw new BaseError('base');
}

/** Parse an integer written in `base` into a BigInt. */
export function parseBase(input: string, base: number): bigint {
  assertBase(base);
  const cleaned = input.replace(/[\s_]+/g, '');
  if (cleaned.length === 0 || cleaned === '+' || cleaned === '-') throw new BaseError('empty');
  let negative = false;
  let digits = cleaned;
  const first = digits.charAt(0);
  if (first === '+' || first === '-') {
    negative = first === '-';
    digits = digits.slice(1);
  }
  if (digits.length === 0) throw new BaseError('empty');
  if (digits.length > MAX_BASE_INPUT_LENGTH) throw new BaseError('too-large');
  const radix = BigInt(base);
  let value = 0n;
  for (const char of digits) {
    const digit = BASE_DIGITS.indexOf(char.toLowerCase());
    if (digit < 0 || digit >= base) throw new BaseError('digits');
    value = value * radix + BigInt(digit);
  }
  return negative ? -value : value;
}

/** Format a BigInt in `base` using lowercase letters for digits above 9. */
export function formatBase(value: bigint, base: number): string {
  assertBase(base);
  if (value === 0n) return '0';
  const negative = value < 0n;
  let remaining = negative ? -value : value;
  const radix = BigInt(base);
  let output = '';
  while (remaining > 0n) {
    output = BASE_DIGITS.charAt(Number(remaining % radix)) + output;
    remaining /= radix;
  }
  return negative ? `-${output}` : output;
}

export interface BaseConversion {
  negative: boolean;
  /** Canonical form of the input in its own base (sign kept, leading zeros and separators dropped). */
  normalizedInput: string;
  binary: string;
  octal: string;
  decimal: string;
  hex: string;
}

/** Parse `input` in `fromBase` and return the four common base outputs. */
export function convertBase(input: string, fromBase: number): BaseConversion {
  const value = parseBase(input, fromBase);
  return {
    negative: value < 0n,
    normalizedInput: formatBase(value, fromBase),
    binary: formatBase(value, 2),
    octal: formatBase(value, 8),
    decimal: formatBase(value, 10),
    hex: formatBase(value, 16),
  };
}
