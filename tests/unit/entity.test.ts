import { describe, expect, it } from 'vitest';
import {
  ENTITY_MAX_LENGTH,
  EntityError,
  NAMED_ENTITIES,
  decodeEntities,
  encodeEntities,
} from '@/lib/entity/entity';

function catchEntityError(run: () => unknown): EntityError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(EntityError);
  return caught as EntityError;
}

describe('encodeEntities', () => {
  it('escapes the five HTML-significant characters', () => {
    expect(encodeEntities('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;');
    expect(encodeEntities('<a href="x">Tom & Jerry\'s</a>')).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; Jerry&#39;s&lt;/a&gt;',
    );
  });

  it('leaves non-ASCII text untouched unless nonAscii is enabled', () => {
    expect(encodeEntities('Xin chào 👋 日本語')).toBe('Xin chào 👋 日本語');
    expect(encodeEntities('Xin chào 👋', { nonAscii: true })).toBe(
      'Xin ch&#224;o &#128075;',
    );
    expect(encodeEntities('café', { nonAscii: true })).toBe('caf&#233;');
    expect(encodeEntities('a\u00a0b', { nonAscii: true })).toBe('a&#160;b');
  });

  it('does not double-encode ampersands inside already-escaped text', () => {
    expect(encodeEntities('&amp;')).toBe('&amp;amp;');
    expect(encodeEntities('')).toBe('');
  });

  it('throws a typed too-large error past the limit', () => {
    const atLimit = 'a'.repeat(ENTITY_MAX_LENGTH);
    expect(encodeEntities(atLimit)).toBe(atLimit);
    const error = catchEntityError(() => encodeEntities(`${atLimit}a`));
    expect(error.name).toBe('EntityError');
    expect(error.code).toBe('too-large');
  });
});

describe('decodeEntities', () => {
  it('decodes named entities and reports the count', () => {
    expect(decodeEntities('&lt;p&gt;Tom &amp; Jerry&apos;s &quot;quote&quot;&lt;/p&gt;')).toEqual({
      text: '<p>Tom & Jerry\'s "quote"</p>',
      decoded: 8,
      malformed: 0,
    });
    expect(decodeEntities('&copy; &euro; &hellip; &mdash; &nbsp;')).toEqual({
      text: '\u00a9 \u20ac \u2026 \u2014 \u00a0',
      decoded: 5,
      malformed: 0,
    });
    expect(NAMED_ENTITIES.amp).toBe('&');
    expect(NAMED_ENTITIES.quot).toBe('"');
  });

  it('decodes decimal and hexadecimal numeric references', () => {
    expect(decodeEntities('&#169; &#xA9; &#X1F600; &#65;')).toEqual({
      text: '\u00a9 \u00a9 \u{1f600} A',
      decoded: 4,
      malformed: 0,
    });
    expect(decodeEntities('&#0065;')).toEqual({ text: 'A', decoded: 1, malformed: 0 });
    expect(decodeEntities('&#128512;')).toEqual({ text: '\u{1f600}', decoded: 1, malformed: 0 });
  });

  it('decodes only once', () => {
    expect(decodeEntities('&amp;lt;')).toEqual({ text: '&lt;', decoded: 1, malformed: 0 });
  });

  it('leaves malformed, unknown and invalid references as text and counts them', () => {
    const cases: ReadonlyArray<[string, number]> = [
      ['&unknown;', 1],
      ['&amp', 1],
      ['&#;', 1],
      ['&#x;', 1],
      ['&#xZZ;', 1],
      ['&#0;', 1],
      ['&#xD800;', 1],
      ['&#1114112;', 1],
      ['&#99999999;', 1],
      ['&#x110000;', 1],
    ];
    for (const [input, malformed] of cases) {
      const result = decodeEntities(input);
      expect(result.text).toBe(input);
      expect(result.decoded).toBe(0);
      expect(result.malformed).toBe(malformed);
    }
  });

  it('keeps plain ampersands and short non-entities out of the malformed count', () => {
    expect(decodeEntities('R&D and AT&T')).toEqual({ text: 'R&D and AT&T', decoded: 0, malformed: 0 });
    expect(decodeEntities('a & b')).toEqual({ text: 'a & b', decoded: 0, malformed: 0 });
    expect(decodeEntities('')).toEqual({ text: '', decoded: 0, malformed: 0 });
  });

  it('mixes valid and invalid references in one string', () => {
    const result = decodeEntities('&lt;ok&gt; &bogus; &#x1F600; &#xD800;');
    expect(result.text).toBe('<ok> &bogus; \u{1f600} &#xD800;');
    expect(result.decoded).toBe(3);
    expect(result.malformed).toBe(2);
  });

  it('round-trips encoded text and enforces the length limit', () => {
    const sample = 'Tom & Jerry <3 "quotes" \'apostrophes\' café 👋';
    expect(decodeEntities(encodeEntities(sample)).text).toBe(sample);
    expect(decodeEntities(encodeEntities(sample, { nonAscii: true })).text).toBe(sample);
    const error = catchEntityError(() => decodeEntities('a'.repeat(ENTITY_MAX_LENGTH + 1)));
    expect(error.code).toBe('too-large');
  });
});
