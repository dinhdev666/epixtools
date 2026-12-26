import { describe, expect, it } from 'vitest';
import {
  DiffError,
  MAX_DIFF_CHARS,
  MAX_DIFF_TOKENS,
  buildDiffReport,
  diffText,
  mergeDiffOps,
} from '@/lib/diff/diff';

function reconstruct(result: ReturnType<typeof diffText>, mode: 'line' | 'word') {
  const join = (ops: typeof result.ops, side: 'before' | 'after') =>
    ops
      .filter((op) =>
        side === 'before' ? op.type === 'equal' || op.type === 'delete' : op.type === 'equal' || op.type === 'insert',
      )
      .map((op) => op.value)
      .join(mode === 'line' ? '\n' : '');
  return { before: join(result.ops, 'before'), after: join(result.ops, 'after') };
}

describe('line diff', () => {
  it('returns one equal operation per line for identical text', () => {
    const result = diffText('alpha\nbeta', 'alpha\nbeta', 'line');
    expect(result.ops).toEqual([
      { type: 'equal', value: 'alpha' },
      { type: 'equal', value: 'beta' },
    ]);
    expect(result.stats).toEqual({ insertions: 0, deletions: 0, unchanged: 2 });
  });

  it('detects insertions, deletions, and replacements while preserving text', () => {
    const before = 'one\ntwo\nthree\nfour';
    const after = 'one\nTWO\nthree\nfour\nfive';
    const result = diffText(before, after, 'line');
    expect(reconstruct(result, 'line')).toEqual({ before, after });
    expect(result.ops).toContainEqual({ type: 'delete', value: 'two' });
    expect(result.ops).toContainEqual({ type: 'insert', value: 'TWO' });
    expect(result.ops).toContainEqual({ type: 'insert', value: 'five' });
    expect(result.stats.deletions).toBe(1);
    expect(result.stats.insertions).toBe(2);
    expect(result.stats.unchanged).toBe(3);
  });

  it('handles empty sides and trailing newlines honestly', () => {
    expect(diffText('', '', 'line')).toEqual({
      ops: [],
      stats: { insertions: 0, deletions: 0, unchanged: 0 },
    });
    const inserted = diffText('', 'first\nsecond', 'line');
    expect(inserted.ops.every((op) => op.type === 'insert')).toBe(true);
    expect(reconstruct(inserted, 'line')).toEqual({ before: '', after: 'first\nsecond' });
    const removed = diffText('first\nsecond', '', 'line');
    expect(removed.ops.every((op) => op.type === 'delete')).toBe(true);
    expect(reconstruct(removed, 'line')).toEqual({ before: 'first\nsecond', after: '' });
    const trailing = diffText('alpha', 'alpha\n', 'line');
    expect(trailing.ops).toEqual([
      { type: 'equal', value: 'alpha' },
      { type: 'insert', value: '' },
    ]);
    expect(trailing.stats).toEqual({ insertions: 1, deletions: 0, unchanged: 1 });
  });

  it('normalizes CRLF and CR line endings only for line comparison', () => {
    expect(diffText('a\r\nb\r\n', 'a\nb\n', 'line')).toEqual({
      ops: [
        { type: 'equal', value: 'a' },
        { type: 'equal', value: 'b' },
        { type: 'equal', value: '' },
      ],
      stats: { insertions: 0, deletions: 0, unchanged: 3 },
    });
    expect(diffText('a\rb', 'a\nb', 'line').stats.deletions).toBe(0);
    const word = diffText('a\r\nb', 'a\nb', 'word');
    expect(word.stats.deletions).toBeGreaterThan(0);
    expect(word.stats.insertions).toBeGreaterThan(0);
  });

  it('orders deletions before insertions for a replaced block', () => {
    const result = diffText('old', 'new', 'line');
    expect(result.ops).toEqual([
      { type: 'delete', value: 'old' },
      { type: 'insert', value: 'new' },
    ]);
  });
});

describe('word diff', () => {
  it('keeps punctuation and whitespace tokens and reconstructs both sides', () => {
    const before = 'Hello world';
    const after = 'Hello, brave world!';
    const result = diffText(before, after, 'word');
    expect(reconstruct(result, 'word')).toEqual({ before, after });
    expect(result.stats.deletions).toBe(0);
    expect(result.stats.insertions).toBeGreaterThan(0);
    expect(result.ops.some((op) => op.type === 'insert' && op.value === 'brave')).toBe(true);
    expect(result.ops.some((op) => op.type === 'insert' && op.value === '!')).toBe(true);
    expect(result.ops.some((op) => op.type === 'equal')).toBe(true);
  });

  it('highlights changed words inside a sentence', () => {
    const before = 'The cat sat on the mat.';
    const after = 'The dog sat on the rug.';
    const result = diffText(before, after, 'word');
    expect(reconstruct(result, 'word')).toEqual({ before, after });
    expect(result.ops).toContainEqual({ type: 'delete', value: 'cat' });
    expect(result.ops).toContainEqual({ type: 'insert', value: 'dog' });
    expect(result.ops).toContainEqual({ type: 'delete', value: 'mat' });
    expect(result.ops).toContainEqual({ type: 'insert', value: 'rug' });
    expect(mergeDiffOps(result.ops)).toContainEqual({ type: 'equal', value: ' sat on the ' });
  });

  it('handles Unicode letters, combining marks, and emoji', () => {
    const before = 'xin chào 🌏 e\u0301';
    const after = 'xin chào 🌍 é';
    const result = diffText(before, after, 'word');
    expect(reconstruct(result, 'word')).toEqual({ before, after });
    expect(result.ops.some((op) => op.type === 'delete' && op.value.includes('🌏'))).toBe(true);
    expect(result.ops.some((op) => op.type === 'insert' && op.value.includes('🌍'))).toBe(true);
  });

  it('merges adjacent operations of the same type for display', () => {
    const merged = mergeDiffOps([
      { type: 'equal', value: 'a' },
      { type: 'delete', value: 'b' },
      { type: 'delete', value: 'c' },
      { type: 'insert', value: 'd' },
      { type: 'insert', value: 'e' },
      { type: 'equal', value: 'f' },
    ]);
    expect(merged).toEqual([
      { type: 'equal', value: 'a' },
      { type: 'delete', value: 'bc' },
      { type: 'insert', value: 'de' },
      { type: 'equal', value: 'f' },
    ]);
  });
});

describe('diff reports and limits', () => {
  it('builds plain-text line and word reports', () => {
    const line = diffText('keep\nold', 'keep\nnew', 'line');
    expect(buildDiffReport(line, 'line')).toBe('  keep\n- old\n+ new');
    const word = diffText('cat sat', 'dog sat', 'word');
    expect(buildDiffReport(word, 'word')).toBe('- "cat"\n+ "dog"\n  " sat"');
    expect(buildDiffReport(diffText('', '', 'line'), 'line')).toBe('');
  });

  it('rejects oversized characters and too many tokens at the selected level', () => {
    expect(() => diffText('a'.repeat(MAX_DIFF_CHARS + 1), '', 'line')).toThrow(DiffError);
    try {
      diffText('a'.repeat(MAX_DIFF_CHARS + 1), '', 'line');
    } catch (error) {
      expect((error as DiffError).code).toBe('too-large');
    }
    const tooManyLines = Array.from({ length: MAX_DIFF_TOKENS + 1 }, (_, index) => `line ${index}`).join('\n');
    expect(() => diffText(tooManyLines, 'short', 'line')).toThrow(DiffError);
    try {
      diffText(tooManyLines, 'short', 'line');
    } catch (error) {
      expect((error as DiffError).code).toBe('too-many');
    }
    const tooManyWords = Array.from({ length: MAX_DIFF_TOKENS + 1 }, () => 'word').join(' ');
    expect(() => diffText(tooManyWords, 'word', 'word')).toThrow(DiffError);
    expect(diffText('a'.repeat(MAX_DIFF_CHARS), '', 'line').stats.deletions).toBe(1);
  });

  it('handles a maximum-token comparison on each side within the cell budget', () => {
    const lines = Array.from({ length: MAX_DIFF_TOKENS }, (_, index) => `line ${index}`);
    const before = lines.join('\n');
    const after = lines.map((line, index) => (index === 1999 ? 'changed last line' : line)).join('\n');
    const result = diffText(before, after, 'line');
    expect(result.stats.unchanged).toBe(MAX_DIFF_TOKENS - 1);
    expect(result.stats.deletions).toBe(1);
    expect(result.stats.insertions).toBe(1);
  });
});
