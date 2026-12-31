/**
 * Pure HTML entity encoding and decoding helpers.
 * No DOM or Node APIs, so the module runs unchanged in tests and browsers.
 */

export type EntityErrorCode = 'too-large';

/** Longest input the studio will process, in UTF-16 code units. */
export const ENTITY_MAX_LENGTH = 500_000;

const ENTITY_ERROR_MESSAGES: Record<EntityErrorCode, string> = {
  'too-large': 'Input exceeds the 500,000 character limit.',
};

/** Typed failure so callers can map the size limit separately from decode hints. */
export class EntityError extends Error {
  readonly code: EntityErrorCode;

  constructor(code: EntityErrorCode, message?: string) {
    super(message ?? ENTITY_ERROR_MESSAGES[code]);
    this.name = 'EntityError';
    this.code = code;
  }
}

const BASIC_ENCODE = new Map<string, string>([
  ['&', '&amp;'],
  ['<', '&lt;'],
  ['>', '&gt;'],
  ['"', '&quot;'],
  ["'", '&#39;'],
]);

/** Common named character references the decoder understands (without & and ;). */
export const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: '\u00a0',
  copy: '\u00a9',
  reg: '\u00ae',
  trade: '\u2122',
  hellip: '\u2026',
  mdash: '\u2014',
  ndash: '\u2013',
  lsquo: '\u2018',
  rsquo: '\u2019',
  ldquo: '\u201c',
  rdquo: '\u201d',
  laquo: '\u00ab',
  raquo: '\u00bb',
  bull: '\u2022',
  middot: '\u00b7',
  times: '\u00d7',
  divide: '\u00f7',
  plusmn: '\u00b1',
  deg: '\u00b0',
  euro: '\u20ac',
  pound: '\u00a3',
  yen: '\u00a5',
  cent: '\u00a2',
  sect: '\u00a7',
  para: '\u00b6',
  frac12: '\u00bd',
  frac14: '\u00bc',
  frac34: '\u00be',
  sup2: '\u00b2',
  sup3: '\u00b3',
  micro: '\u00b5',
  alpha: '\u03b1',
  beta: '\u03b2',
  gamma: '\u03b3',
  pi: '\u03c0',
  omega: '\u03c9',
  larr: '\u2190',
  uarr: '\u2191',
  rarr: '\u2192',
  darr: '\u2193',
  harr: '\u2194',
  check: '\u2713',
  star: '\u2606',
};

function assertLength(text: string): void {
  if (text.length > ENTITY_MAX_LENGTH) throw new EntityError('too-large');
}

/**
 * Escape the five HTML-significant characters. When `nonAscii` is true every
 * character outside ASCII is written as a decimal numeric reference too.
 */
export function encodeEntities(text: string, options: { nonAscii?: boolean } = {}): string {
  assertLength(text);
  const nonAscii = options.nonAscii === true;
  let output = '';
  for (const char of text) {
    const basic = BASIC_ENCODE.get(char);
    if (basic !== undefined) {
      output += basic;
      continue;
    }
    const codePoint = char.codePointAt(0) ?? 0;
    output += nonAscii && codePoint > 0x7f ? `&#${codePoint};` : char;
  }
  return output;
}

export interface DecodeEntitiesResult {
  text: string;
  /** Number of references that were converted. */
  decoded: number;
  /** Number of entity-like sequences left as plain text (malformed, unknown or invalid code points). */
  malformed: number;
}

const ENTITY_CANDIDATE = /&(#[xX][0-9a-fA-F]*|#[0-9]*|[a-zA-Z][a-zA-Z0-9]*)(;?)/g;

function resolveEntity(body: string, hasSemicolon: boolean): string | null {
  if (body.startsWith('#')) {
    if (!hasSemicolon) return null;
    const isHex = body[1] === 'x' || body[1] === 'X';
    const digits = body.slice(isHex ? 2 : 1);
    if (digits.length === 0 || digits.length > (isHex ? 6 : 7)) return null;
    const codePoint = Number.parseInt(digits, isHex ? 16 : 10);
    if (!Number.isInteger(codePoint) || codePoint <= 0 || codePoint > 0x10ffff) return null;
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) return null;
    return String.fromCodePoint(codePoint);
  }
  if (!hasSemicolon) return null;
  if (!Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, body)) return null;
  return NAMED_ENTITIES[body] ?? null;
}

/**
 * Decode common named references and decimal/hex numeric references.
 * Malformed, unknown or invalid sequences are left untouched and counted.
 */
export function decodeEntities(text: string): DecodeEntitiesResult {
  assertLength(text);
  let decoded = 0;
  let malformed = 0;
  const output = text.replace(ENTITY_CANDIDATE, (match, body: string, semicolon: string) => {
    const resolved = resolveEntity(body, semicolon === ';');
    if (resolved !== null) {
      decoded += 1;
      return resolved;
    }
    if (semicolon === ';' || body.length > 1) malformed += 1;
    return match;
  });
  return { text: output, decoded, malformed };
}
