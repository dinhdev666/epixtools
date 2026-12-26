import { describe, expect, it } from 'vitest';
import {
  JsonFormatError,
  MAX_JSON_CHARS,
  MAX_JSON_DEPTH,
  MAX_JSON_OUTPUT_CHARS,
  formatJson,
  locateJsonError,
} from '@/lib/json/format';

function errorOf(input: string): JsonFormatError {
  try {
    formatJson(input, { mode: 'pretty', indent: 2 });
  } catch (error) {
    expect(error).toBeInstanceOf(JsonFormatError);
    return error as JsonFormatError;
  }
  throw new Error('Expected formatJson to throw');
}

describe('JSON formatting', () => {
  it('pretty-prints with two or four spaces', () => {
    const result = formatJson('{"name":"EpixTools","tools":15,"ok":true}', {
      mode: 'pretty',
      indent: 2,
    });
    expect(result.output).toBe('{\n  "name": "EpixTools",\n  "tools": 15,\n  "ok": true\n}');
    expect(result.lines).toBe(5);
    expect(result.characters).toBe(result.output!.length);
    expect(
      formatJson('{"a":1}', { mode: 'pretty', indent: 4 }).output,
    ).toBe('{\n    "a": 1\n}');
  });

  it('minifies objects, arrays, nested values and unicode escapes', () => {
    const input = '{\n  "items": [1, 2, {"label": "xin chào"}],\n  "empty": [],\n  "flag": false\n}';
    const result = formatJson(input, { mode: 'minify', indent: 2 });
    expect(result.output).toBe('{"items":[1,2,{"label":"xin chào"}],"empty":[],"flag":false}');
    expect(result.lines).toBe(1);
    expect(formatJson('"\\u0041"', { mode: 'minify', indent: 2 }).output).toBe('"\\u0041"');
  });

  it('preserves numeric and string lexemes exactly instead of rounding through JSON.parse', () => {
    const input =
      '{"big":9007199254740993,"huge":1e400,"negativeZero":-0,"escaped":"\\u0041","spaces":"a  b"}';
    expect(formatJson(input, { mode: 'minify', indent: 2 }).output).toBe(input);
    expect(formatJson('{"big":9007199254740993,"empty":{},"list":[]}', { mode: 'pretty', indent: 2 }).output).toBe(
      '{\n  "big": 9007199254740993,\n  "empty": {},\n  "list": []\n}',
    );
  });

  it('validates without producing transformed output', () => {
    const result = formatJson(' {\n  "ok": [true, null, -12.5e+2]\n} ', {
      mode: 'validate',
      indent: 2,
    });
    expect(result.output).toBeNull();
    expect(result.lines).toBe(3);
    expect(result.characters).toBe(36);
  });

  it('accepts every JSON value at the top level and preserves key order', () => {
    for (const input of ['null', 'true', 'false', '0', '-0.005', '"text"', '[]', '{}']) {
      expect(formatJson(input, { mode: 'minify', indent: 2 }).output).toBe(input);
    }
    expect(formatJson('{"z":1,"a":2}', { mode: 'minify', indent: 2 }).output).toBe(
      '{"z":1,"a":2}',
    );
  });

  it('ignores a leading byte-order mark and reports stats on normalized input', () => {
    const pretty = formatJson('\uFEFF{"a":1}', { mode: 'pretty', indent: 2 });
    expect(pretty.output).toBe('{\n  "a": 1\n}');
    const validated = formatJson('\uFEFF{"a":1}', { mode: 'validate', indent: 2 });
    expect(validated.characters).toBe(7);
    expect(validated.lines).toBe(1);
  });

  it('rejects empty, oversized, and too-deep input with specific codes', () => {
    expect(errorOf(' \n\t ').code).toBe('empty');
    expect(errorOf('\uFEFF').code).toBe('empty');
    const huge = errorOf('x'.repeat(MAX_JSON_CHARS + 1));
    expect(huge.code).toBe('size');
    expect(huge.line).toBeUndefined();
    const nested = '['.repeat(MAX_JSON_DEPTH + 1) + '0' + ']'.repeat(MAX_JSON_DEPTH + 1);
    const depth = errorOf(nested);
    expect(depth.code).toBe('depth');
    expect(depth).toMatchObject({ offset: MAX_JSON_DEPTH, line: 1, column: MAX_JSON_DEPTH + 1 });
    expect(
      formatJson('['.repeat(MAX_JSON_DEPTH) + '0' + ']'.repeat(MAX_JSON_DEPTH), {
        mode: 'minify',
        indent: 2,
      }).output,
    ).toHaveLength(MAX_JSON_DEPTH * 2 + 1);
  });

  it('rejects unsupported modes, indentation and invalid parsed values defensively', () => {
    expect(() => formatJson('{}', { mode: 'pretty', indent: 3 as never })).toThrow(RangeError);
    expect(() => formatJson('{}', { mode: 'sort' as never, indent: 2 })).toThrow(RangeError);
  });

  it('aborts oversized pretty output before unbounded allocation while minify still works', () => {
    expect(MAX_JSON_OUTPUT_CHARS).toBeGreaterThan(MAX_JSON_CHARS);
    const deepWide = (count: number) =>
      `${'['.repeat(MAX_JSON_DEPTH)}${Array.from({ length: count }, () => '0').join(',')}${']'.repeat(MAX_JSON_DEPTH)}`;
    for (const [indent, count] of [
      [2, 4000],
      [4, 2000],
    ] as const) {
      let thrown: JsonFormatError | null = null;
      try {
        formatJson(deepWide(count), { mode: 'pretty', indent });
      } catch (error) {
        thrown = error as JsonFormatError;
      }
      expect(thrown).toBeInstanceOf(JsonFormatError);
      expect(thrown).toMatchObject({ code: 'output-size' });
      expect(thrown?.line).toBeUndefined();
      expect(thrown?.column).toBeUndefined();
    }
    const minifiedInput = deepWide(4000);
    expect(formatJson(minifiedInput, { mode: 'minify', indent: 2 }).output).toBe(minifiedInput);
    const modest = formatJson(deepWide(10), { mode: 'pretty', indent: 4 });
    expect(modest.output).not.toBeNull();
    expect(modest.output!.length).toBeLessThan(MAX_JSON_OUTPUT_CHARS);
    expect(JSON.parse(modest.output!)).toEqual(JSON.parse(deepWide(10)));
  });
});

describe('JSON syntax error locations', () => {
  const cases: Array<[name: string, input: string, offset: number, line: number, column: number]> = [
    ['trailing comma in object', '{\n  "a": 1,\n}', 12, 3, 1],
    ['trailing comma in array', '[1, 2,]', 6, 1, 7],
    ['missing colon', '{\n  "a" 1\n}', 8, 2, 7],
    ['single-quoted key', "{'a': 1}", 1, 1, 2],
    ['unquoted key', '{a: 1}', 1, 1, 2],
    ['missing comma', '{"a": 1 "b": 2}', 8, 1, 9],
    ['unterminated object', '{"a": 1', 7, 1, 8],
    ['unterminated array', '[1, 2', 5, 1, 6],
    ['unterminated string', '"abc', 4, 1, 5],
    ['raw newline in string', '"a\nb"', 2, 1, 3],
    ['invalid escape', '"\\x"', 2, 1, 3],
    ['short unicode escape', '"\\u12"', 5, 1, 6],
    ['bad unicode hex', '"\\u12G4"', 5, 1, 6],
    ['leading zero', '[01]', 2, 1, 3],
    ['missing fraction digits', '[1.]', 2, 1, 3],
    ['missing exponent digits', '[1e]', 2, 1, 3],
    ['lone minus', '[-]', 1, 1, 2],
    ['leading plus', '[+1]', 1, 1, 2],
    ['bad literal', '[tru]', 1, 1, 2],
    ['literal suffix in array', '[truex]', 5, 1, 6],
    ['comment', '// note\n{}', 0, 1, 1],
    ['trailing content', '{} {}', 3, 1, 4],
    ['two top-level values', 'true false', 5, 1, 6],
    ['non-breaking space as whitespace', '{\u00a0}', 1, 1, 2],
    ['CRLF line reporting', '{\r\n  "a":,\r\n}', 9, 2, 7],
  ];

  for (const [name, input, offset, line, column] of cases) {
    it(`pinpoints ${name}`, () => {
      expect(locateJsonError(input)).toEqual({ offset, line, column });
      let thrown: JsonFormatError | null = null;
      try {
        formatJson(input, { mode: 'pretty', indent: 2 });
      } catch (error) {
        thrown = error as JsonFormatError;
      }
      expect(thrown).toBeInstanceOf(JsonFormatError);
      expect(thrown).toMatchObject({ code: 'invalid', offset, line, column });
    });
  }

  it('returns null only for valid strict JSON', () => {
    expect(locateJsonError('{"a":[1,true,null,"x\\n\\u0041"]}')).toBeNull();
    expect(locateJsonError('\uFEFF [ -0, 1.25, 3e-2 ] ')).toBeNull();
    expect(locateJsonError('')).not.toBeNull();
  });
});
