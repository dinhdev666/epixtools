/** Pure JavaScript regular-expression testing helpers. Runs entirely in memory. */

export const REGEX_MAX_PATTERN = 1_000;
export const REGEX_MAX_TEXT = 50_000;
export const REGEX_MAX_MATCHES = 10_000;
export const REGEX_FLAGS = ['g', 'i', 'm', 's', 'u'] as const;
export type RegexFlag = (typeof REGEX_FLAGS)[number];

export type RegexErrorCode =
  | 'empty-pattern'
  | 'pattern-too-large'
  | 'invalid-pattern'
  | 'invalid-flags'
  | 'text-too-large'
  | 'too-many-matches';

export class RegexError extends Error {
  readonly code: RegexErrorCode;

  constructor(code: RegexErrorCode) {
    super(code);
    this.name = 'RegexError';
    this.code = code;
  }
}

export interface RegexMatch {
  index: number;
  end: number;
  value: string;
  groups: (string | undefined)[];
}

export interface HighlightSegment {
  text: string;
  matched: boolean;
}

/** Validate and deduplicate flags, returning them in canonical g,i,m,s,u order. */
export function normalizeFlags(input: string | readonly string[]): string {
  const seen = new Set<string>();
  for (const flag of input) {
    if (!(REGEX_FLAGS as readonly string[]).includes(flag) || seen.has(flag)) {
      throw new RegexError('invalid-flags');
    }
    seen.add(flag);
  }
  return REGEX_FLAGS.filter((flag) => seen.has(flag)).join('');
}

export function compileRegex(pattern: string, flags: string | readonly string[] = ''): RegExp {
  if (pattern.length === 0) throw new RegexError('empty-pattern');
  if (pattern.length > REGEX_MAX_PATTERN) throw new RegexError('pattern-too-large');
  const normalized = normalizeFlags(flags);
  try {
    return new RegExp(pattern, normalized);
  } catch {
    throw new RegexError('invalid-pattern');
  }
}

/** Advance past a zero-length match, respecting surrogate pairs under the u flag. */
function advanceIndex(text: string, index: number, unicode: boolean): number {
  if (!unicode || index + 1 >= text.length) return index + 1;
  const first = text.charCodeAt(index);
  if (first < 0xd800 || first > 0xdbff) return index + 1;
  const second = text.charCodeAt(index + 1);
  if (second < 0xdc00 || second > 0xdfff) return index + 1;
  return index + 2;
}

function toMatch(match: RegExpExecArray): RegexMatch {
  const value = match[0];
  const groups: (string | undefined)[] = [];
  for (let index = 1; index < match.length; index += 1) groups.push(match[index]);
  return { index: match.index, end: match.index + value.length, value, groups };
}

/**
 * Find matches in the test text. Without the g flag only the first match is returned;
 * with g every non-overlapping match is returned. Zero-length matches advance by one
 * character (or one code point under u) so the scan always terminates.
 */
export function findMatches(
  pattern: string,
  flags: string | readonly string[],
  text: string,
): RegexMatch[] {
  if (text.length > REGEX_MAX_TEXT) throw new RegexError('text-too-large');
  const regex = compileRegex(pattern, flags);
  if (!regex.global) {
    const match = regex.exec(text);
    return match ? [toMatch(match)] : [];
  }
  const matches: RegexMatch[] = [];
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    matches.push(toMatch(match));
    if (matches.length > REGEX_MAX_MATCHES) throw new RegexError('too-many-matches');
    if (match[0].length === 0) {
      regex.lastIndex = advanceIndex(text, regex.lastIndex, regex.unicode);
    }
  }
  return matches;
}

/** Split text into plain and matched segments for safe React rendering. Zero-length matches add no highlight. */
export function highlightMatches(text: string, matches: readonly RegexMatch[]): HighlightSegment[] {
  const segments: HighlightSegment[] = [];
  let cursor = 0;
  for (const match of matches) {
    const start = Math.min(Math.max(match.index, cursor), text.length);
    const end = Math.min(Math.max(match.end, start), text.length);
    if (start > cursor) segments.push({ text: text.slice(cursor, start), matched: false });
    if (end > start) segments.push({ text: text.slice(start, end), matched: true });
    cursor = Math.max(cursor, end);
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), matched: false });
  return segments;
}
