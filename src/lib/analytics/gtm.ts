import { normalizeGtmContainerId } from './config';

const GTM_SCRIPT_BASE = 'https://www.googletagmanager.com/gtm.js';

export function buildGtmScriptUrl(containerId: string): string | null {
  const normalized = normalizeGtmContainerId(containerId);
  if (!normalized) return null;
  return `${GTM_SCRIPT_BASE}?id=${normalized}`;
}

/**
 * Returns the relative address with free-text directory search parameters
 * removed, or null when nothing needs changing. Other filters and the fragment
 * are preserved. The boot script normally removes `q` before hydration; the
 * GTM loader repeats this check before injecting Google.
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
