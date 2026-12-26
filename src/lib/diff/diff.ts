export type DiffMode = 'line' | 'word';
export type DiffOpType = 'equal' | 'insert' | 'delete';

export interface DiffOp {
  type: DiffOpType;
  value: string;
}

export interface DiffStats {
  insertions: number;
  deletions: number;
  unchanged: number;
}

export interface DiffResult {
  ops: DiffOp[];
  stats: DiffStats;
}

export type DiffErrorCode = 'too-large' | 'too-many';

export const MAX_DIFF_CHARS = 200_000;
export const MAX_DIFF_TOKENS = 2_000;
const MAX_DIFF_CELLS = 4_100_000;

export class DiffError extends Error {
  readonly code: DiffErrorCode;

  constructor(code: DiffErrorCode, message?: string) {
    super(message ?? `Text comparison failed: ${code}`);
    this.name = 'DiffError';
    this.code = code;
  }
}

function tokenizeLines(text: string): string[] {
  const normalized = text.replace(/\r\n?/g, '\n');
  return normalized === '' ? [] : normalized.split('\n');
}

function tokenizeWords(text: string): string[] {
  return text.match(/\s+|[\p{L}\p{N}\p{M}_]+|[^\s\p{L}\p{N}\p{M}_]+/gu) ?? [];
}

function diffTokens(a: readonly string[], b: readonly string[]): DiffOp[] {
  const n = a.length;
  const m = b.length;
  if (n === 0) return b.map((value) => ({ type: 'insert', value }));
  if (m === 0) return a.map((value) => ({ type: 'delete', value }));
  if ((n + 1) * (m + 1) > MAX_DIFF_CELLS) throw new DiffError('too-many');

  const width = m + 1;
  const dp = new Uint32Array((n + 1) * width);
  for (let i = n - 1; i >= 0; i -= 1) {
    const row = i * width;
    const next = (i + 1) * width;
    for (let j = m - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[row + j] = dp[next + j + 1]! + 1;
      } else {
        const down = dp[next + j]!;
        const right = dp[row + j + 1]!;
        dp[row + j] = down >= right ? down : right;
      }
    }
  }

  const ops: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      ops.push({ type: 'equal', value: a[i]! });
      i += 1;
      j += 1;
    } else if (dp[i * width + j + 1]! > dp[(i + 1) * width + j]!) {
      ops.push({ type: 'insert', value: b[j]! });
      j += 1;
    } else {
      ops.push({ type: 'delete', value: a[i]! });
      i += 1;
    }
  }
  while (i < n) ops.push({ type: 'delete', value: a[i++]! });
  while (j < m) ops.push({ type: 'insert', value: b[j++]! });
  return ops;
}

/** Compare two texts by lines or by lexical word/whitespace tokens. */
export function diffText(before: string, after: string, mode: DiffMode): DiffResult {
  if (mode !== 'line' && mode !== 'word') throw new RangeError('Unsupported diff mode.');
  if (before.length > MAX_DIFF_CHARS || after.length > MAX_DIFF_CHARS) {
    throw new DiffError('too-large');
  }
  const a = mode === 'line' ? tokenizeLines(before) : tokenizeWords(before);
  const b = mode === 'line' ? tokenizeLines(after) : tokenizeWords(after);
  if (a.length > MAX_DIFF_TOKENS || b.length > MAX_DIFF_TOKENS) {
    throw new DiffError('too-many');
  }
  const ops = diffTokens(a, b);
  const stats: DiffStats = { insertions: 0, deletions: 0, unchanged: 0 };
  for (const op of ops) {
    if (op.type === 'insert') stats.insertions += 1;
    else if (op.type === 'delete') stats.deletions += 1;
    else stats.unchanged += 1;
  }
  return { ops, stats };
}

/** Combine adjacent operations of the same type without changing their order. */
export function mergeDiffOps(ops: readonly DiffOp[]): DiffOp[] {
  const merged: DiffOp[] = [];
  for (const op of ops) {
    const previous = merged.at(-1);
    if (previous && previous.type === op.type) previous.value += op.value;
    else merged.push({ type: op.type, value: op.value });
  }
  return merged;
}

const REPORT_PREFIX: Record<DiffOpType, string> = {
  equal: '  ',
  insert: '+ ',
  delete: '- ',
};

/** Build a deterministic plain-text report for copy/download. */
export function buildDiffReport(result: DiffResult, mode: DiffMode): string {
  const ops = mode === 'word' ? mergeDiffOps(result.ops) : result.ops;
  return ops
    .map((op) =>
      mode === 'word'
        ? `${REPORT_PREFIX[op.type]}${JSON.stringify(op.value)}`
        : `${REPORT_PREFIX[op.type]}${op.value}`,
    )
    .join('\n');
}
