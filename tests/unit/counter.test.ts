import { describe, expect, it } from 'vitest';
import {
  COUNTER_MAX_CHARS,
  DEFAULT_WORDS_PER_MINUTE,
  countText,
} from '@/lib/counter/counter';

function repeatWords(count: number): string {
  return Array.from({ length: count }, () => 'word').join(' ');
}

describe('counter constants', () => {
  it('exposes the documented input cap and reading rate', () => {
    expect(COUNTER_MAX_CHARS).toBe(500_000);
    expect(DEFAULT_WORDS_PER_MINUTE).toBe(200);
  });
});

describe('countText: empty and basic input', () => {
  it('returns all zeros for empty input', () => {
    expect(countText('')).toEqual({
      characters: 0,
      charactersNoSpaces: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 0,
      readingMinutes: 0,
    });
  });

  it('counts whitespace-only input without inventing words or sentences', () => {
    expect(countText('   \n\t')).toEqual({
      characters: 5,
      charactersNoSpaces: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 2,
      readingMinutes: 0,
    });
  });

  it('counts a single sentence', () => {
    expect(countText('Hello world.')).toEqual({
      characters: 12,
      charactersNoSpaces: 11,
      words: 2,
      sentences: 1,
      paragraphs: 1,
      lines: 1,
      readingMinutes: 1,
    });
  });
});

describe('countText: grapheme characters', () => {
  it('counts emoji sequences, flags and combining marks as single graphemes', () => {
    expect(countText('👨‍👩‍👧‍👦').characters).toBe(1);
    expect(countText('🇻🇳').characters).toBe(1);
    expect(countText('e\u0301').characters).toBe(1);
    expect(countText('a👨‍👩‍👧‍👦b').characters).toBe(3);
    expect(countText('a👨‍👩‍👧‍👦b').charactersNoSpaces).toBe(3);
    expect(countText('👨‍👩‍👧‍👦').words).toBe(0);
  });

  it('excludes whitespace graphemes from the no-spaces count', () => {
    expect(countText('a b\nc\td').characters).toBe(7);
    expect(countText('a b\nc\td').charactersNoSpaces).toBe(4);
  });
});

describe('countText: words', () => {
  it('counts words with the locale word segmenter', () => {
    expect(countText('Hello, world!').words).toBe(2);
    expect(countText("don't stop").words).toBe(2);
    expect(countText('hello-world again').words).toBe(3);
    expect(countText('Xin chào Việt Nam').words).toBe(4);
    expect(countText('你好世界', { locale: 'zh' }).words).toBe(2);
    expect(countText('Hello world', { locale: 'not a locale!!' }).words).toBe(2);
  });

  it('counts full Vietnamese statistics including words, sentences and lines', () => {
    expect(countText('Xin chào Việt Nam. Đây là kiểm thử!')).toEqual({
      characters: 35,
      charactersNoSpaces: 28,
      words: 8,
      sentences: 2,
      paragraphs: 1,
      lines: 1,
      readingMinutes: 1,
    });
  });
});

describe('countText: sentences', () => {
  const sentences = (text: string): number => countText(text).sentences;

  it('counts terminal punctuation and trailing text', () => {
    expect(sentences('One. Two! Three?')).toBe(3);
    expect(sentences('Hi')).toBe(1);
    expect(sentences('One. Two')).toBe(2);
    expect(sentences('Hello... world.')).toBe(2);
    expect(sentences('Wait?! Yes.')).toBe(2);
    expect(sentences('Hello.   ')).toBe(1);
    expect(sentences('Hello.\nWorld!')).toBe(2);
    expect(sentences('Xin chào. Bạn khỏe không?')).toBe(2);
  });

  it('does not split decimals or punctuation without following whitespace', () => {
    expect(sentences('3.14 is pi')).toBe(1);
    expect(sentences('hello.world')).toBe(1);
    expect(sentences('price is 1.5 dollars')).toBe(1);
  });

  it('returns zero for whitespace-only or punctuation-only input', () => {
    expect(sentences('   ')).toBe(0);
    expect(sentences('...')).toBe(0);
    expect(sentences('')).toBe(0);
  });
});

describe('countText: paragraphs and lines', () => {
  it('separates paragraphs on blank lines while keeping single newlines inside a paragraph', () => {
    const stats = countText('First paragraph.\n\nSecond paragraph.\nStill second.');
    expect(stats.paragraphs).toBe(2);
    expect(stats.lines).toBe(4);
    expect(stats.sentences).toBe(3);
  });

  it('normalizes CRLF and ignores whitespace-only blank lines', () => {
    expect(countText('one\r\ntwo')).toMatchObject({ paragraphs: 1, lines: 2 });
    expect(countText('one\r\n\r\ntwo')).toMatchObject({ paragraphs: 2, lines: 3 });
    expect(countText('one\n   \ntwo')).toMatchObject({ paragraphs: 2, lines: 3 });
    expect(countText('one\n\n\n\ntwo')).toMatchObject({ paragraphs: 2, lines: 5 });
    expect(countText('one\n\ntwo\n\nthree').paragraphs).toBe(3);
  });

  it('counts line breaks without treating whitespace as an empty document', () => {
    expect(countText('\n').lines).toBe(2);
    expect(countText('\n').paragraphs).toBe(0);
    expect(countText('   ').lines).toBe(1);
    expect(countText('a\n').lines).toBe(2);
    expect(countText('a\n').paragraphs).toBe(1);
  });
});

describe('countText: reading time', () => {
  it('uses 200 words per minute by default with a minimum of one minute', () => {
    expect(countText(repeatWords(0)).readingMinutes).toBe(0);
    expect(countText(repeatWords(1)).readingMinutes).toBe(1);
    expect(countText(repeatWords(200)).readingMinutes).toBe(1);
    expect(countText(repeatWords(201)).readingMinutes).toBe(2);
    expect(countText(repeatWords(400)).readingMinutes).toBe(2);
    expect(countText(repeatWords(401)).readingMinutes).toBe(3);
  });

  it('honors a custom rate and falls back to the default for invalid rates', () => {
    expect(countText(repeatWords(100), { wordsPerMinute: 50 }).readingMinutes).toBe(2);
    expect(countText(repeatWords(100), { wordsPerMinute: 100 }).readingMinutes).toBe(1);
    expect(countText(repeatWords(100), { wordsPerMinute: 0 }).readingMinutes).toBe(1);
    expect(countText(repeatWords(100), { wordsPerMinute: -50 }).readingMinutes).toBe(1);
    expect(countText(repeatWords(100), { wordsPerMinute: Number.NaN }).readingMinutes).toBe(1);
    expect(
      countText(repeatWords(100), { wordsPerMinute: Number.POSITIVE_INFINITY }).readingMinutes,
    ).toBe(1);
    expect(countText(repeatWords(300), { wordsPerMinute: 0 }).readingMinutes).toBe(2);
  });
});

describe('countText: fallbacks and boundaries', () => {
  it('falls back to code points and a Unicode regex when Intl.Segmenter is unavailable', () => {
    const original = Intl.Segmenter;
    try {
      Object.defineProperty(Intl, 'Segmenter', {
        value: undefined,
        configurable: true,
        writable: true,
      });
      expect(countText('Hello world again')).toMatchObject({
        characters: 17,
        charactersNoSpaces: 15,
        words: 3,
        sentences: 1,
        paragraphs: 1,
        lines: 1,
      });
      expect(countText('e\u0301').characters).toBe(2);
      expect(countText('xin chào 123').words).toBe(3);
    } finally {
      Object.defineProperty(Intl, 'Segmenter', {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  });

  it('handles text at the documented 500,000 character boundary', () => {
    const stats = countText('a'.repeat(COUNTER_MAX_CHARS));
    expect(stats.characters).toBe(COUNTER_MAX_CHARS);
    expect(stats.charactersNoSpaces).toBe(COUNTER_MAX_CHARS);
    expect(stats.words).toBe(1);
    expect(stats.sentences).toBe(1);
    expect(stats.lines).toBe(1);
    expect(stats.readingMinutes).toBe(1);
  });
});
