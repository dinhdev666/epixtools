export const MAX_JSON_CHARS = 2_000_000;
export const MAX_JSON_DEPTH = 512;
export const MAX_JSON_OUTPUT_CHARS = 4_000_000;

export type JsonMode = 'pretty' | 'minify' | 'validate';
export type JsonIndent = 2 | 4;
export type JsonErrorCode = 'empty' | 'size' | 'depth' | 'output-size' | 'invalid';

export interface JsonPosition {
  offset: number;
  line: number;
  column: number;
}

export class JsonFormatError extends Error {
  readonly code: JsonErrorCode;
  readonly offset?: number;
  readonly line?: number;
  readonly column?: number;

  constructor(code: JsonErrorCode, position?: JsonPosition, message?: string) {
    super(message ?? `JSON processing failed: ${code}`);
    this.name = 'JsonFormatError';
    this.code = code;
    if (position) {
      this.offset = position.offset;
      this.line = position.line;
      this.column = position.column;
    }
  }
}

export interface JsonOptions {
  mode: JsonMode;
  indent: JsonIndent;
}

export interface JsonResult {
  mode: JsonMode;
  /** Formatted or minified text; null for Validate. */
  output: string | null;
  lines: number;
  characters: number;
}

type ScanFailure = { ok: false; code: 'invalid' | 'depth'; offset: number };
type ScanOutcome = { ok: true; end: number } | ScanFailure;

function stripBom(text: string): string {
  return text.startsWith('\uFEFF') ? text.slice(1) : text;
}

export function positionAt(text: string, offset: number): JsonPosition {
  const target = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let column = 1;
  for (let index = 0; index < target; index += 1) {
    const char = text[index]!;
    if (char === '\r') {
      if (text[index + 1] === '\n' && index + 1 < target) index += 1;
      line += 1;
      column = 1;
    } else if (char === '\n') {
      line += 1;
      column = 1;
    } else {
      column += 1;
    }
  }
  return { offset: target, line, column };
}

function isWhitespace(char: string | undefined): boolean {
  return char === ' ' || char === '\t' || char === '\n' || char === '\r';
}

function isHex(char: string | undefined): boolean {
  return char !== undefined && /^[0-9a-fA-F]$/.test(char);
}

function fail(offset: number, code: 'invalid' | 'depth' = 'invalid'): ScanFailure {
  return { ok: false, code, offset };
}

function scanString(text: string, start: number): ScanOutcome {
  let index = start + 1;
  while (index < text.length) {
    const char = text[index]!;
    if (char === '"') return { ok: true, end: index + 1 };
    if (char === '\\') {
      const escape = text[index + 1];
      if (escape === undefined) return fail(text.length);
      if ('"\\/bfnrt'.includes(escape)) {
        index += 2;
        continue;
      }
      if (escape === 'u') {
        for (let hexIndex = 1; hexIndex <= 4; hexIndex += 1) {
          if (!isHex(text[index + 1 + hexIndex])) return fail(index + 1 + hexIndex);
        }
        index += 6;
        continue;
      }
      return fail(index + 1);
    }
    if (char.charCodeAt(0) < 0x20) return fail(index);
    index += 1;
  }
  return fail(text.length);
}

function scanNumber(text: string, start: number): ScanOutcome {
  let index = start;
  if (text[index] === '-') index += 1;
  if (text[index] === '0') {
    index += 1;
  } else if (text[index] !== undefined && text[index]! >= '1' && text[index]! <= '9') {
    index += 1;
    while (text[index] !== undefined && text[index]! >= '0' && text[index]! <= '9') index += 1;
  } else {
    return fail(start);
  }
  if (text[index] === '.') {
    index += 1;
    const fractionStart = index;
    while (text[index] !== undefined && text[index]! >= '0' && text[index]! <= '9') index += 1;
    if (index === fractionStart) return { ok: true, end: fractionStart - 1 };
  }
  if (text[index] === 'e' || text[index] === 'E') {
    const exponentStart = index;
    index += 1;
    if (text[index] === '+' || text[index] === '-') index += 1;
    const digitsStart = index;
    while (text[index] !== undefined && text[index]! >= '0' && text[index]! <= '9') index += 1;
    if (index === digitsStart) return { ok: true, end: exponentStart };
  }
  return { ok: true, end: index };
}

function scanValue(text: string, start: number, depth: number): ScanOutcome {
  let index = start;
  while (index < text.length && isWhitespace(text[index])) index += 1;
  if (index >= text.length) return fail(index);
  const char = text[index]!;
  if (char === '{') return scanObject(text, index, depth);
  if (char === '[') return scanArray(text, index, depth);
  if (char === '"') return scanString(text, index);
  if (char === '-' || (char >= '0' && char <= '9')) return scanNumber(text, index);
  for (const literal of ['true', 'false', 'null']) {
    if (text.startsWith(literal, index)) return { ok: true, end: index + literal.length };
  }
  return fail(index);
}

function scanObject(text: string, start: number, depth: number): ScanOutcome {
  const nextDepth = depth + 1;
  if (nextDepth > MAX_JSON_DEPTH) return fail(start, 'depth');
  let index = start + 1;
  const skip = () => {
    while (index < text.length && isWhitespace(text[index])) index += 1;
  };
  skip();
  if (text[index] === '}') return { ok: true, end: index + 1 };
  for (;;) {
    if (text[index] !== '"') return fail(index);
    const key = scanString(text, index);
    if (!key.ok) return key;
    index = key.end;
    skip();
    if (text[index] !== ':') return fail(index);
    index += 1;
    const value = scanValue(text, index, nextDepth);
    if (!value.ok) return value;
    index = value.end;
    skip();
    if (text[index] === ',') {
      index += 1;
      skip();
      continue;
    }
    if (text[index] === '}') return { ok: true, end: index + 1 };
    return fail(index);
  }
}

function scanArray(text: string, start: number, depth: number): ScanOutcome {
  const nextDepth = depth + 1;
  if (nextDepth > MAX_JSON_DEPTH) return fail(start, 'depth');
  let index = start + 1;
  const skip = () => {
    while (index < text.length && isWhitespace(text[index])) index += 1;
  };
  skip();
  if (text[index] === ']') return { ok: true, end: index + 1 };
  for (;;) {
    const value = scanValue(text, index, nextDepth);
    if (!value.ok) return value;
    index = value.end;
    skip();
    if (text[index] === ',') {
      index += 1;
      skip();
      continue;
    }
    if (text[index] === ']') return { ok: true, end: index + 1 };
    return fail(index);
  }
}

function scanDocument(text: string): ScanOutcome {
  let index = 0;
  while (index < text.length && isWhitespace(text[index])) index += 1;
  if (index >= text.length) return fail(index);
  const root = scanValue(text, index, 0);
  if (!root.ok) return root;
  index = root.end;
  while (index < text.length && isWhitespace(text[index])) index += 1;
  if (index !== text.length) return fail(index);
  return { ok: true, end: index };
}

/** Locate the first strict-JSON syntax or nesting-depth problem, or null when valid. */
export function locateJsonError(text: string): JsonPosition | null {
  const normalized = stripBom(text);
  const outcome = scanDocument(normalized);
  return outcome.ok ? null : positionAt(normalized, outcome.offset);
}

function countLines(text: string): number {
  if (text.length === 0) return 0;
  return text.split(/\r\n|\r|\n/).length;
}

type JsonToken =
  | { type: 'open' | 'close' | 'comma' | 'colon'; raw: string }
  | { type: 'scalar'; raw: string };

const PUNCTUATION = new Set(['{', '}', '[', ']', ',', ':', ' ']);

/** Split already-validated strict JSON into lexical tokens without decoding values. */
function tokenizeJson(text: string): JsonToken[] {
  const tokens: JsonToken[] = [];
  let index = 0;
  while (index < text.length) {
    const char = text[index]!;
    if (isWhitespace(char)) {
      index += 1;
      continue;
    }
    if (char === '"') {
      const start = index;
      index += 1;
      while (index < text.length) {
        if (text[index] === '\\') {
          index += 2;
          continue;
        }
        if (text[index] === '"') {
          index += 1;
          break;
        }
        index += 1;
      }
      tokens.push({ type: 'scalar', raw: text.slice(start, index) });
      continue;
    }
    if (char === '{' || char === '[') {
      tokens.push({ type: 'open', raw: char });
      index += 1;
      continue;
    }
    if (char === '}' || char === ']') {
      tokens.push({ type: 'close', raw: char });
      index += 1;
      continue;
    }
    if (char === ',') {
      tokens.push({ type: 'comma', raw: char });
      index += 1;
      continue;
    }
    if (char === ':') {
      tokens.push({ type: 'colon', raw: char });
      index += 1;
      continue;
    }
    const start = index;
    while (index < text.length) {
      const next = text[index]!;
      if (isWhitespace(next) || PUNCTUATION.has(next) || next === '"') break;
      index += 1;
    }
    tokens.push({ type: 'scalar', raw: text.slice(start, index) });
  }
  return tokens;
}

function matchingPair(open: JsonToken | undefined, close: JsonToken | undefined): boolean {
  return (
    open?.type === 'open' &&
    close?.type === 'close' &&
    ((open.raw === '{' && close.raw === '}') || (open.raw === '[' && close.raw === ']'))
  );
}

/** Re-indent tokens while copying every string/number/literal lexeme verbatim. */
function prettyPrintTokens(tokens: readonly JsonToken[], indent: JsonIndent): string {
  const unit = ' '.repeat(indent);
  let depth = 0;
  let output = '';
  const append = (piece: string) => {
    if (output.length + piece.length > MAX_JSON_OUTPUT_CHARS) {
      throw new JsonFormatError(
        'output-size',
        undefined,
        'Formatted JSON exceeds the safe output limit.',
      );
    }
    output += piece;
  };
  tokens.forEach((token, index) => {
    if (token.type === 'open') {
      append(token.raw);
      if (!matchingPair(token, tokens[index + 1])) {
        depth += 1;
        append(`\n${unit.repeat(depth)}`);
      }
    } else if (token.type === 'close') {
      if (!matchingPair(tokens[index - 1], token)) {
        depth -= 1;
        append(`\n${unit.repeat(depth)}`);
      }
      append(token.raw);
    } else if (token.type === 'comma') {
      append(`,\n${unit.repeat(depth)}`);
    } else if (token.type === 'colon') {
      append(': ');
    } else {
      append(token.raw);
    }
  });
  return output;
}

/** Format, minify, or validate strict JSON entirely in memory. */
export function formatJson(text: string, options: JsonOptions): JsonResult {
  const { mode, indent } = options;
  if (mode !== 'pretty' && mode !== 'minify' && mode !== 'validate') {
    throw new RangeError('Unsupported JSON mode.');
  }
  if (mode === 'pretty' && indent !== 2 && indent !== 4) {
    throw new RangeError('Indentation must be 2 or 4 spaces.');
  }
  const normalized = stripBom(text);
  if (normalized.length > MAX_JSON_CHARS) {
    throw new JsonFormatError('size', undefined, 'JSON input exceeds the character limit.');
  }
  if (normalized.trim().length === 0) {
    throw new JsonFormatError('empty', undefined, 'Paste some JSON first.');
  }
  const outcome = scanDocument(normalized);
  if (!outcome.ok) {
    const position = positionAt(normalized, outcome.offset);
    throw new JsonFormatError(
      outcome.code,
      position,
      outcome.code === 'depth' ? 'JSON nesting exceeds the depth limit.' : 'Invalid JSON syntax.',
    );
  }
  if (mode === 'validate') {
    return { mode, output: null, lines: countLines(normalized), characters: normalized.length };
  }
  const tokens = tokenizeJson(normalized);
  const output =
    mode === 'pretty'
      ? prettyPrintTokens(tokens, indent)
      : tokens.map((token) => token.raw).join('');
  if (output.length > MAX_JSON_OUTPUT_CHARS) {
    throw new JsonFormatError('output-size', undefined, 'Formatted JSON exceeds the safe output limit.');
  }
  return { mode, output, lines: countLines(output), characters: output.length };
}
