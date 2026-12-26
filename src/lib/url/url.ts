export type UrlMode = 'component' | 'full';

export const URL_MAX_LENGTH = 100_000;

export type UrlErrorCode = 'too-large' | 'invalid';

const URL_ERROR_MESSAGES: Record<UrlErrorCode, string> = {
  'too-large': 'Input exceeds the 100,000 character limit.',
  invalid: 'Input contains a malformed percent-encoded sequence.',
};

export class UrlError extends Error {
  readonly code: UrlErrorCode;

  constructor(code: UrlErrorCode, message?: string) {
    super(message ?? URL_ERROR_MESSAGES[code]);
    this.name = 'UrlError';
    this.code = code;
  }
}

function assertWithinLimit(text: string): void {
  if (text.length > URL_MAX_LENGTH) throw new UrlError('too-large');
}

export function encodeUrl(text: string, mode: UrlMode): string {
  assertWithinLimit(text);
  if (text.length === 0) return '';
  try {
    return mode === 'component' ? encodeURIComponent(text) : encodeURI(text);
  } catch (error) {
    if (error instanceof URIError) throw new UrlError('invalid');
    throw error;
  }
}

export function decodeUrl(text: string, mode: UrlMode): string {
  assertWithinLimit(text);
  if (text.length === 0) return '';
  try {
    return mode === 'component' ? decodeURIComponent(text) : decodeURI(text);
  } catch (error) {
    if (error instanceof URIError) throw new UrlError('invalid');
    throw error;
  }
}
