import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SCHEME_BASE,
  DEFAULT_SCHEME_KIND,
  SCHEME_KINDS,
  SCHEME_SIZE,
  SchemeError,
  buildSchemeCss,
  generateScheme,
  normalizeBaseColor,
  type SchemeKind,
} from '@/lib/scheme/scheme';

const HEX = /^#[0-9A-F]{6}$/;

function catchSchemeError(run: () => unknown): SchemeError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SchemeError);
  return caught as SchemeError;
}

describe('scheme constants and errors', () => {
  it('documents kinds, palette size and defaults', () => {
    expect(SCHEME_KINDS).toEqual([
      'complementary',
      'analogous',
      'triadic',
      'splitComplementary',
      'monochromatic',
    ]);
    expect(SCHEME_SIZE).toBe(5);
    expect(DEFAULT_SCHEME_BASE).toBe('#2A9D8F');
    expect(SCHEME_KINDS).toContain(DEFAULT_SCHEME_KIND);
  });

  it('exposes name, code and message on SchemeError', () => {
    const error = new SchemeError('color');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('SchemeError');
    expect(error.code).toBe('color');
    expect(error.message.length).toBeGreaterThan(0);
    expect(new SchemeError('kind', 'Custom').message).toBe('Custom');
  });
});

describe('normalizeBaseColor', () => {
  it('accepts 3- and 6-digit hex with optional # and whitespace', () => {
    expect(normalizeBaseColor('#2a9d8f')).toBe('#2A9D8F');
    expect(normalizeBaseColor(' 2A9D8F ')).toBe('#2A9D8F');
    expect(normalizeBaseColor('#abc')).toBe('#AABBCC');
    expect(normalizeBaseColor('0f0')).toBe('#00FF00');
  });

  it('rejects invalid colors', () => {
    for (const value of ['red', '#12', '#1234', '#12345', '#12345678', 'rgb(0, 0, 0)', '', '#ggg']) {
      expect(catchSchemeError(() => normalizeBaseColor(value)).code).toBe('color');
    }
    expect(catchSchemeError(() => normalizeBaseColor(42 as unknown as string)).code).toBe('color');
  });
});

describe('generateScheme', () => {
  it('returns five valid uppercase hex swatches for every kind', () => {
    for (const kind of SCHEME_KINDS) {
      const colors = generateScheme('#2A9D8F', kind);
      expect(colors).toHaveLength(SCHEME_SIZE);
      for (const color of colors) expect(color).toMatch(HEX);
    }
  });

  it('is deterministic for the same base and kind', () => {
    for (const kind of SCHEME_KINDS) {
      expect(generateScheme('#2A9D8F', kind)).toEqual(generateScheme('#2A9D8F', kind));
      expect(generateScheme('#2a9d8f', kind)).toEqual(generateScheme('#2A9D8F', kind));
    }
  });

  it('matches the fixed recipes for the default base color', () => {
    expect(generateScheme('#2A9D8F', 'complementary')).toEqual([
      '#2A9D8F',
      '#52D1C2',
      '#16554D',
      '#9D2A37',
      '#D15261',
    ]);
    expect(generateScheme('#2A9D8F', 'analogous')).toEqual([
      '#379D2A',
      '#2A9D56',
      '#2A9D8F',
      '#2A719D',
      '#2A379D',
    ]);
    expect(generateScheme('#2A9D8F', 'triadic')).toEqual([
      '#2A9D8F',
      '#902A9D',
      '#9D902A',
      '#52D1C2',
      '#16554D',
    ]);
    expect(generateScheme('#2A9D8F', 'splitComplementary')).toEqual([
      '#2A9D8F',
      '#9D2A71',
      '#9D562A',
      '#52D1C2',
      '#16554D',
    ]);
    expect(generateScheme('#2A9D8F', 'monochromatic')).toEqual([
      '#0A2421',
      '#1A6158',
      '#2A9D8F',
      '#46CEBE',
      '#82DED3',
    ]);
  });

  it('keeps the base color exact and centered in its recipe slot', () => {
    expect(generateScheme('#2A9D8F', 'analogous')[2]).toBe('#2A9D8F');
    expect(generateScheme('#2A9D8F', 'triadic')[0]).toBe('#2A9D8F');
    expect(generateScheme('#ABCDEF', 'monochromatic')[2]).toBe('#ABCDEF');
    expect(generateScheme('#123', 'complementary')[0]).toBe('#112233');
  });

  it('keeps hue-based schemes gray for a gray base', () => {
    expect(generateScheme('#808080', 'analogous')).toEqual([
      '#808080',
      '#808080',
      '#808080',
      '#808080',
      '#808080',
    ]);
    expect(generateScheme('#808080', 'complementary')).toEqual([
      '#808080',
      '#ADADAD',
      '#525252',
      '#808080',
      '#ADADAD',
    ]);
  });

  it('clamps lightness at white and black', () => {
    expect(generateScheme('#FFFFFF', 'monochromatic')).toEqual([
      '#B3B3B3',
      '#D9D9D9',
      '#FFFFFF',
      '#FFFFFF',
      '#FFFFFF',
    ]);
    expect(generateScheme('#000000', 'monochromatic')).toEqual([
      '#000000',
      '#000000',
      '#000000',
      '#262626',
      '#4D4D4D',
    ]);
  });

  it('rejects invalid colors and unsupported kinds', () => {
    expect(catchSchemeError(() => generateScheme('red', 'analogous')).code).toBe('color');
    expect(catchSchemeError(() => generateScheme('#12345', 'triadic')).code).toBe('color');
    expect(catchSchemeError(() => generateScheme('#2A9D8F', 'tetradic' as unknown as SchemeKind)).code).toBe('kind');
  });
});

describe('buildSchemeCss', () => {
  it('writes a :root block with five numbered variables', () => {
    const css = buildSchemeCss(generateScheme('#2A9D8F', 'analogous'));
    expect(css).toBe(
      [
        ':root {',
        '  --scheme-1: #379D2A;',
        '  --scheme-2: #2A9D56;',
        '  --scheme-3: #2A9D8F;',
        '  --scheme-4: #2A719D;',
        '  --scheme-5: #2A379D;',
        '}',
      ].join('\n'),
    );
  });

  it('normalizes lowercase colors and rejects invalid palettes', () => {
    expect(buildSchemeCss(['#abc', '#000', '#fff', '#123456', '#AbCdEf'])).toContain('--scheme-1: #AABBCC;');
    expect(buildSchemeCss(['#abc', '#000', '#fff', '#123456', '#AbCdEf'])).toContain('--scheme-5: #ABCDEF;');
    expect(catchSchemeError(() => buildSchemeCss(['#000000'])).code).toBe('color');
    expect(catchSchemeError(() => buildSchemeCss([])).code).toBe('color');
    expect(
      catchSchemeError(() => buildSchemeCss(['#000000', '#000000', '#000000', '#000000', 'nope'])).code,
    ).toBe('color');
  });
});
