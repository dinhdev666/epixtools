import { describe, expect, it } from 'vitest';
import {
  CASE_MAX_CHARS,
  CASE_MODES,
  convertCase,
  type CaseMode,
} from '@/lib/case/case';

describe('case constants', () => {
  it('exposes the eight modes in a stable order', () => {
    expect(CASE_MODES).toEqual([
      'upper',
      'lower',
      'title',
      'sentence',
      'camel',
      'pascal',
      'snake',
      'kebab',
    ]);
    const modes: readonly CaseMode[] = CASE_MODES;
    expect(modes).toHaveLength(8);
    expect(CASE_MAX_CHARS).toBe(200_000);
  });
});

describe('convertCase: upper and lower', () => {
  it('changes case across Unicode text while preserving punctuation and separators', () => {
    expect(convertCase('Xin chào Việt Nam! Đà Nẵng 2026.', 'upper')).toBe(
      'XIN CHÀO VIỆT NAM! ĐÀ NẴNG 2026.',
    );
    expect(convertCase('XIN CHÀO VIỆT NAM! ĐÀ NẴNG 2026.', 'lower')).toBe(
      'xin chào việt nam! đà nẵng 2026.',
    );
    expect(convertCase('đ', 'upper')).toBe('Đ');
    expect(convertCase('Đ', 'lower')).toBe('đ');
    expect(convertCase('hello,   world!', 'upper')).toBe('HELLO,   WORLD!');
  });
});

describe('convertCase: title', () => {
  it('capitalizes each word and lowercases the rest', () => {
    expect(convertCase('hello world', 'title')).toBe('Hello World');
    expect(convertCase('XIN CHÀO VIỆT NAM', 'title')).toBe('Xin Chào Việt Nam');
    expect(convertCase('Đà Nẵng', 'title')).toBe('Đà Nẵng');
  });

  it('treats apostrophes inside words as part of the word', () => {
    expect(convertCase("don't stop believing", 'title')).toBe("Don't Stop Believing");
    expect(convertCase('don’t stop', 'title')).toBe('Don’t Stop');
  });

  it('preserves separators, punctuation and surrounding whitespace', () => {
    expect(convertCase('  multiple   spaces  ', 'title')).toBe('  Multiple   Spaces  ');
    expect(convertCase('hello,   world!', 'title')).toBe('Hello,   World!');
    expect(convertCase('hello—world foo_bar-baz', 'title')).toBe('Hello—World Foo_Bar-Baz');
  });

  it('capitalizes the first letter even when a word starts with digits', () => {
    expect(convertCase('123abc', 'title')).toBe('123Abc');
  });
});

describe('convertCase: sentence', () => {
  it('capitalizes the start and each sentence after terminal punctuation and whitespace', () => {
    expect(convertCase('hello world. this is a test! really? yes… done', 'sentence')).toBe(
      'Hello world. This is a test! Really? Yes… Done',
    );
    expect(convertCase('WHAT?! REALLY.', 'sentence')).toBe('What?! Really.');
    expect(convertCase('line one.\nline two.', 'sentence')).toBe('Line one.\nLine two.');
    expect(convertCase('no terminal punctuation', 'sentence')).toBe('No terminal punctuation');
  });

  it('preserves whitespace and does not split decimals or unspaced punctuation', () => {
    expect(convertCase('  leading whitespace stays', 'sentence')).toBe(
      '  Leading whitespace stays',
    );
    expect(convertCase('3.14 is pi', 'sentence')).toBe('3.14 is pi');
    expect(convertCase('HELLO. 3 APPLES ARE HERE', 'sentence')).toBe('Hello. 3 apples are here');
    expect(convertCase('HELLO.WORLD', 'sentence')).toBe('Hello.world');
  });

  it('handles Vietnamese letters', () => {
    expect(convertCase('đà nẵng. xin chào!', 'sentence')).toBe('Đà nẵng. Xin chào!');
  });
});

describe('convertCase: camel, pascal, snake and kebab', () => {
  it('joins lowercase words with the mode-specific convention', () => {
    expect(convertCase('hello world', 'camel')).toBe('helloWorld');
    expect(convertCase('hello world', 'pascal')).toBe('HelloWorld');
    expect(convertCase('hello world', 'snake')).toBe('hello_world');
    expect(convertCase('hello world', 'kebab')).toBe('hello-world');
  });

  it('splits camelCase, acronym and separator boundaries', () => {
    expect(convertCase('helloWorld', 'snake')).toBe('hello_world');
    expect(convertCase('XMLHttpRequest', 'camel')).toBe('xmlHttpRequest');
    expect(convertCase('XMLHttpRequest', 'pascal')).toBe('XmlHttpRequest');
    expect(convertCase('XMLHttpRequest', 'snake')).toBe('xml_http_request');
    expect(convertCase('XMLHttpRequest', 'kebab')).toBe('xml-http-request');
    expect(convertCase('getHTTPResponseCode', 'camel')).toBe('getHttpResponseCode');
    expect(convertCase('getHTTPResponseCode', 'snake')).toBe('get_http_response_code');
    expect(convertCase('foo_bar-baz', 'camel')).toBe('fooBarBaz');
    expect(convertCase('foo_bar-baz', 'pascal')).toBe('FooBarBaz');
    expect(convertCase('foo_bar-baz', 'snake')).toBe('foo_bar_baz');
    expect(convertCase('foo_bar-baz', 'kebab')).toBe('foo-bar-baz');
  });

  it('handles digits next to case boundaries', () => {
    expect(convertCase('version 2 update', 'camel')).toBe('version2Update');
    expect(convertCase('version 2 update', 'pascal')).toBe('Version2Update');
    expect(convertCase('version 2 update', 'snake')).toBe('version_2_update');
    expect(convertCase('v2Beta', 'snake')).toBe('v2_beta');
    expect(convertCase('HTML5Parser', 'kebab')).toBe('html5-parser');
  });

  it('handles Vietnamese words with diacritics', () => {
    expect(convertCase('Xin chào Việt Nam', 'camel')).toBe('xinChàoViệtNam');
    expect(convertCase('Xin chào Việt Nam', 'pascal')).toBe('XinChàoViệtNam');
    expect(convertCase('Xin chào Việt Nam', 'snake')).toBe('xin_chào_việt_nam');
    expect(convertCase('Xin chào Việt Nam', 'kebab')).toBe('xin-chào-việt-nam');
    expect(convertCase('xinChào', 'pascal')).toBe('XinChào');
    expect(convertCase('xinChào', 'snake')).toBe('xin_chào');
  });

  it('drops punctuation and returns an empty string when there are no words', () => {
    expect(convertCase('Hello, world! (again)', 'camel')).toBe('helloWorldAgain');
    expect(convertCase('Hello, world! (again)', 'pascal')).toBe('HelloWorldAgain');
    expect(convertCase('Hello, world! (again)', 'snake')).toBe('hello_world_again');
    expect(convertCase('Hello, world! (again)', 'kebab')).toBe('hello-world-again');
    expect(convertCase('   \t\n', 'camel')).toBe('');
    expect(convertCase('   \t\n', 'pascal')).toBe('');
    expect(convertCase('   \t\n', 'snake')).toBe('');
    expect(convertCase('   \t\n', 'kebab')).toBe('');
    expect(convertCase('---___!!!', 'camel')).toBe('');
    expect(convertCase('---___!!!', 'snake')).toBe('');
  });
});

describe('convertCase: empty and boundary input', () => {
  it('returns an empty string for empty input in every mode', () => {
    for (const mode of CASE_MODES) {
      expect(convertCase('', mode)).toBe('');
    }
  });

  it('preserves whitespace-only input in the modes that keep separators', () => {
    const whitespace = '   \t\n';
    expect(convertCase(whitespace, 'upper')).toBe(whitespace);
    expect(convertCase(whitespace, 'lower')).toBe(whitespace);
    expect(convertCase(whitespace, 'title')).toBe(whitespace);
    expect(convertCase(whitespace, 'sentence')).toBe(whitespace);
  });

  it('processes input at the documented 200,000 character boundary', () => {
    const max = 'a'.repeat(CASE_MAX_CHARS);
    expect(convertCase(max, 'upper')).toBe('A'.repeat(CASE_MAX_CHARS));
    expect(convertCase(max, 'camel')).toBe(max);
    expect(convertCase(max, 'title')).toHaveLength(CASE_MAX_CHARS);
    expect(convertCase(max, 'title').startsWith('A')).toBe(true);
  });
});
