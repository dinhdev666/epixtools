/** Pure JavaScript regular-expression testing helpers. Runs entirely in memory. */

export const REGEX_MAX_PATTERN = 1_000;
export const REGEX_MAX_TEXT = 50_000;
export const REGEX_MAX_MATCHES = 10_000;
export const REGEX_MAX_REPLACEMENT = 10_000;
export const REGEX_MAX_OUTPUT = 200_000;
export const REGEX_FLAGS = ['g', 'i', 'm', 's', 'u'] as const;
export type RegexFlag = (typeof REGEX_FLAGS)[number];

export type RegexErrorCode =
  | 'empty-pattern'
  | 'pattern-too-large'
  | 'invalid-pattern'
  | 'invalid-flags'
  | 'text-too-large'
  | 'too-many-matches'
  | 'replacement-too-large'
  | 'output-too-large';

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

export interface RegexReplaceResult {
  output: string;
  replacementCount: number;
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

function appendReplacement(
  replacement: string,
  match: RegExpExecArray,
  text: string,
  emit: (chunk: string) => void,
): void {
  const captures = match.length - 1;
  const groups = match.groups;
  let index = 0;
  while (index < replacement.length) {
    const dollar = replacement.indexOf('$', index);
    if (dollar === -1) {
      emit(replacement.slice(index));
      return;
    }
    if (dollar > index) emit(replacement.slice(index, dollar));
    const next = replacement[dollar + 1];
    if (next === undefined) {
      emit('$');
      return;
    }
    if (next === '$') {
      emit('$');
      index = dollar + 2;
      continue;
    }
    if (next === '&') {
      emit(match[0]);
      index = dollar + 2;
      continue;
    }
    if (next === '`') {
      emit(text.slice(0, match.index));
      index = dollar + 2;
      continue;
    }
    if (next === "'") {
      emit(text.slice(match.index + match[0].length));
      index = dollar + 2;
      continue;
    }
    if (next >= '1' && next <= '9') {
      const first = next.charCodeAt(0) - 48;
      const second = replacement[dollar + 2];
      if (second !== undefined && second >= '0' && second <= '9') {
        const both = first * 10 + (second.charCodeAt(0) - 48);
        if (both <= captures) {
          emit(match[both] ?? '');
          index = dollar + 3;
          continue;
        }
      }
      if (first <= captures) {
        emit(match[first] ?? '');
        index = dollar + 2;
        continue;
      }
      emit('$');
      index = dollar + 1;
      continue;
    }
    if (next === '<') {
      if (groups !== undefined) {
        const close = replacement.indexOf('>', dollar + 2);
        if (close !== -1) {
          const name = replacement.slice(dollar + 2, close);
          emit(Object.hasOwn(groups, name) ? (groups[name] ?? '') : '');
          index = close + 1;
          continue;
        }
      }
      emit('$');
      index = dollar + 1;
      continue;
    }
    emit('$');
    index = dollar + 1;
  }
}

/**
 * Replace matches with JavaScript $1, $&, $' and prefix/suffix token semantics,
 * named $<name> tokens, and $$ escaping. Without the g flag only the first match is replaced;
 * with g every non-overlapping match is replaced. Zero-length matches advance
 * safely, and replacement/output sizes plus match count are bounded so hostile
 * patterns or replacements cannot allocate unbounded strings.
 */
export function replaceMatches(
  pattern: string,
  flags: string | readonly string[],
  text: string,
  replacement: string,
): RegexReplaceResult {
  if (text.length > REGEX_MAX_TEXT) throw new RegexError('text-too-large');
  if (replacement.length > REGEX_MAX_REPLACEMENT) {
    throw new RegexError('replacement-too-large');
  }
  const regex = compileRegex(pattern, flags);
  const chunks: string[] = [];
  let outputLength = 0;
  const emit = (chunk: string): void => {
    if (chunk.length === 0) return;
    if (chunk.length > REGEX_MAX_OUTPUT - outputLength) {
      throw new RegexError('output-too-large');
    }
    chunks.push(chunk);
    outputLength += chunk.length;
  };

  let cursor = 0;
  let replacementCount = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    emit(text.slice(cursor, match.index));
    appendReplacement(replacement, match, text, emit);
    cursor = match.index + match[0].length;
    replacementCount += 1;
    if (replacementCount > REGEX_MAX_MATCHES) throw new RegexError('too-many-matches');
    if (!regex.global) break;
    if (match[0].length === 0) {
      regex.lastIndex = advanceIndex(text, regex.lastIndex, regex.unicode);
    }
  }
  emit(text.slice(cursor));
  return { output: chunks.join(''), replacementCount };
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
