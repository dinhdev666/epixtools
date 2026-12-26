export const COUNTER_MAX_CHARS = 500_000;

export const DEFAULT_WORDS_PER_MINUTE = 200;

export interface TextStats {
  characters: number;
  charactersNoSpaces: number;
  words: number;
  sentences: number;
  paragraphs: number;
  lines: number;
  readingMinutes: number;
}

export interface CountTextOptions {
  locale?: string;
  wordsPerMinute?: number;
}

type SegmentGranularity = 'grapheme' | 'word';

const FALLBACK_WORD_PATTERN = /\p{L}[\p{L}\p{M}\p{N}]*|\p{N}+/gu;
const SENTENCE_TERMINATOR_PATTERN = /[.!?…]+(?=\s|$)/gu;
const NON_WHITESPACE = /\S/u;
const WHITESPACE_SINGLE = /\s/u;
const PARAGRAPH_BREAK = /\n[ \t]*\n(?:[ \t]*\n)*/;

function createSegmenter(
  locale: string | undefined,
  granularity: SegmentGranularity,
): Intl.Segmenter | null {
  if (typeof Intl === 'undefined' || typeof Intl.Segmenter !== 'function') return null;
  try {
    return new Intl.Segmenter(locale, { granularity });
  } catch {
    try {
      return new Intl.Segmenter(undefined, { granularity });
    } catch {
      return null;
    }
  }
}

function splitGraphemes(text: string, locale: string | undefined): string[] {
  const segmenter = createSegmenter(locale, 'grapheme');
  if (segmenter) return Array.from(segmenter.segment(text), (entry) => entry.segment);
  return Array.from(text);
}

function countWords(text: string, locale: string | undefined): number {
  const segmenter = createSegmenter(locale, 'word');
  if (segmenter) {
    let count = 0;
    for (const entry of segmenter.segment(text)) {
      if (entry.isWordLike) count += 1;
    }
    return count;
  }
  return text.match(FALLBACK_WORD_PATTERN)?.length ?? 0;
}

function countSentences(text: string): number {
  if (!NON_WHITESPACE.test(text)) return 0;

  const terminators = new RegExp(SENTENCE_TERMINATOR_PATTERN.source, 'gu');
  let count = 0;
  let cursor = 0;
  let match = terminators.exec(text);

  while (match !== null) {
    if (NON_WHITESPACE.test(text.slice(cursor, match.index))) count += 1;
    cursor = match.index + match[0].length;
    match = terminators.exec(text);
  }

  if (NON_WHITESPACE.test(text.slice(cursor))) count += 1;
  return count;
}

function normalizeNewlines(text: string): string {
  return text.replace(/\r\n?/g, '\n');
}

function countParagraphs(normalized: string): number {
  return normalized
    .split(PARAGRAPH_BREAK)
    .filter((paragraph) => NON_WHITESPACE.test(paragraph)).length;
}

function readingMinutesFor(words: number, wordsPerMinute: number | undefined): number {
  if (words === 0) return 0;
  const rate =
    typeof wordsPerMinute === 'number' && Number.isFinite(wordsPerMinute) && wordsPerMinute > 0
      ? wordsPerMinute
      : DEFAULT_WORDS_PER_MINUTE;
  return Math.max(1, Math.ceil(words / rate));
}

export function countText(text: string, options: CountTextOptions = {}): TextStats {
  const { locale, wordsPerMinute } = options;
  const normalized = normalizeNewlines(text);
  const graphemes = splitGraphemes(text, locale);
  const words = countWords(text, locale);

  return {
    characters: graphemes.length,
    charactersNoSpaces: graphemes.filter((grapheme) => !WHITESPACE_SINGLE.test(grapheme)).length,
    words,
    sentences: countSentences(text),
    paragraphs: countParagraphs(normalized),
    lines: normalized === '' ? 0 : normalized.split('\n').length,
    readingMinutes: readingMinutesFor(words, wordsPerMinute),
  };
}
