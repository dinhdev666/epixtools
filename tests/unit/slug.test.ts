import { describe, expect, it } from 'vitest';
import {
  SLUG_MAX_INPUT,
  SLUG_MAX_LENGTH,
  SlugError,
  slugify,
} from '@/lib/slug/slug';

function codeOf(action: () => unknown): string | null {
  try {
    action();
  } catch (caught) {
    return caught instanceof SlugError ? caught.code : null;
  }
  return null;
}

describe('slugify', () => {
  it('lowercases, replaces punctuation with hyphens, and trims separators', () => {
    expect(slugify('  Hello, World!  ')).toBe('hello-world');
    expect(slugify('already-a-slug')).toBe('already-a-slug');
    expect(slugify('foo___bar---baz')).toBe('foo-bar-baz');
    expect(slugify('A.B/C\\D')).toBe('a-b-c-d');
  });

  it('strips combining diacritics and transliterates Vietnamese đ/Đ', () => {
    expect(slugify('Xin chào Việt Nam — Đà Nẵng 2026')).toBe('xin-chao-viet-nam-da-nang-2026');
    expect(slugify('Café déjà vu')).toBe('cafe-deja-vu');
    expect(slugify('Crème brûlée')).toBe('creme-brulee');
    expect(slugify('Đ')).toBe('d');
    expect(slugify('đ')).toBe('d');
  });

  it('transliterates common accented Latin letters that NFD does not decompose', () => {
    expect(slugify('Straße & Æther — Œuvre')).toBe('strasse-aether-oeuvre');
    expect(slugify('Łódź, Øresund, Þingvellir')).toBe('lodz-oresund-thingvellir');
    expect(slugify('İstanbul ışık')).toBe('istanbul-isik');
  });

  it('supports underscore separators and preserves case when lowercase is off', () => {
    expect(slugify('Hello World', { separator: '_' })).toBe('hello_world');
    expect(slugify('Hello, World!', { lowercase: false })).toBe('Hello-World');
    expect(slugify('Đà Nẵng', { lowercase: false })).toBe('Da-Nang');
    expect(slugify('Æther Œuvre', { lowercase: false })).toBe('AEther-OEuvre');
    expect(slugify('Hello World', { separator: '_', lowercase: false })).toBe('Hello_World');
  });

  it('applies maximum length and drops a trailing separator left by truncation', () => {
    expect(slugify('hello world again', { maxLength: 10 })).toBe('hello-worl');
    expect(slugify('hello world', { maxLength: 6 })).toBe('hello');
    expect(slugify('abc', { maxLength: 1 })).toBe('a');
    expect(slugify('hello world', { maxLength: SLUG_MAX_LENGTH })).toBe('hello-world');
    expect(slugify('hello world', { maxLength: null })).toBe('hello-world');
  });

  it('drops characters without an ASCII transliteration', () => {
    expect(slugify('你好 世界')).toBe('');
    expect(slugify('🔥 fire 🔥')).toBe('fire');
    expect(slugify('!!!')).toBe('');
    expect(slugify('')).toBe('');
  });

  it('is idempotent for already generated slugs', () => {
    const once = slugify('Xin chào, Đà Nẵng!');
    expect(slugify(once)).toBe(once);
  });

  it('accepts input at the size limit and rejects larger input', () => {
    expect(slugify('a'.repeat(SLUG_MAX_INPUT))).toHaveLength(SLUG_MAX_INPUT);
    expect(codeOf(() => slugify('a'.repeat(SLUG_MAX_INPUT + 1)))).toBe('too-large');
  });

  it('validates separator and max length options', () => {
    expect(codeOf(() => slugify('a', { separator: '!' as unknown as '-' }))).toBe(
      'invalid-separator',
    );
    expect(codeOf(() => slugify('a', { maxLength: 0 }))).toBe('invalid-max-length');
    expect(codeOf(() => slugify('a', { maxLength: SLUG_MAX_LENGTH + 1 }))).toBe(
      'invalid-max-length',
    );
    expect(codeOf(() => slugify('a', { maxLength: 1.5 }))).toBe('invalid-max-length');
    expect(codeOf(() => slugify('a', { maxLength: Number.NaN }))).toBe('invalid-max-length');
  });
});
