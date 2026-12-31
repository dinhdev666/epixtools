import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_PASSWORD_LENGTH,
  MAX_WORD_COUNT,
  MIN_PASSWORD_LENGTH,
  MIN_WORD_COUNT,
  PASSPHRASE_WORDS,
  PASSWORD_SYMBOLS,
  PasswordError,
  classifyStrength,
  estimatePassphraseEntropy,
  estimatePasswordEntropy,
  generatePassphrase,
  generatePassword,
  secureRandomInt,
} from '@/lib/password/password';

const ALL_OFF = {
  lowercase: false,
  uppercase: false,
  numbers: false,
  symbols: false,
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('passphrase word list', () => {
  it('contains exactly 256 unique lowercase ASCII words', () => {
    expect(PASSPHRASE_WORDS).toHaveLength(256);
    expect(new Set(PASSPHRASE_WORDS).size).toBe(256);
    for (const word of PASSPHRASE_WORDS) expect(word).toMatch(/^[a-z]{3,7}$/);
  });
});

describe('secure random integers', () => {
  it('returns values inside the requested range', () => {
    for (const max of [1, 2, 10, 94, 256]) {
      for (let i = 0; i < 40; i += 1) {
        const value = secureRandomInt(max);
        expect(Number.isInteger(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(max);
      }
    }
  });

  it('rejects invalid bounds and never falls back when Web Crypto is unavailable', () => {
    for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 32 + 1]) {
      expect(() => secureRandomInt(bad)).toThrow(RangeError);
    }
    vi.stubGlobal('crypto', undefined);
    expect(() => secureRandomInt(10)).toThrow(PasswordError);
    try {
      secureRandomInt(10);
    } catch (error) {
      expect(error).toBeInstanceOf(PasswordError);
      expect((error as PasswordError).code).toBe('rng');
    }
  });

  it('uses rejection sampling instead of biased modulo on the first word', () => {
    const values = [0xffff_ffff, 0xffff_fffe, 7];
    const getRandomValues = vi.fn((array: Uint32Array) => {
      array[0] = values.shift() ?? 0;
      return array;
    });
    vi.stubGlobal('crypto', { getRandomValues });
    // Limit for max=10 is 4,294,967,290; the two values above it are rejected.
    expect(secureRandomInt(10)).toBe(7);
    expect(getRandomValues).toHaveBeenCalledTimes(3);
  });
});

describe('password generation', () => {
  const options = {
    length: 24,
    lowercase: true,
    uppercase: true,
    numbers: true,
    symbols: true,
  };

  it('generates a password with every selected character class and requested length', () => {
    const password = generatePassword(options);
    expect(password).toHaveLength(24);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[0-9]/);
    expect([...password].some((char) => PASSWORD_SYMBOLS.includes(char))).toBe(true);
    for (const char of password) {
      expect(/[a-zA-Z0-9]/.test(char) || PASSWORD_SYMBOLS.includes(char)).toBe(true);
    }
  });

  it('includes each selected class even when the deterministic source always returns zero', () => {
    const password = generatePassword(options, () => 0);
    expect(password).toHaveLength(24);
    expect(password).toMatch(/[a-z]/);
    expect(password).toMatch(/[A-Z]/);
    expect(password).toMatch(/[0-9]/);
    expect(password).toContain(PASSWORD_SYMBOLS[0]);
  });

  it('never includes an unselected class', () => {
    const password = generatePassword(
      { length: 32, lowercase: true, uppercase: false, numbers: false, symbols: false },
      (max) => (max * 7) % max,
    );
    expect(password).toMatch(/^[a-z]{32}$/);
  });

  it('excludes ambiguous characters from letters and digits', () => {
    const ambiguous = /[0O1lI]/;
    for (let i = 0; i < 100; i += 1) {
      const password = generatePassword({
        ...options,
        length: 64,
        excludeAmbiguous: true,
      });
      expect(password).not.toMatch(ambiguous);
    }
    const deterministic = generatePassword(
      { ...options, length: 12, excludeAmbiguous: true },
      () => 0,
    );
    expect(deterministic).not.toMatch(ambiguous);
    expect(deterministic).toContain('2');
  });

  it('samples every character uniformly from the full pool before checking classes', () => {
    const sequence = [0, 26, 52, 62, 0, 1, 2, 3];
    let index = 0;
    const password = generatePassword(
      { length: 8, lowercase: true, uppercase: true, numbers: true, symbols: true },
      (max) => {
        const value = sequence[index] ?? 0;
        index += 1;
        expect(value).toBeLessThan(max);
        return value;
      },
    );
    expect(password).toBe('aA0!abcd');
    expect(index).toBe(8);
  });

  it('validates length, selected classes, and injected random bounds', () => {
    for (const length of [MIN_PASSWORD_LENGTH - 1, MAX_PASSWORD_LENGTH + 1, 12.5, Number.NaN]) {
      expect(() => generatePassword({ ...options, length })).toThrow(PasswordError);
    }
    expect(() => generatePassword({ ...options, ...ALL_OFF })).toThrow(PasswordError);
    try {
      generatePassword({ ...options, ...ALL_OFF });
    } catch (error) {
      expect((error as PasswordError).code).toBe('no-class');
    }
    expect(() => generatePassword(options, (max) => max)).toThrow(PasswordError);
    expect(() => generatePassword(options, () => -1)).toThrow(PasswordError);
  });

  it('does not call Math.random for its default randomness', () => {
    const spy = vi.spyOn(Math, 'random').mockImplementation(() => {
      throw new Error('Math.random must not be used');
    });
    expect(generatePassword(options)).toHaveLength(24);
    expect(generatePassphrase({ wordCount: 8, separator: '-', capitalize: false, includeNumber: false })).toContain('-');
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('passphrase generation', () => {
  it('picks words from the built-in list with the chosen separator', () => {
    const sequence = [0, 1, 2, 3];
    const phrase = generatePassphrase(
      { wordCount: 4, separator: '.', capitalize: false, includeNumber: false },
      () => sequence.shift() ?? 0,
    );
    expect(phrase).toBe('able.acid.acre.aged');
  });

  it('capitalizes words and appends a random digit to the final word', () => {
    const sequence = [0, 0, 0, 0, 7];
    const phrase = generatePassphrase(
      { wordCount: 4, separator: ' ', capitalize: true, includeNumber: true },
      () => sequence.shift() ?? 0,
    );
    expect(phrase).toBe('Able Able Able Able7');
  });

  it('supports every documented range boundary', () => {
    for (const wordCount of [MIN_WORD_COUNT, 8, MAX_WORD_COUNT]) {
      const phrase = generatePassphrase({
        wordCount,
        separator: '-',
        capitalize: false,
        includeNumber: false,
      });
      expect(phrase.split('-')).toHaveLength(wordCount);
    }
    for (const wordCount of [MIN_WORD_COUNT - 1, MAX_WORD_COUNT + 1, 6.5, Number.NaN]) {
      expect(() =>
        generatePassphrase({ wordCount, separator: '-', capitalize: false, includeNumber: false }),
      ).toThrow(PasswordError);
    }
  });
});

describe('strength estimates', () => {
  const poolSize = 26 + 26 + 10 + [...PASSWORD_SYMBOLS].length;

  it('estimates random password entropy from the active pool and length', () => {
    expect(estimatePasswordEntropy({ ...ALL_OFF, length: 20 })).toBe(0);
    expect(
      estimatePasswordEntropy({
        length: 32,
        lowercase: true,
        uppercase: false,
        numbers: false,
        symbols: false,
      }),
    ).toBeCloseTo(32 * Math.log2(26), 8);
    expect(
      estimatePasswordEntropy({ length: 4, lowercase: true, uppercase: true, numbers: true, symbols: true }),
    ).toBeCloseTo(Math.log2(24 * 26 * 26 * 10 * PASSWORD_SYMBOLS.length), 8);
    const all = {
      length: 20,
      lowercase: true,
      uppercase: true,
      numbers: true,
      symbols: true,
    };
    const constrained = estimatePasswordEntropy(all);
    expect(constrained).toBeLessThan(20 * Math.log2(poolSize));
    expect(constrained).toBeGreaterThan(20 * Math.log2(poolSize) - 1);
    expect(
      estimatePasswordEntropy({ length: 2, lowercase: true, uppercase: true, numbers: true, symbols: true }),
    ).toBe(0);
    expect(
      estimatePasswordEntropy({
        length: 16,
        lowercase: true,
        uppercase: true,
        numbers: true,
        symbols: false,
        excludeAmbiguous: true,
      }),
    ).toBeLessThan(16 * Math.log2(26 + 26 + 10 - 5));
  });

  it('estimates passphrase entropy from words and optional digit only', () => {
    const base = { wordCount: 8, separator: '-', capitalize: false, includeNumber: false };
    expect(estimatePassphraseEntropy(base)).toBe(64);
    expect(estimatePassphraseEntropy({ ...base, capitalize: true, separator: ' ' })).toBe(64);
    expect(estimatePassphraseEntropy({ ...base, includeNumber: true })).toBeCloseTo(64 + Math.log2(10), 8);
  });

  it('classifies entropy at the documented thresholds', () => {
    expect(classifyStrength(39.9)).toBe('weak');
    expect(classifyStrength(40)).toBe('fair');
    expect(classifyStrength(59.9)).toBe('fair');
    expect(classifyStrength(60)).toBe('good');
    expect(classifyStrength(79.9)).toBe('good');
    expect(classifyStrength(80)).toBe('strong');
  });
});
