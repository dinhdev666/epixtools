import { normalizeGtmContainerId } from './config';

const GTM_SCRIPT_BASE = 'https://www.googletagmanager.com/gtm.js';
const RELATIVE_BASE = 'https://epixtools.invalid';

export type AnalyticsUrlSanitization =
  | { ok: true; changed: false; href: null }
  | { ok: true; changed: true; href: string }
  | { ok: false; changed: false; href: null };

export function buildGtmScriptUrl(containerId: string): string | null {
  const normalized = normalizeGtmContainerId(containerId);
  if (!normalized) return null;
  return `${GTM_SCRIPT_BASE}?id=${normalized}`;
}

/**
 * Remove free-text directory search parameters while preserving other filters
 * and the fragment. Distinguishes "nothing to change" from "address could not
 * be parsed", so the GTM loader can fail closed on malformed addresses.
 */
export function sanitizeAnalyticsUrl(href: string): AnalyticsUrlSanitization {
  if (typeof href !== 'string') return { ok: false, changed: false, href: null };
  let url: URL;
  try {
    url = new URL(href, RELATIVE_BASE);
  } catch {
    return { ok: false, changed: false, href: null };
  }
  let changed = false;
  for (const key of [...url.searchParams.keys()]) {
    if (key.toLowerCase() === 'q') {
      url.searchParams.delete(key);
      changed = true;
    }
  }
  if (!changed) return { ok: true, changed: false, href: null };
  const search = url.searchParams.toString();
  return {
    ok: true,
    changed: true,
    href: `${url.pathname}${search ? `?${search}` : ''}${url.hash}`,
  };
}

/**
 * Returns the relative address with free-text directory search parameters
 * removed, or null when nothing needs changing. Parse errors also return null;
 * the loader uses sanitizeAnalyticsUrl so it can refuse to inject on those.
 */
export function stripSearchTermFromUrl(href: string): string | null {
  const result = sanitizeAnalyticsUrl(href);
  return result.ok && result.changed ? result.href : null;
}
