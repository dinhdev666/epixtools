import { normalizeGtmContainerId } from './config';

const GTM_SCRIPT_BASE = 'https://www.googletagmanager.com/gtm.js';

export function buildGtmScriptUrl(containerId: string): string | null {
  const normalized = normalizeGtmContainerId(containerId);
  if (!normalized) return null;
  return `${GTM_SCRIPT_BASE}?id=${normalized}`;
}

/**
 * Free-text directory searches live in `?q=` only while analytics is not
 * allowed. Returns the relative replacement address, or null when nothing
 * needs changing. Other filters and the fragment are preserved.
 */
export function stripSearchTermFromUrl(href: string): string | null {
  let url: URL;
  try {
    url = new URL(href, 'https://epixtools.invalid');
  } catch {
    return null;
  }
  let changed = false;
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase() === 'q') {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (!changed) return null;
  const search = url.searchParams.toString();
  return `${url.pathname}${search ? `?${search}` : ''}${url.hash}`;
}

export function getCookieNames(cookieHeader: string): string[] {
  const names = cookieHeader.split(';').flatMap((part) => {
    const separator = part.indexOf('=');
    const name = (separator === -1 ? part : part.slice(0, separator)).trim();
    return name ? [name] : [];
  });
  return [...new Set(names)];
}

/** First-party Google Analytics/Ads cookies that EpixTools can read and expire. */
const GOOGLE_ANALYTICS_COOKIE_PATTERN =
  /^(?:_ga|_ga_.+|_gid|_gat|_gat_.+|_gcl_.+|_gac_.+|__utm[a-z]+)$/;

export function isGoogleAnalyticsCookie(name: string): boolean {
  return GOOGLE_ANALYTICS_COOKIE_PATTERN.test(name);
}
