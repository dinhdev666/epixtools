import { describe, expect, it } from 'vitest';
import {
  URL_MAX_LENGTH,
  UrlError,
  decodeUrl,
  encodeUrl,
  type UrlErrorCode,
  type UrlMode,
} from '@/lib/url/url';

function catchUrlError(run: () => unknown): UrlError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(UrlError);
  return caught as UrlError;
}

describe('UrlError', () => {
  it('exposes name, code and a default or custom message', () => {
    const error = new UrlError('too-large');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('UrlError');
    expect(error.code).toBe('too-large');
    expect(error.message.length).toBeGreaterThan(0);

    const custom = new UrlError('invalid', 'Malformed escape');
    expect(custom.code).toBe('invalid');
    expect(custom.message).toBe('Malformed escape');
  });

  it('supports both documented error codes', () => {
    const codes: UrlErrorCode[] = ['too-large', 'invalid'];
    expect(codes.map((code) => new UrlError(code).code)).toEqual(codes);
  });
});

describe('URL limits', () => {
  it('documents a 100,000 character input cap', () => {
    expect(URL_MAX_LENGTH).toBe(100_000);
  });

  it('accepts input exactly at the limit and rejects one character more', () => {
    const max = 'a'.repeat(URL_MAX_LENGTH);
    const over = `${max}a`;
    const modes: UrlMode[] = ['component', 'full'];

    for (const mode of modes) {
      expect(encodeUrl(max, mode)).toBe(max);
      expect(decodeUrl(max, mode)).toBe(max);
      expect(catchUrlError(() => encodeUrl(over, mode)).code).toBe('too-large');
      expect(catchUrlError(() => decodeUrl(over, mode)).code).toBe('too-large');
    }
  });

  it('checks the length before attempting to decode', () => {
    const malformedButHuge = '%'.repeat(URL_MAX_LENGTH + 1);
    expect(catchUrlError(() => decodeUrl(malformedButHuge, 'component')).code).toBe('too-large');
    expect(catchUrlError(() => decodeUrl(malformedButHuge, 'full')).code).toBe('too-large');
  });
});

describe('encodeUrl', () => {
  it('encodes spaces, Vietnamese diacritics and emoji in component mode', () => {
    expect(encodeUrl('hello world', 'component')).toBe('hello%20world');
    expect(encodeUrl('Tiếng Việt', 'component')).toBe('Ti%E1%BA%BFng%20Vi%E1%BB%87t');
    expect(encodeUrl('😀', 'component')).toBe('%F0%9F%98%80');
  });

  it('escapes reserved characters in component mode but not in full mode', () => {
    expect(encodeUrl('a/b?c=d&e#f', 'component')).toBe('a%2Fb%3Fc%3Dd%26e%23f');
    expect(encodeUrl('a/b?c=d&e#f', 'full')).toBe('a/b?c=d&e#f');
    expect(encodeUrl('https://example.com/a b?q=x&y=1#top', 'full')).toBe(
      'https://example.com/a%20b?q=x&y=1#top',
    );
  });

  it('escapes literal percent signs instead of rejecting them', () => {
    expect(encodeUrl('100%', 'component')).toBe('100%25');
    expect(encodeUrl('100%', 'full')).toBe('100%25');
    expect(encodeUrl('%E0%A4%A', 'component')).toBe('%25E0%25A4%25A');
    expect(encodeUrl('%E0%A4%A', 'full')).toBe('%25E0%25A4%25A');
  });

  it('returns an empty string for empty input in both modes', () => {
    expect(encodeUrl('', 'component')).toBe('');
    expect(encodeUrl('', 'full')).toBe('');
  });

  it('wraps lone-surrogate URIError failures as invalid UrlErrors', () => {
    for (const mode of ['component', 'full'] as const) {
      const error = catchUrlError(() => encodeUrl('a\uD800b', mode));
      expect(error.code).toBe('invalid');
    }
  });
});

describe('decodeUrl', () => {
  it('decodes component-encoded Vietnamese, emoji and reserved characters', () => {
    expect(decodeUrl('Ti%E1%BA%BFng%20Vi%E1%BB%87t', 'component')).toBe('Tiếng Việt');
    expect(decodeUrl('%F0%9F%98%80', 'component')).toBe('😀');
    expect(decodeUrl('a%2Fb%3Fc%3Dd%26e%23f', 'component')).toBe('a/b?c=d&e#f');
  });

  it('leaves reserved escapes untouched in full mode', () => {
    expect(decodeUrl('a%3Fb%2Fc', 'full')).toBe('a%3Fb%2Fc');
    expect(decodeUrl('a%3Fb%2Fc', 'component')).toBe('a?b/c');
    expect(decodeUrl('https://example.com/a%20b?q=x&y=1', 'full')).toBe(
      'https://example.com/a b?q=x&y=1',
    );
  });

  it('round-trips arbitrary text in both modes', () => {
    const samples = ['Xin chào 👋', 'a/b?c=d&e#f', '100% done', "~!@#$%^&*()_+'", 'line one\nline two'];
    const modes: UrlMode[] = ['component', 'full'];
    for (const sample of samples) {
      for (const mode of modes) {
        expect(decodeUrl(encodeUrl(sample, mode), mode)).toBe(sample);
      }
    }
  });

  it('rejects malformed percent escapes with an invalid error in both modes', () => {
    const malformed = ['%E0%A4%A', '%', '%GG', '%C0%AF'];
    const modes: UrlMode[] = ['component', 'full'];
    for (const sample of malformed) {
      for (const mode of modes) {
        const error = catchUrlError(() => decodeUrl(sample, mode));
        expect(error.code).toBe('invalid');
      }
    }
  });

  it('returns an empty string for empty input in both modes', () => {
    expect(decodeUrl('', 'component')).toBe('');
    expect(decodeUrl('', 'full')).toBe('');
  });
});
