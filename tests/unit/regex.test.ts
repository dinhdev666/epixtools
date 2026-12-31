import { describe, expect, it } from 'vitest';
import {
  REGEX_FLAGS,
  REGEX_MAX_MATCHES,
  REGEX_MAX_PATTERN,
  REGEX_MAX_TEXT,
  RegexError,
  compileRegex,
  findMatches,
  highlightMatches,
  normalizeFlags,
} from '@/lib/regex/regex';

function codeOf(action: () => unknown): string | null {
  try {
    action();
  } catch (caught) {
    return caught instanceof RegexError ? caught.code : null;
  }
  return null;
}

describe('normalizeFlags', () => {
  it('deduplicates and orders flags canonically', () => {
    expect(REGEX_FLAGS).toEqual(['g', 'i', 'm', 's', 'u']);
    expect(normalizeFlags('')).toBe('');
    expect(normalizeFlags('usmig')).toBe('gimsu');
    expect(normalizeFlags(['i', 'g'])).toBe('gi');
    expect(codeOf(() => normalizeFlags(['i', 'g', 'i']))).toBe('invalid-flags');
  });

  it('rejects unknown flags', () => {
    expect(codeOf(() => normalizeFlags('x'))).toBe('invalid-flags');
    expect(codeOf(() => normalizeFlags('gy'))).toBe('invalid-flags');
    expect(codeOf(() => normalizeFlags('gg'))).toBe('invalid-flags');
  });
});

describe('compileRegex', () => {
  it('compiles valid patterns and reports the normalized flags', () => {
    const regex = compileRegex('(\\d+)', 'ig');
    expect(regex.source).toBe('(\\d+)');
    expect(regex.flags).toBe('gi');
    expect(compileRegex('a'.repeat(REGEX_MAX_PATTERN), '').source).toHaveLength(REGEX_MAX_PATTERN);
  });

  it('rejects empty, oversized, and malformed patterns', () => {
    expect(codeOf(() => compileRegex('', 'g'))).toBe('empty-pattern');
    expect(codeOf(() => compileRegex('(', 'g'))).toBe('invalid-pattern');
    expect(codeOf(() => compileRegex('[a-', 'g'))).toBe('invalid-pattern');
    expect(codeOf(() => compileRegex('a'.repeat(REGEX_MAX_PATTERN + 1), 'g'))).toBe(
      'pattern-too-large',
    );
    expect(codeOf(() => compileRegex('a', 'y'))).toBe('invalid-flags');
  });
});

describe('findMatches', () => {
  it('returns only the first match without the g flag', () => {
    const matches = findMatches('(\\d+)', 'i', 'a 12 b 34');
    expect(matches).toEqual([{ index: 2, end: 4, value: '12', groups: ['12'] }]);
  });

  it('returns every match with positions and capture groups under g', () => {
    const matches = findMatches('(\\w+)=(\\w+)?', 'g', 'a=1 b= c=3');
    expect(matches).toEqual([
      { index: 0, end: 3, value: 'a=1', groups: ['a', '1'] },
      { index: 4, end: 6, value: 'b=', groups: ['b', undefined] },
      { index: 7, end: 10, value: 'c=3', groups: ['c', '3'] },
    ]);
  });

  it('honors i, m, s, and u flags', () => {
    expect(findMatches('hello', 'gi', 'Hello HELLO hello')).toHaveLength(3);
    expect(findMatches('^b', 'gm', 'a\nb')).toEqual([
      { index: 2, end: 3, value: 'b', groups: [] },
    ]);
    expect(findMatches('^b', 'g', 'a\nb')).toEqual([]);
    expect(findMatches('a.b', 'gs', 'a\nb')).toEqual([
      { index: 0, end: 3, value: 'a\nb', groups: [] },
    ]);
    expect(findMatches('a.b', 'g', 'a\nb')).toEqual([]);
    expect(findMatches('\\p{L}+', 'gu', 'héllo 世界')).toEqual([
      { index: 0, end: 5, value: 'héllo', groups: [] },
      { index: 6, end: 8, value: '世界', groups: [] },
    ]);
  });

  it('returns an empty list when nothing matches', () => {
    expect(findMatches('z', 'g', 'abc')).toEqual([]);
    expect(findMatches('z', '', 'abc')).toEqual([]);
    expect(findMatches('z', 'g', '')).toEqual([]);
  });

  it('advances past zero-length matches without looping forever', () => {
    const matches = findMatches('a*', 'g', 'ba');
    expect(matches.map((match) => [match.index, match.end, match.value])).toEqual([
      [0, 0, ''],
      [1, 2, 'a'],
      [2, 2, ''],
    ]);
  });

  it('steps over surrogate pairs when a zero-length match uses the u flag', () => {
    expect(findMatches('(?:)', 'gu', '😀a').map((match) => match.index)).toEqual([0, 2, 3]);
    expect(findMatches('(?:)', 'g', '😀a').map((match) => match.index)).toEqual([0, 1, 2, 3]);
  });

  it('enforces pattern, text, and match-count limits', () => {
    expect(codeOf(() => findMatches('a', 'g', 'a'.repeat(REGEX_MAX_TEXT + 1)))).toBe(
      'text-too-large',
    );
    expect(codeOf(() => findMatches('a', 'g', 'a'.repeat(REGEX_MAX_MATCHES + 1)))).toBe(
      'too-many-matches',
    );
    expect(findMatches('a', 'g', 'a'.repeat(REGEX_MAX_MATCHES))).toHaveLength(REGEX_MAX_MATCHES);
    expect(findMatches('z', 'g', 'a'.repeat(REGEX_MAX_TEXT))).toEqual([]);
    expect(codeOf(() => findMatches('', 'g', 'abc'))).toBe('empty-pattern');
  });
});

describe('highlightMatches', () => {
  it('splits text into plain and matched segments', () => {
    const matches = findMatches('bc', 'g', 'abcabc');
    expect(highlightMatches('abcabc', matches)).toEqual([
      { text: 'a', matched: false },
      { text: 'bc', matched: true },
      { text: 'a', matched: false },
      { text: 'bc', matched: true },
    ]);
  });

  it('leaves zero-length matches unhighlighted', () => {
    const matches = findMatches('a*', 'g', 'ba');
    expect(highlightMatches('ba', matches)).toEqual([
      { text: 'b', matched: false },
      { text: 'a', matched: true },
    ]);
  });

  it('returns the whole text when nothing matches and nothing for empty text', () => {
    expect(highlightMatches('abc', [])).toEqual([{ text: 'abc', matched: false }]);
    expect(highlightMatches('', [])).toEqual([]);
  });

  it('keeps text intact when a match spans the whole input', () => {
    const matches = findMatches('.*', 'gs', 'a\nb');
    expect(highlightMatches('a\nb', matches)).toEqual([{ text: 'a\nb', matched: true }]);
  });
});
