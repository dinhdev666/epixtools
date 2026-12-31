export const MIN_PASSWORD_LENGTH = 8;
export const MAX_PASSWORD_LENGTH = 128;
export const DEFAULT_PASSWORD_LENGTH = 20;
export const MIN_WORD_COUNT = 4;
export const MAX_WORD_COUNT = 20;
export const DEFAULT_WORD_COUNT = 8;

export const PASSWORD_SYMBOLS = '!@#$%^&*()-_=+[]{};:,.?';

const WORD_SOURCE =
  'able acid acre aged also amid arch area army atom aunt away baby back bake ball ' +
  'band bank bare bark barn base bath beam bean bear beat bell belt bend bike bird ' +
  'blue boat body bold bone book boot bowl bulb bulk bush cafe cage cake calm camp ' +
  'card care cart case cash cast cave cell cent chat chef chip city clay clip club ' +
  'coal coat code coin cold cook cool copy cord cork corn cost crab crew crop cube ' +
  'cute dark data date dawn deck deep deer desk dial dice diet disk dock door dove ' +
  'down draw drum duck dune dust duty each east easy echo edge edit else emit epic ' +
  'even ever exam exit face fact fade fair fall fame farm fast fern file fill film ' +
  'find fine fire fish five flag flat flow foam fold folk food foot fork form fort ' +
  'four free frog fuel full game gate gift girl give glow gold good gray grow half ' +
  'hall hand hard hare harm harp hawk head heal heat hero hill hint hold home hope ' +
  'horn hour idea idle iron item jade jazz join joke jump just keen keep kelp kind ' +
  'king kite knee knit knot lake lamp land lane lark lava lawn leaf lean leap left ' +
  'lens life lift lime line link lion list live loaf loan lock loft long look loop ' +
  'lord lose loud love luck lump mail main make mane many map mark mask mast maze ' +
  'meal mean meat meet melt memo mend menu mesh mild mile milk mill mind mine navy';

/** 256 short English words: exactly 8 bits of entropy per word. */
export const PASSPHRASE_WORDS: readonly string[] = Object.freeze(WORD_SOURCE.split(' '));

export type StrengthLevel = 'weak' | 'fair' | 'good' | 'strong';
export type RandomInt = (maxExclusive: number) => number;
export type PasswordErrorCode = 'no-class' | 'length' | 'too-short' | 'word-count' | 'rng';

export class PasswordError extends Error {
  readonly code: PasswordErrorCode;

  constructor(code: PasswordErrorCode, message?: string) {
    super(message ?? `Password generation failed: ${code}`);
    this.name = 'PasswordError';
    this.code = code;
  }
}

export interface PasswordOptions {
  length: number;
  lowercase: boolean;
  uppercase: boolean;
  numbers: boolean;
  symbols: boolean;
  excludeAmbiguous?: boolean;
}

export interface PassphraseOptions {
  wordCount: number;
  separator: string;
  capitalize: boolean;
  includeNumber: boolean;
}

const LOWERCASE = 'abcdefghijklmnopqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const NUMBERS = '0123456789';
const AMBIGUOUS = /[0O1lI]/g;
const UINT32_RANGE = 0x1_0000_0000;

function cleanSet(source: string, excludeAmbiguous: boolean): string {
  return excludeAmbiguous ? source.replace(AMBIGUOUS, '') : source;
}

function characterSets(options: PasswordOptions): string[] {
  const exclude = options.excludeAmbiguous === true;
  const sets: string[] = [];
  if (options.lowercase) sets.push(cleanSet(LOWERCASE, exclude));
  if (options.uppercase) sets.push(cleanSet(UPPERCASE, exclude));
  if (options.numbers) sets.push(cleanSet(NUMBERS, exclude));
  if (options.symbols) sets.push(PASSWORD_SYMBOLS);
  return sets;
}

/** Cryptographically secure uniform integer in [0, maxExclusive). */
export function secureRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0 || maxExclusive > UINT32_RANGE) {
    throw new RangeError('Random bound must be a whole number from 1 to 2^32.');
  }
  if (maxExclusive === 1) return 0;
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (!cryptoApi || typeof cryptoApi.getRandomValues !== 'function') {
    throw new PasswordError('rng', 'Secure random number generation is unavailable.');
  }
  const limit = Math.floor(UINT32_RANGE / maxExclusive) * maxExclusive;
  const buffer = new Uint32Array(1);
  for (;;) {
    cryptoApi.getRandomValues(buffer);
    const value = buffer[0]!;
    if (value < limit) return value % maxExclusive;
  }
}

function pick(maxExclusive: number, randomInt: RandomInt): number {
  const value = randomInt(maxExclusive);
  if (!Number.isInteger(value) || value < 0 || value >= maxExclusive) {
    throw new PasswordError('rng', 'Random source returned an out-of-range value.');
  }
  return value;
}

const MAX_REJECTION_ATTEMPTS = 1024;

function coversAllClasses(chars: readonly string[], sets: readonly string[]): boolean {
  const covered = new Set<number>();
  for (const char of chars) {
    for (let index = 0; index < sets.length; index += 1) {
      if (sets[index]!.includes(char)) covered.add(index);
    }
  }
  return covered.size === sets.length;
}

/** Count length-long pool strings that contain at least one character from every class. */
function coveredPasswordCount(sets: readonly string[], length: number): number {
  const poolSize = sets.reduce((total, set) => total + set.length, 0);
  let count = Math.pow(poolSize, length);
  for (let mask = 1; mask < 1 << sets.length; mask += 1) {
    let removed = 0;
    let bits = 0;
    for (let index = 0; index < sets.length; index += 1) {
      if (mask & (1 << index)) {
        removed += sets[index]!.length;
        bits += 1;
      }
    }
    const term = Math.pow(poolSize - removed, length);
    count += bits % 2 === 0 ? term : -term;
  }
  return count;
}

/**
 * Generate a uniformly random password containing every enabled character class.
 * Every character is drawn from the full pool and whole candidates are rejected
 * until all classes appear, so every valid password is equally likely.
 */
export function generatePassword(
  options: PasswordOptions,
  randomInt: RandomInt = secureRandomInt,
): string {
  if (!Number.isInteger(options.length) || options.length < MIN_PASSWORD_LENGTH || options.length > MAX_PASSWORD_LENGTH) {
    throw new PasswordError('length');
  }
  const sets = characterSets(options);
  if (sets.length === 0) throw new PasswordError('no-class');
  if (options.length < sets.length) throw new PasswordError('too-short');

  const pool = sets.join('');
  for (let attempt = 0; attempt < MAX_REJECTION_ATTEMPTS; attempt += 1) {
    const candidate: string[] = [];
    for (let index = 0; index < options.length; index += 1) {
      candidate.push(pool[pick(pool.length, randomInt)]!);
    }
    if (coversAllClasses(candidate, sets)) return candidate.join('');
  }
  // ponytail: a pathological random source never covered every class; fall back
  // to the guaranteed-class builder. Under a uniform CSPRNG this is ~1e-300.
  const chars: string[] = [];
  for (const set of sets) chars.push(set[pick(set.length, randomInt)]!);
  while (chars.length < options.length) chars.push(pool[pick(pool.length, randomInt)]!);
  for (let index = chars.length - 1; index > 0; index -= 1) {
    const swapIndex = pick(index + 1, randomInt);
    [chars[index], chars[swapIndex]] = [chars[swapIndex]!, chars[index]!];
  }
  return chars.join('');
}

/** Generate a memorable passphrase from the built-in 256-word list. */
export function generatePassphrase(
  options: PassphraseOptions,
  randomInt: RandomInt = secureRandomInt,
): string {
  if (!Number.isInteger(options.wordCount) || options.wordCount < MIN_WORD_COUNT || options.wordCount > MAX_WORD_COUNT) {
    throw new PasswordError('word-count');
  }
  const words: string[] = [];
  for (let index = 0; index < options.wordCount; index += 1) {
    const word = PASSPHRASE_WORDS[pick(PASSPHRASE_WORDS.length, randomInt)]!;
    words.push(options.capitalize ? word[0]!.toUpperCase() + word.slice(1) : word);
  }
  if (options.includeNumber) {
    words[words.length - 1] = `${words[words.length - 1]}${pick(10, randomInt)}`;
  }
  return words.join(options.separator);
}

/**
 * Entropy of the generator's distribution: uniformly chosen pool strings that
 * cover every enabled class, counted by inclusion-exclusion.
 */
export function estimatePasswordEntropy(options: PasswordOptions): number {
  if (!Number.isFinite(options.length) || options.length <= 0) return 0;
  const sets = characterSets(options);
  if (sets.length === 0) return 0;
  const validCount = coveredPasswordCount(sets, options.length);
  return validCount > 1 ? Math.log2(validCount) : 0;
}

/** Entropy from word selection; capitalization and separators are deterministic transforms. */
export function estimatePassphraseEntropy(options: PassphraseOptions): number {
  if (!Number.isFinite(options.wordCount) || options.wordCount <= 0) return 0;
  return options.wordCount * Math.log2(PASSPHRASE_WORDS.length) + (options.includeNumber ? Math.log2(10) : 0);
}

export function classifyStrength(bits: number): StrengthLevel {
  if (!Number.isFinite(bits) || bits < 40) return 'weak';
  if (bits < 60) return 'fair';
  if (bits < 80) return 'good';
  return 'strong';
}
