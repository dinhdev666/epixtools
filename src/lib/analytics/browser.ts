import { normalizeGtmContainerId } from './config';
import {
  buildGtmScriptUrl,
  getCookieNames,
  isGoogleAnalyticsCookie,
  stripSearchTermFromUrl,
} from './gtm';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

const GTM_SCRIPT_SELECTOR = 'script[data-epixtools-gtm]';

export type GtmLoadResult = 'loaded' | 'failed';

/**
 * Official GTM bootstrap, called only after explicit consent. Idempotent so
 * hydration re-entry cannot enqueue duplicate containers. Failed loads remove
 * their script and pending start marker so a later call can retry cleanly.
 */
export function loadGoogleTagManager(
  containerId: string,
  doc: Document = document,
  win: Window = window,
  onSettled?: (result: GtmLoadResult) => void,
): boolean {
  const url = buildGtmScriptUrl(containerId);
  const normalized = normalizeGtmContainerId(containerId);
  if (!url || !normalized) return false;
  if (doc.querySelector(GTM_SCRIPT_SELECTOR)) return true;

  // Never expose free-text directory searches to Google through page_location.
  const sanitizedUrl = stripSearchTermFromUrl(win.location.href);
  if (sanitizedUrl) {
    try {
      win.history.replaceState(win.history.state, '', sanitizedUrl);
    } catch {
      onSettled?.('failed');
      return false;
    }
  }

  win.dataLayer = win.dataLayer ?? [];
  const startMarker = { 'gtm.start': Date.now(), event: 'gtm.js' };
  win.dataLayer.push(startMarker);

  const script = doc.createElement('script');
  script.async = true;
  script.src = url;
  script.dataset.epixtoolsGtm = normalized;
  script.addEventListener(
    'load',
    () => {
      script.dataset.epixtoolsGtmState = 'loaded';
      onSettled?.('loaded');
    },
    { once: true },
  );
  script.addEventListener(
    'error',
    () => {
      script.remove();
      const layer = win.dataLayer;
      if (layer) {
        const markerIndex = layer.lastIndexOf(startMarker);
        if (markerIndex !== -1) layer.splice(markerIndex, 1);
      }
      onSettled?.('failed');
    },
    { once: true },
  );
  try {
    doc.head.appendChild(script);
  } catch {
    const layer = win.dataLayer;
    const markerIndex = layer.lastIndexOf(startMarker);
    if (markerIndex !== -1) layer.splice(markerIndex, 1);
    onSettled?.('failed');
    return false;
  }
  return true;
}

function cookieDomains(hostname: string): Array<string | undefined> {
  if (!hostname) return [undefined];
  const domains = new Set<string | undefined>([undefined, hostname, `.${hostname}`]);
  const isAddress = hostname.includes(':') || /^\d+(?:\.\d+){3}$/.test(hostname);
  const labels = hostname.split('.');
  if (!isAddress && labels.length > 2) {
    const parent = labels.slice(-2).join('.');
    domains.add(parent);
    domains.add(`.${parent}`);
  }
  return [...domains];
}

/**
 * Best-effort removal of readable first-party Google cookies. HttpOnly cookies
 * cannot be cleared from JavaScript; reloading after withdrawal prevents the
 * site from loading Google again, so any remaining identifiers expire unused.
 */
export function clearGoogleAnalyticsCookies(doc: Document = document): string[] {
  const names = getCookieNames(doc.cookie).filter(isGoogleAnalyticsCookie);
  for (const name of names) {
    for (const domain of cookieDomains(doc.location?.hostname ?? '')) {
      const domainPart = domain ? `; Domain=${domain}` : '';
      try {
        doc.cookie = `${name}=; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/${domainPart}; SameSite=Lax`;
      } catch {
        // Some sandboxed documents reject cookie writes; continue clearing others.
      }
    }
  }
  return names;
}

/** Stop this page's GTM loader and any running Google code, then start clean. */
export function revokeAnalytics(win: Window = window, doc: Document = document): void {
  for (const script of doc.querySelectorAll<HTMLScriptElement>(GTM_SCRIPT_SELECTOR)) {
    script.remove();
  }
  clearGoogleAnalyticsCookies(doc);
  win.location.reload();
}
