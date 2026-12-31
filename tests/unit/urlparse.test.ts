import { describe, expect, it } from 'vitest';
import {
  URLPARSE_MAX_CHARS,
  UrlParseError,
  buildQueryString,
  buildUrl,
  parseUrl,
} from '@/lib/urlparse/urlparse';

function codeOf(action: () => unknown): string | null {
  try {
    action();
  } catch (caught) {
    return caught instanceof UrlParseError ? caught.code : null;
  }
  return null;
}

describe('parseUrl', () => {
  it('parses protocol, host, port, path, hash, and query rows', () => {
    const parsed = parseUrl(
      'https://user:pass@example.com:8443/a/b?x=1&x=2&flag&empty=#frag',
    );
    expect(parsed).toMatchObject({
      scheme: 'https',
      protocol: 'https:',
      host: 'example.com:8443',
      hostname: 'example.com',
      port: '8443',
      pathname: '/a/b',
      hash: '#frag',
    });
    expect(parsed.href).toContain('user:pass@example.com:8443/a/b');
    expect(parsed.params).toEqual([
      { key: 'x', value: '1' },
      { key: 'x', value: '2' },
      { key: 'flag', value: '' },
      { key: 'empty', value: '' },
    ]);
  });

  it('decodes query values and normalizes scheme and host casing', () => {
    const parsed = parseUrl('  HTTPS://Example.COM/Path?q=hello+world&p=a%26b#Top  ');
    expect(parsed.scheme).toBe('https');
    expect(parsed.host).toBe('example.com');
    expect(parsed.pathname).toBe('/Path');
    expect(parsed.hash).toBe('#Top');
    expect(parsed.params).toEqual([
      { key: 'q', value: 'hello world' },
      { key: 'p', value: 'a&b' },
    ]);
  });

  it('drops default ports and supplies the normalized root path', () => {
    const parsed = parseUrl('https://example.com:443');
    expect(parsed.port).toBe('');
    expect(parsed.host).toBe('example.com');
    expect(parsed.pathname).toBe('/');
    expect(parsed.params).toEqual([]);
  });

  it('accepts common schemes beyond http(s)', () => {
    expect(parseUrl('ftp://files.example.com/x').scheme).toBe('ftp');
    expect(parseUrl('ftps://files.example.com/x').scheme).toBe('ftps');
    expect(parseUrl('ws://example.com/socket').scheme).toBe('ws');
    expect(parseUrl('wss://example.com/socket').scheme).toBe('wss');
    const mailto = parseUrl('mailto:user@example.com?subject=Hi');
    expect(mailto.scheme).toBe('mailto');
    expect(mailto.host).toBe('');
    expect(mailto.params).toEqual([{ key: 'subject', value: 'Hi' }]);
    expect(parseUrl('tel:+123456').scheme).toBe('tel');
  });

  it('rejects empty and oversized input', () => {
    expect(codeOf(() => parseUrl(''))).toBe('empty');
    expect(codeOf(() => parseUrl('   '))).toBe('empty');
    expect(codeOf(() => parseUrl(`https://example.com/${'a'.repeat(URLPARSE_MAX_CHARS)}`))).toBe(
      'too-long',
    );
  });

  it('rejects missing and unsupported schemes', () => {
    expect(codeOf(() => parseUrl('example.com/path'))).toBe('missing-scheme');
    expect(codeOf(() => parseUrl('//example.com/path'))).toBe('missing-scheme');
    expect(codeOf(() => parseUrl('javascript:alert(1)'))).toBe('unsupported-scheme');
    expect(codeOf(() => parseUrl('data:text/plain,hi'))).toBe('unsupported-scheme');
    expect(codeOf(() => parseUrl('file:///etc/passwd'))).toBe('unsupported-scheme');
  });

  it('rejects malformed host-based URLs and whitespace', () => {
    expect(codeOf(() => parseUrl('http:example.com'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://exa mple.com'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://example.com/a b'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://example.com:99999/'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://example.com\\path'))).toBe('invalid-url');
    expect(codeOf(() => parseUrl('https://example.com/\u0000'))).toBe('invalid-url');
  });
});

describe('buildQueryString', () => {
  it('returns an empty string for no rows or only blank rows', () => {
    expect(buildQueryString([])).toBe('');
    expect(buildQueryString([{ key: '', value: '' }, { key: '', value: '' }])).toBe('');
  });

  it('encodes keys and values and preserves order and duplicates', () => {
    expect(
      buildQueryString([
        { key: 'a b', value: 'c&d=e' },
        { key: 'a b', value: '' },
        { key: '', value: 'x' },
      ]),
    ).toBe('a+b=c%26d%3De&a+b=&=x');
    expect(buildQueryString([{ key: 'q', value: 'xin chào' }])).toBe('q=xin+ch%C3%A0o');
  });
});

describe('buildUrl', () => {
  it('replaces the query while keeping path, port, and hash', () => {
    const parsed = parseUrl('https://example.com:8443/a/b?x=1#frag');
    expect(buildUrl(parsed, [{ key: 'q', value: 'hello world' }])).toBe(
      'https://example.com:8443/a/b?q=hello+world#frag',
    );
    expect(buildUrl(parsed, [{ key: 'a', value: '1' }, { key: 'a', value: '2' }])).toBe(
      'https://example.com:8443/a/b?a=1&a=2#frag',
    );
  });

  it('removes the query when no rows remain', () => {
    const parsed = parseUrl('https://example.com/path?x=1#frag');
    expect(buildUrl(parsed, [])).toBe('https://example.com/path#frag');
    expect(buildUrl(parsed, [{ key: '', value: '' }])).toBe('https://example.com/path#frag');
  });

  it('round-trips unchanged parameters', () => {
    const parsed = parseUrl('https://example.com/a?x=1&y=2#h');
    expect(buildUrl(parsed, parsed.params)).toBe(parsed.href);
  });

  it('adds a query to URLs that had none', () => {
    const parsed = parseUrl('https://example.com');
    expect(buildUrl(parsed, [{ key: 'a', value: '1' }])).toBe('https://example.com/?a=1');
  });

  it('rebuilds non-host schemes such as mailto', () => {
    const parsed = parseUrl('mailto:user@example.com?subject=Hi');
    expect(buildUrl(parsed, [{ key: 'subject', value: 'Hello there' }])).toBe(
      'mailto:user@example.com?subject=Hello+there',
    );
  });
});
