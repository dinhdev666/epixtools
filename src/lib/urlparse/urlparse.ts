/** Pure absolute-URL parsing and query-string rebuilding. No network access. */

export const URLPARSE_MAX_CHARS = 8_192;
export const URLPARSE_HOST_SCHEMES = ['http', 'https', 'ws', 'wss', 'ftp', 'ftps'] as const;
export const URLPARSE_OTHER_SCHEMES = ['mailto', 'tel'] as const;
export const URLPARSE_SCHEMES = [...URLPARSE_HOST_SCHEMES, ...URLPARSE_OTHER_SCHEMES] as const;

export type UrlParseErrorCode =
  | 'empty'
  | 'too-long'
  | 'missing-scheme'
  | 'unsupported-scheme'
  | 'invalid-url'
  | 'missing-host';

export class UrlParseError extends Error {
  readonly code: UrlParseErrorCode;

  constructor(code: UrlParseErrorCode) {
    super(code);
    this.name = 'UrlParseError';
    this.code = code;
  }
}

export interface QueryParam {
  key: string;
  value: string;
}

export interface ParsedUrl {
  href: string;
  scheme: string;
  protocol: string;
  host: string;
  hostname: string;
  port: string;
  pathname: string;
  hash: string;
  params: QueryParam[];
}

const SCHEME_PATTERN = /^([a-zA-Z][a-zA-Z0-9+.-]*):([\s\S]*)$/;

/** Reject whitespace, control characters, and backslashes before handing the URL to the parser. */
function hasForbiddenChars(value: string): boolean {
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f || char === '\\' || /\s/.test(char)) return true;
  }
  return false;
}

/** Parse a trimmed absolute URL, rejecting whitespace, unknown schemes, and missing hosts. */
export function parseUrl(raw: string): ParsedUrl {
  const input = raw.trim();
  if (input.length === 0) throw new UrlParseError('empty');
  if (input.length > URLPARSE_MAX_CHARS) throw new UrlParseError('too-long');
  if (hasForbiddenChars(input)) throw new UrlParseError('invalid-url');
  const schemeMatch = SCHEME_PATTERN.exec(input);
  if (!schemeMatch) throw new UrlParseError('missing-scheme');
  const schemeRaw = schemeMatch[1];
  if (!schemeRaw) throw new UrlParseError('missing-scheme');
  const scheme = schemeRaw.toLowerCase();
  if (!(URLPARSE_SCHEMES as readonly string[]).includes(scheme)) {
    throw new UrlParseError('unsupported-scheme');
  }
  const isHostScheme = (URLPARSE_HOST_SCHEMES as readonly string[]).includes(scheme);
  if (isHostScheme && !(schemeMatch[2] ?? '').startsWith('//')) {
    throw new UrlParseError('invalid-url');
  }
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new UrlParseError('invalid-url');
  }
  if (isHostScheme && url.hostname.length === 0) throw new UrlParseError('missing-host');
  const params: QueryParam[] = [];
  url.searchParams.forEach((value, key) => {
    params.push({ key, value });
  });
  return {
    href: url.href,
    scheme,
    protocol: `${scheme}:`,
    host: url.host,
    hostname: url.hostname,
    port: url.port,
    pathname: url.pathname,
    hash: url.hash,
    params,
  };
}

/** Serialize query rows, skipping fully blank rows added in the editor. */
export function buildQueryString(params: readonly QueryParam[]): string {
  const search = new URLSearchParams();
  for (const param of params) {
    if (param.key === '' && param.value === '') continue;
    search.append(param.key, param.value);
  }
  return search.toString();
}

/** Rebuild a parsed URL with the edited query rows while keeping path, port, and hash. */
export function buildUrl(parsed: ParsedUrl, params: readonly QueryParam[]): string {
  const url = new URL(parsed.href);
  const query = buildQueryString(params);
  url.search = query === '' ? '' : `?${query}`;
  return url.href;
}
