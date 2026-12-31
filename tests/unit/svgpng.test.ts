import { describe, expect, it } from 'vitest';
import {
  MAX_OUTPUT_WIDTH,
  MAX_SVG_BYTES,
  SVG_DEFAULT_HEIGHT,
  SVG_DEFAULT_WIDTH,
  SvgPngError,
  computeTargetDimensions,
  normalizePngBackground,
  parseSvgDimensions,
  parseSvgLength,
  sanitizeSvg,
  validateSvgFile,
} from '@/lib/svgpng/svgpng';

function expectCode(action: () => unknown, code: string): void {
  let caught: unknown;
  try {
    action();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(SvgPngError);
  expect((caught as SvgPngError).code).toBe(code);
}

describe('SVG sanitizer', () => {
  it('keeps safe shapes, groups, gradients, text and local references', () => {
    const input = [
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10">',
      '<defs><linearGradient id="g"><stop offset="0" stop-color="#f00"/></linearGradient></defs>',
      '<g fill="url(#g)"><rect x="1" y="1" width="4" height="4" rx="1"/>',
      '<path d="M0 0 L10 10 Z"/><circle cx="5" cy="5" r="2"/></g>',
      '<text x="2" y="9">Hello &amp; world</text>',
      '<use href="#g"/></svg>',
    ].join('');
    const result = sanitizeSvg(input);
    expect(result.removedElements).toEqual([]);
    expect(result.removedAttributes).toBe(0);
    expect(result.svg).toContain('<linearGradient id="g">');
    expect(result.svg).toContain('fill="url(#g)"');
    expect(result.svg).toContain('<rect x="1" y="1" width="4" height="4" rx="1"/>');
    expect(result.svg).toContain('<path d="M0 0 L10 10 Z"/>');
    expect(result.svg).toContain('<text x="2" y="9">Hello &amp; world</text>');
    expect(result.svg).toContain('<use href="#g"/>');
  });

  it('drops scripts, event handlers, foreignObject and executable URLs', () => {
    const input = [
      '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">',
      '<script>alert("x")</script>',
      '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml"><script>alert(2)</script></div></foreignObject>',
      '<rect width="10" height="10" onclick="alert(3)" onMouseOver="alert(4)" fill="red"/>',
      '<a href="javascript:alert(5)"><circle cx="1" cy="1" r="1"/></a>',
      '<use xlink:href="https://evil.example/sprite.svg#x"/>',
      '<image href="https://evil.example/track.png" width="1" height="1"/>',
      '<rect width="1" height="1" fill="url(https://evil.example/f.svg#x)"/>',
      '</svg>',
    ].join('');
    const result = sanitizeSvg(input);
    expect(result.svg).not.toMatch(/script|onload|onclick|onmouseover|foreignObject|javascript:|evil\.example/i);
    expect(result.svg).toContain('<rect width="10" height="10" fill="red"/>');
    expect(result.svg).toContain('</svg>');
    expect(result.removedElements).toEqual(
      expect.arrayContaining(['script', 'foreignobject', 'a', 'image']),
    );
    expect(result.removedAttributes).toBeGreaterThanOrEqual(5);
  });

  it('catches entity-obfuscated schemes and control characters', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<a href="java&#115;cript:alert(1)"><rect/></a>' +
      '<rect fill="url(\u0009javascript:alert(1))"/>' +
      '<rect style="fill:url(https://evil.example/x)"/>' +
      '<path onclick="x" d="M0 0"/>' +
      '</svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).not.toMatch(/javascript:|evil\.example|onclick/i);
    expect(result.svg).toContain('<rect/>');
    expect(result.svg).toContain('<path d="M0 0"/>');
  });

  it('sanitizes style elements and style attributes without dropping local url()', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg"><style>' +
      '@import url("https://evil.example/a.css"); .a { fill: red; }' +
      '.b { background: url(https://evil.example/x.png); }' +
      '.c { fill: url(#grad); }' +
      '</style><rect class="a" style="fill: blue; stroke: url(#grad)"/></svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).not.toMatch(/@import|evil\.example/);
    expect(result.svg).toContain('.a { fill: red; }');
    expect(result.svg).toContain('fill: url(#grad)');
    expect(result.svg).toContain('style="fill: blue; stroke: url(#grad)"');
    expect(result.svg).toContain('<rect class="a"');
  });

  it('drops CSS escape tricks and image-set() references', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<style>.x { background: \\75rl(https://evil.example/a.png); }</style>' +
      '<rect style="background-image: image-set(\'https://evil.example/b.png\' 1x)" width="2"/>' +
      '<circle r="1" fill="red"/></svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).not.toMatch(/evil\.example|75rl|image-set/i);
    expect(result.svg).toContain('<circle r="1" fill="red"/>');
  });

  it('rejects CSS-escaped url() bypasses in presentation attributes', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="4" height="4" fill="u\\72l(https://example.invalid/p.svg#p)"/>' +
      '<circle r="1" fill="&#92;75rl(https://example.invalid/x)"/>' +
      '<path d="M0 0" filter="url(https://evil.example/f.svg#f)"/>' +
      '<rect width="2" height="2" fill="url(#ok)"/>' +
      '</svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).not.toMatch(/example\.invalid|evil\.example|72l|75rl/i);
    expect(result.svg).toContain('<rect width="2" height="2" fill="url(#ok)"/>');
    expect(result.svg).toContain('<path d="M0 0"/>');
    expect(result.removedAttributes).toBe(3);
  });

  it('drops attributes outside the inert SVG allowlist', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="2" height="2" foo="bar" aria-label="ok" data-x="1"/></svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).toContain('aria-label="ok"');
    expect(result.svg).toContain('data-x="1"');
    expect(result.svg).not.toContain('foo=');
    expect(result.removedAttributes).toBe(1);
  });

  it('drops comments, XML declarations, DOCTYPE and CDATA wrappers', () => {
    const input =
      '<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY x "boom">]>' +
      '<svg xmlns="http://www.w3.org/2000/svg"><!-- hidden -->' +
      '<text><![CDATA[<script>alert(1)</script>]]></text></svg>';
    const result = sanitizeSvg(input);
    expect(result.svg.startsWith('<svg')).toBe(true);
    expect(result.svg).not.toContain('hidden');
    expect(result.svg).not.toContain('<!DOCTYPE');
    expect(result.svg).not.toContain('<script>');
    expect(result.svg).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('handles disallowed subtrees while keeping sibling content', () => {
    const input =
      '<svg xmlns="http://www.w3.org/2000/svg">' +
      '<g><script><g><rect/></g></script><rect width="2"/></g><circle r="1"/></svg>';
    const result = sanitizeSvg(input);
    expect(result.svg).toBe(
      '<svg xmlns="http://www.w3.org/2000/svg"><g><rect width="2"/></g><circle r="1"/></svg>',
    );
  });

  it('supports self-closing and nested allowed elements', () => {
    const input = '<svg xmlns="http://www.w3.org/2000/svg"><g><g><path d="M0 0"/></g></g></svg>';
    expect(sanitizeSvg(input).svg).toBe(input);
  });

  it('rejects empty input, non-SVG roots and malformed XML', () => {
    expectCode(() => sanitizeSvg(''), 'empty');
    expectCode(() => sanitizeSvg('   '), 'empty');
    expectCode(() => sanitizeSvg('<div>hi</div>'), 'not-svg');
    expect(() => sanitizeSvg('<svg><g></svg>'), 'malformed');
    expectCode(() => sanitizeSvg('<svg><rect></svg>'), 'malformed');
    expectCode(() => sanitizeSvg('<svg><rect></g></svg>'), 'malformed');
    expectCode(() => sanitizeSvg('<svg><!-- unterminated'), 'malformed');
    expectCode(() => sanitizeSvg('<svg><g></g></svg><svg></svg>'), 'malformed');
  });

  it('rejects sources over the 5 MB byte ceiling', () => {
    const huge = '<svg>' + 'x'.repeat(MAX_SVG_BYTES) + '</svg>';
    expectCode(() => sanitizeSvg(huge), 'too-large');
  });
});

describe('SVG dimensions', () => {
  it('parses absolute lengths with units', () => {
    expect(parseSvgLength('100')).toBe(100);
    expect(parseSvgLength(' 100px ')).toBe(100);
    expect(parseSvgLength('72pt')).toBeCloseTo(96, 5);
    expect(parseSvgLength('1in')).toBe(96);
    expect(parseSvgLength('2.54cm')).toBeCloseTo(96, 5);
    expect(parseSvgLength('25.4mm')).toBeCloseTo(96, 5);
    expect(parseSvgLength('1pc')).toBe(16);
    expect(parseSvgLength('50%')).toBeNull();
    expect(parseSvgLength('0')).toBeNull();
    expect(parseSvgLength('-5')).toBeNull();
    expect(parseSvgLength('auto')).toBeNull();
    expect(parseSvgLength('10em')).toBeNull();
    expect(parseSvgLength('')).toBeNull();
  });

  it('prefers width/height attributes, then viewBox, then the 300×150 default', () => {
    const fromAttrs = parseSvgDimensions('<svg width="120px" height="80" viewBox="0 0 60 40"></svg>');
    expect(fromAttrs).toMatchObject({ width: 120, height: 80, source: 'attributes' });
    expect(fromAttrs.viewBox).toEqual([0, 0, 60, 40]);
    expect(fromAttrs.aspectRatio).toBeCloseTo(1.5, 5);

    const fromViewBox = parseSvgDimensions('<svg viewBox="10 20 300 150"></svg>');
    expect(fromViewBox).toMatchObject({ width: 300, height: 150, source: 'viewBox' });

    const percent = parseSvgDimensions('<svg width="100%" height="100%" viewBox="0 0 64 32"></svg>');
    expect(percent).toMatchObject({ width: 64, height: 32, source: 'viewBox' });

    const fallback = parseSvgDimensions('<svg></svg>');
    expect(fallback).toMatchObject({
      width: SVG_DEFAULT_WIDTH,
      height: SVG_DEFAULT_HEIGHT,
      source: 'default',
      viewBox: null,
    });

    const onlyWidth = parseSvgDimensions('<svg width="200" viewBox="0 0 50 25"></svg>');
    expect(onlyWidth).toMatchObject({ width: 50, height: 25, source: 'viewBox' });

    const badViewBox = parseSvgDimensions('<svg viewBox="0 0 0 10"></svg>');
    expect(badViewBox.source).toBe('default');

    const quoted = parseSvgDimensions("<svg width='40' height='20'></svg>");
    expect(quoted).toMatchObject({ width: 40, height: 20, source: 'attributes' });
  });

  it('throws on empty SVG source', () => {
    expect(() => parseSvgDimensions(''), 'empty');
  });

  it('computes output dimensions while keeping the aspect ratio', () => {
    expect(computeTargetDimensions({ width: 200, height: 100 }, 800)).toEqual({
      width: 800,
      height: 400,
    });
    expect(computeTargetDimensions({ width: 100, height: 300 }, 256)).toEqual({
      width: 256,
      height: 768,
    });
    expect(computeTargetDimensions({ width: 1000, height: 1 }, 16)).toEqual({
      width: 16,
      height: 1,
    });
    expectCode(
      () => computeTargetDimensions({ width: 1, height: 10000 }, MAX_OUTPUT_WIDTH),
      'size',
    );
    for (const bad of [0, 15, 4097, 100.5, Number.NaN]) {
      expectCode(() => computeTargetDimensions({ width: 10, height: 10 }, bad), 'size');
    }
    expectCode(() => computeTargetDimensions({ width: 0, height: 10 }, 100), 'size');
    expectCode(() => computeTargetDimensions({ width: -1, height: 10 }, 100), 'size');
  });
});

describe('SVG file validation and background', () => {
  it('accepts SVG MIME or .svg extension within 5 MB', () => {
    expect(validateSvgFile({ name: 'a.svg', type: 'image/svg+xml', size: 10 })).toBe('ok');
    expect(validateSvgFile({ name: 'a.svg', type: '', size: 10 })).toBe('ok');
    expect(validateSvgFile({ name: 'a.svg', type: 'text/plain', size: 10 })).toBe('type');
    expect(validateSvgFile({ name: 'a.png', type: 'image/png', size: 10 })).toBe('type');
    expect(validateSvgFile({ name: 'a.svg', type: 'image/svg+xml', size: MAX_SVG_BYTES + 1 })).toBe(
      'size',
    );
    expect(validateSvgFile({ name: 'a.svg', type: 'image/svg+xml', size: MAX_SVG_BYTES })).toBe(
      'ok',
    );
  });

  it('normalizes transparent or hex backgrounds', () => {
    expect(normalizePngBackground(null)).toBeNull();
    expect(normalizePngBackground('#AbC')).toBe('#aabbcc');
    expect(normalizePngBackground('112233')).toBe('#112233');
    expect(normalizePngBackground(' #FFFFFF ')).toBe('#ffffff');
    expectCode(() => normalizePngBackground('red'), 'color');
    expectCode(() => normalizePngBackground('#gggggg'), 'color');
    expectCode(() => normalizePngBackground('"><script>'), 'color');
  });
});
