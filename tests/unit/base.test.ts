import { describe, expect, it } from 'vitest';
import {
  BASE_DIGITS,
  BaseError,
  MAX_BASE,
  MAX_BASE_INPUT_LENGTH,
  MIN_BASE,
  convertBase,
  formatBase,
  isValidBase,
  parseBase,
} from '@/lib/base/base';

function catchBaseError(run: () => unknown): BaseError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(BaseError);
  return caught as BaseError;
}

describe('base validation', () => {
  it('accepts whole bases from 2 to 36 only', () => {
    expect(MIN_BASE).toBe(2);
    expect(MAX_BASE).toBe(36);
    expect(BASE_DIGITS).toHaveLength(36);
    expect(isValidBase(2)).toBe(true);
    expect(isValidBase(36)).toBe(true);
    expect(isValidBase(10)).toBe(true);
    for (const bad of [0, 1, 37, -2, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(isValidBase(bad)).toBe(false);
      expect(catchBaseError(() => parseBase('10', bad)).code).toBe('base');
      expect(catchBaseError(() => formatBase(10n, bad)).code).toBe('base');
    }
  });
});

describe('parseBase', () => {
  it('parses common bases, case-insensitively and with a leading sign', () => {
    expect(parseBase('1010', 2)).toBe(10n);
    expect(parseBase('777', 8)).toBe(511n);
    expect(parseBase('255', 10)).toBe(255n);
    expect(parseBase('ff', 16)).toBe(255n);
    expect(parseBase('FF', 16)).toBe(255n);
    expect(parseBase('-1A', 16)).toBe(-26n);
    expect(parseBase('+101', 2)).toBe(5n);
    expect(parseBase('z', 36)).toBe(35n);
    expect(parseBase('0', 10)).toBe(0n);
    expect(parseBase('-0', 10)).toBe(0n);
  });

  it('ignores surrounding and grouped whitespace and underscores', () => {
    expect(parseBase('  1010 1010  ', 2)).toBe(170n);
    expect(parseBase('1_000_000', 10)).toBe(1_000_000n);
    expect(parseBase('- ff ff', 16)).toBe(-65535n);
    expect(parseBase('\t10\n', 2)).toBe(2n);
  });

  it('rejects digits outside the selected base and malformed signs', () => {
    const bad: ReadonlyArray<[string, number]> = [
      ['2', 2],
      ['8', 8],
      ['g', 16],
      ['1.5', 10],
      ['1,000', 10],
      ['--1', 10],
      ['1-1', 10],
      ['0x10', 16],
      ['1 2', 2],
    ];
    for (const [input, base] of bad) {
      const error = catchBaseError(() => parseBase(input, base));
      expect(error.code).toBe('digits');
    }
  });

  it('rejects empty input and lone signs with the empty code', () => {
    for (const input of ['', '   ', '_', '+', '-', ' - ']) {
      expect(catchBaseError(() => parseBase(input, 10)).code).toBe('empty');
    }
  });

  it('enforces the digit length limit', () => {
    const atLimit = '1'.repeat(MAX_BASE_INPUT_LENGTH);
    expect(parseBase(atLimit, 2)).toBe(2n ** BigInt(MAX_BASE_INPUT_LENGTH) - 1n);
    const error = catchBaseError(() => parseBase(`${atLimit}1`, 2));
    expect(error.code).toBe('too-large');
    expect(error.name).toBe('BaseError');
  });

  it('handles huge numbers exactly', () => {
    const huge = 2n ** 256n - 1n;
    const hex = huge.toString(16);
    expect(hex).toHaveLength(64);
    expect(parseBase(hex, 16)).toBe(huge);
    expect(parseBase(huge.toString(2), 2)).toBe(huge);
    expect(parseBase(huge.toString(8), 8)).toBe(huge);
    expect(parseBase(huge.toString(10), 10)).toBe(huge);
    expect(parseBase(huge.toString(36), 36)).toBe(huge);
  });
});

describe('formatBase', () => {
  it('formats numbers in each base with lowercase digits', () => {
    expect(formatBase(0n, 2)).toBe('0');
    expect(formatBase(255n, 2)).toBe('11111111');
    expect(formatBase(255n, 8)).toBe('377');
    expect(formatBase(255n, 10)).toBe('255');
    expect(formatBase(255n, 16)).toBe('ff');
    expect(formatBase(35n, 36)).toBe('z');
    expect(formatBase(-255n, 16)).toBe('-ff');
    expect(formatBase(-0n, 10)).toBe('0');
  });

  it('round-trips every base from 2 to 36 against BigInt', () => {
    const samples = [0n, 1n, 7n, 42n, 255n, 65535n, 123456789012345678901234567890n];
    for (let base = MIN_BASE; base <= MAX_BASE; base += 1) {
      for (const value of samples) {
        const formatted = formatBase(value, base);
        expect(formatted).toBe(value.toString(base));
        expect(parseBase(formatted, base)).toBe(value);
        expect(formatBase(-value, base)).toBe(value === 0n ? '0' : `-${formatted}`);
      }
    }
  });
});

describe('convertBase', () => {
  it('returns all four common outputs plus the normalized input', () => {
    expect(convertBase('  -0  ', 2)).toEqual({
      negative: false,
      normalizedInput: '0',
      binary: '0',
      octal: '0',
      decimal: '0',
      hex: '0',
    });
    expect(convertBase('1010 1010', 2)).toEqual({
      negative: false,
      normalizedInput: '10101010',
      binary: '10101010',
      octal: '252',
      decimal: '170',
      hex: 'aa',
    });
    expect(convertBase('FF', 16)).toEqual({
      negative: false,
      normalizedInput: 'ff',
      binary: '11111111',
      octal: '377',
      decimal: '255',
      hex: 'ff',
    });
    expect(convertBase('-255', 10)).toEqual({
      negative: true,
      normalizedInput: '-255',
      binary: '-11111111',
      octal: '-377',
      decimal: '-255',
      hex: '-ff',
    });
    expect(convertBase('zz', 36).decimal).toBe('1295');
  });

  it('keeps 100+ digit values exact across bases', () => {
    const decimal = '123456789012345678901234567890123456789012345678901234567890';
    const conversion = convertBase(decimal, 10);
    expect(conversion.decimal).toBe(decimal);
    expect(conversion.hex).toBe(BigInt(decimal).toString(16));
    expect(conversion.binary).toBe(BigInt(decimal).toString(2));
    expect(conversion.octal).toBe(BigInt(decimal).toString(8));
    expect(parseBase(conversion.hex, 16)).toBe(BigInt(decimal));
  });
});
