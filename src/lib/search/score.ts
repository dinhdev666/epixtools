import { normalizeSearchText, tokenizeSearchText } from './normalize';
import type { ToolSearchEntry, ToolSearchFilters } from './types';

const FIELD_WEIGHTS = {
  title: 6,
  tags: 4.5,
  category: 4,
  description: 2,
} as const;

const PREFIX_SCORE = 0.92;
const SUBSTRING_SCORE = 0.84;
const FUZZY_BASE = 0.8;
const MIN_FUZZY_SCORE = 0.5;

interface PreparedField {
  text: string;
  tokens: string[];
  compact: string;
}

interface PreparedEntry {
  entry: ToolSearchEntry;
  index: number;
  title: PreparedField;
  description: PreparedField;
  category: PreparedField;
  tags: PreparedField[];
}

const CJK_PATTERN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/u;

function prepareField(text: string): PreparedField {
  const normalized = normalizeSearchText(text);
  return {
    text: normalized,
    tokens: normalized ? normalized.split(' ') : [],
    compact: normalized.replace(/ /g, ''),
  };
}

function codePointLength(value: string): number {
  return Array.from(value).length;
}

function allowsSubstring(token: string): boolean {
  const length = codePointLength(token);
  return length >= 2 || CJK_PATTERN.test(token);
}

/** Optimal string alignment (restricted Damerau–Levenshtein) over code points. */
export function editDistance(a: readonly string[], b: readonly string[]): number {
  const rows = a.length;
  const cols = b.length;
  if (rows === 0) return cols;
  if (cols === 0) return rows;
  let twoBack = new Array<number>(cols + 1).fill(0);
  let previous = Array.from({ length: cols + 1 }, (_, column) => column);
  for (let row = 1; row <= rows; row += 1) {
    const current = new Array<number>(cols + 1).fill(0);
    current[0] = row;
    for (let column = 1; column <= cols; column += 1) {
      const substitution = a[row - 1] === b[column - 1] ? 0 : 1;
      let best = Math.min(
        previous[column]! + 1,
        current[column - 1]! + 1,
        previous[column - 1]! + substitution,
      );
      if (
        row > 1 &&
        column > 1 &&
        a[row - 1] === b[column - 2] &&
        a[row - 2] === b[column - 1]
      ) {
        best = Math.min(best, twoBack[column - 2]! + 1);
      }
      current[column] = best;
    }
    twoBack = previous;
    previous = current;
  }
  return previous[cols]!;
}

function fuzzyScore(queryChars: readonly string[], candidateChars: readonly string[]): number {
  const queryLength = queryChars.length;
  if (queryLength < 3 || candidateChars.length === 0) return 0;
  const maxDistance = queryLength >= 9 ? 2 : 1;
  let distance = editDistance(queryChars, candidateChars);
  if (candidateChars.length > queryLength) {
    // A typo in the beginning of a longer word, e.g. "thumnail" vs "thumbnail".
    distance = Math.min(
      distance,
      editDistance(queryChars, candidateChars.slice(0, queryLength)),
    );
  }
  if (distance > maxDistance) return 0;
  const score = FUZZY_BASE * (1 - distance / Math.max(queryLength, candidateChars.length));
  return score >= MIN_FUZZY_SCORE ? score : 0;
}

function matchTokenToToken(queryToken: string, candidate: string): number {
  if (!queryToken || !candidate) return 0;
  if (queryToken === candidate) return 1;
  if (allowsSubstring(queryToken) && candidate.startsWith(queryToken)) return PREFIX_SCORE;
  return fuzzyScore(Array.from(queryToken), Array.from(candidate));
}

function matchTokenInField(queryToken: string, field: PreparedField): number {
  if (!field.text) return 0;
  let best = 0;
  for (const candidate of field.tokens) {
    const score = matchTokenToToken(queryToken, candidate);
    if (score > best) best = score;
    if (best === 1) break;
  }
  if (field.compact && field.compact !== field.text) {
    best = Math.max(best, matchTokenToToken(queryToken, field.compact));
  }
  if (allowsSubstring(queryToken) && field.text.includes(queryToken)) {
    best = Math.max(best, SUBSTRING_SCORE);
  }
  return best;
}

function prepareEntry(entry: ToolSearchEntry, index: number): PreparedEntry {
  return {
    entry,
    index,
    title: prepareField(entry.title),
    description: prepareField(entry.description),
    category: prepareField(entry.categoryLabel),
    tags: entry.tagLabels.map(prepareField),
  };
}

function passesFilters(entry: ToolSearchEntry, filters: ToolSearchFilters): boolean {
  if (filters.category && entry.category !== filters.category) return false;
  if (filters.tags && filters.tags.length > 0) {
    for (const tag of filters.tags) {
      if (!entry.tags.includes(tag)) return false;
    }
  }
  return true;
}

function scorePrepared(prepared: PreparedEntry, queryText: string, queryTokens: string[]): number {
  let total = 0;
  for (const queryToken of queryTokens) {
    let bestWeighted = 0;
    const titleScore = matchTokenInField(queryToken, prepared.title);
    if (titleScore > 0) bestWeighted = Math.max(bestWeighted, titleScore * FIELD_WEIGHTS.title);

    let tagScore = 0;
    for (const tag of prepared.tags) {
      const score = matchTokenInField(queryToken, tag);
      if (score > tagScore) tagScore = score;
      if (tagScore === 1) break;
    }
    if (tagScore > 0) bestWeighted = Math.max(bestWeighted, tagScore * FIELD_WEIGHTS.tags);

    const categoryScore = matchTokenInField(queryToken, prepared.category);
    if (categoryScore > 0) {
      bestWeighted = Math.max(bestWeighted, categoryScore * FIELD_WEIGHTS.category);
    }

    const descriptionScore = matchTokenInField(queryToken, prepared.description);
    if (descriptionScore > 0) {
      bestWeighted = Math.max(bestWeighted, descriptionScore * FIELD_WEIGHTS.description);
    }

    if (bestWeighted === 0) return 0;
    total += bestWeighted;
  }

  // Phrase boosts reward exact whole-field hits and push stronger matches upward.
  if (prepared.title.text === queryText) total += 12;
  else if (queryTokens.length > 1 && prepared.title.text.includes(queryText)) total += 2;
  if (prepared.tags.some((tag) => tag.text === queryText)) total += 2.25;
  if (prepared.category.text === queryText) total += 1.5;
  return total;
}

/**
 * Rank tools against a localized free-text query. Every query token must
 * match at least one indexed field; filters are applied before ranking so an
 * empty query preserves the curated registry order.
 */
export function searchTools(
  entries: readonly ToolSearchEntry[],
  query: string,
  filters: ToolSearchFilters = {},
): ToolSearchEntry[] {
  const filtered = entries.filter((entry) => passesFilters(entry, filters));
  const queryText = normalizeSearchText(query);
  if (!queryText) return filtered.slice();
  const queryTokens = tokenizeSearchText(query);
  if (queryTokens.length === 0) return filtered.slice();
  const scored: Array<{ entry: ToolSearchEntry; score: number; index: number }> = [];
  filtered.forEach((entry, index) => {
    const prepared = prepareEntry(entry, index);
    const score = scorePrepared(prepared, queryText, queryTokens);
    if (score > 0) scored.push({ entry, score, index });
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.map((item) => item.entry);
}
