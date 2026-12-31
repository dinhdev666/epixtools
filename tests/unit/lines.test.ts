import { describe, expect, it } from 'vitest';
import {
  LINES_MAX_CHARS,
  LinesError,
  processLines,
} from '@/lib/lines/lines';

function codeOf(action: () => unknown): string | null {
  try {
    action();
  } catch (caught) {
    return caught instanceof LinesError ? caught.code : null;
  }
  return null;
}

describe('processLines', () => {
  it('returns lines unchanged with default options and reports stats', () => {
    const result = processLines('alpha\nbeta\ngamma');
    expect(result.lines).toEqual(['alpha', 'beta', 'gamma']);
    expect(result.text).toBe('alpha\nbeta\ngamma');
    expect(result.stats).toEqual({ lines: 3, chars: 16 });
  });

  it('normalizes CRLF and CR line endings and drops one trailing newline', () => {
    expect(processLines('a\r\nb\rc').lines).toEqual(['a', 'b', 'c']);
    expect(processLines('a\nb\n').lines).toEqual(['a', 'b']);
    expect(processLines('a\n\n').lines).toEqual(['a', '']);
    expect(processLines('\n').lines).toEqual(['']);
  });

  it('returns an empty result for empty input', () => {
    const result = processLines('');
    expect(result).toEqual({ lines: [], text: '', stats: { lines: 0, chars: 0 } });
  });

  it('trims lines and removes empty lines only when enabled', () => {
    const input = '  alpha  \n\n   \nbeta\t';
    expect(processLines(input).lines).toEqual(['  alpha  ', '', '   ', 'beta\t']);
    expect(processLines(input, { trim: true }).lines).toEqual(['alpha', '', '', 'beta']);
    expect(processLines(input, { removeEmpty: true }).lines).toEqual([
      '  alpha  ',
      '   ',
      'beta\t',
    ]);
    expect(processLines(input, { trim: true, removeEmpty: true }).lines).toEqual([
      'alpha',
      'beta',
    ]);
  });

  it('deduplicates after trimming, keeping the first occurrence', () => {
    expect(processLines('b\na\nb\na\nc', { dedupe: true }).lines).toEqual(['b', 'a', 'c']);
    expect(processLines('a \na\nA', { trim: true, dedupe: true }).lines).toEqual(['a', 'A']);
  });

  it('sorts ascending, descending, and by length with stable ties', () => {
    expect(processLines('b\nA\na\nc', { sort: 'asc' }).lines).toEqual(['A', 'a', 'b', 'c']);
    expect(processLines('b\nA\na\nc', { sort: 'desc' }).lines).toEqual(['c', 'b', 'a', 'A']);
    expect(processLines('ccc\na\nbb\nd', { sort: 'length' }).lines).toEqual([
      'a',
      'd',
      'bb',
      'ccc',
    ]);
    expect(processLines('bb\naa\ncc', { sort: 'length' }).lines).toEqual(['bb', 'aa', 'cc']);
  });

  it('reverses order after sorting', () => {
    expect(processLines('a\nb\nc', { reverse: true }).lines).toEqual(['c', 'b', 'a']);
    expect(processLines('b\nc\na', { sort: 'asc', reverse: true }).lines).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('numbers lines last and counts the numbering in stats', () => {
    const result = processLines('b\na', { sort: 'asc', numbered: true });
    expect(result.lines).toEqual(['1. a', '2. b']);
    expect(result.text).toBe('1. a\n2. b');
    expect(result.stats).toEqual({ lines: 2, chars: 9 });
  });

  it('combines options in a predictable order', () => {
    const result = processLines('  Beta  \n\nalpha\nBeta\n  ', {
      trim: true,
      removeEmpty: true,
      dedupe: true,
      sort: 'desc',
      numbered: true,
    });
    expect(result.lines).toEqual(['1. alpha', '2. Beta']);
  });

  it('accepts input at the size limit and rejects larger input or unknown sorts', () => {
    expect(processLines('a'.repeat(LINES_MAX_CHARS)).stats.chars).toBe(LINES_MAX_CHARS);
    expect(codeOf(() => processLines('a'.repeat(LINES_MAX_CHARS + 1)))).toBe('too-large');
    expect(codeOf(() => processLines('a', { sort: 'random' as unknown as 'asc' }))).toBe(
      'invalid-sort',
    );
  });
});
