/** Pure line-toolkit transforms: trim, filter, dedupe, sort, reverse, and number lines. */

export const LINES_MAX_CHARS = 200_000;
export const LINES_SORT_MODES = ['none', 'asc', 'desc', 'length'] as const;
export type LinesSortMode = (typeof LINES_SORT_MODES)[number];
export const LINES_DOWNLOAD_FILENAME = 'lines.txt';

export interface LinesOptions {
  sort: LinesSortMode;
  dedupe: boolean;
  removeEmpty: boolean;
  trim: boolean;
  reverse: boolean;
  numbered: boolean;
}

export const LINES_DEFAULT_OPTIONS: LinesOptions = {
  sort: 'none',
  dedupe: false,
  removeEmpty: false,
  trim: false,
  reverse: false,
  numbered: false,
};

export interface LinesStats {
  lines: number;
  chars: number;
}

export interface LinesResult {
  lines: string[];
  text: string;
  stats: LinesStats;
}

export type LinesErrorCode = 'too-large' | 'invalid-sort';

export class LinesError extends Error {
  readonly code: LinesErrorCode;

  constructor(code: LinesErrorCode) {
    super(code);
    this.name = 'LinesError';
    this.code = code;
  }
}

function compareCodeUnits(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Split input on CRLF/LF/CR (dropping the single trailing newline artifact), then
 * trim, drop empty lines, dedupe keeping the first, sort, reverse, and number in that order.
 */
export function processLines(input: string, options: Partial<LinesOptions> = {}): LinesResult {
  if (input.length > LINES_MAX_CHARS) throw new LinesError('too-large');
  const sort = options.sort ?? LINES_DEFAULT_OPTIONS.sort;
  if (!(LINES_SORT_MODES as readonly string[]).includes(sort)) {
    throw new LinesError('invalid-sort');
  }
  const trim = options.trim ?? LINES_DEFAULT_OPTIONS.trim;
  const removeEmpty = options.removeEmpty ?? LINES_DEFAULT_OPTIONS.removeEmpty;
  const dedupe = options.dedupe ?? LINES_DEFAULT_OPTIONS.dedupe;
  const reverse = options.reverse ?? LINES_DEFAULT_OPTIONS.reverse;
  const numbered = options.numbered ?? LINES_DEFAULT_OPTIONS.numbered;

  let lines = input.split(/\r\n|\r|\n/);
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (trim) lines = lines.map((line) => line.trim());
  if (removeEmpty) lines = lines.filter((line) => line.length > 0);
  if (dedupe) {
    const seen = new Set<string>();
    lines = lines.filter((line) => {
      if (seen.has(line)) return false;
      seen.add(line);
      return true;
    });
  }
  if (sort === 'asc') lines = [...lines].sort(compareCodeUnits);
  else if (sort === 'desc') lines = [...lines].sort((a, b) => compareCodeUnits(b, a));
  else if (sort === 'length') lines = [...lines].sort((a, b) => a.length - b.length);
  if (reverse) lines = [...lines].reverse();
  if (numbered) lines = lines.map((line, index) => `${index + 1}. ${line}`);

  const text = lines.join('\n');
  return { lines, text, stats: { lines: lines.length, chars: text.length } };
}
