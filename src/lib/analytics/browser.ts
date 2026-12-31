import { normalizeGtmContainerId } from './config';
import { buildGtmScriptUrl, sanitizeAnalyticsUrl } from './gtm';

declare global {
  interface Window {
    dataLayer?: unknown[];
  }
}

const GTM_SCRIPT_SELECTOR = 'script[data-epixtools-gtm]';

export type GtmLoadResult = 'loaded' | 'failed';

/**
 * Official GTM bootstrap for the always-on integration. Idempotent so hydration
 * re-entry cannot enqueue duplicate containers. Failed loads remove their
 * script and pending start marker so a later call can retry cleanly.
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
  const sanitized = sanitizeAnalyticsUrl(win.location.href);
  if (!sanitized.ok) {
    onSettled?.('failed');
    return false;
  }
  if (sanitized.changed) {
    try {
      win.history.replaceState(win.history.state, '', sanitized.href);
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
