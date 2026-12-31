import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GTM_CONTAINER_ID,
  normalizeGtmContainerId,
  resolveAnalyticsConfig,
} from '@/lib/analytics/config';
import {
  buildGtmScriptUrl,
  sanitizeAnalyticsUrl,
  stripSearchTermFromUrl,
} from '@/lib/analytics/gtm';
import { loadGoogleTagManager } from '@/lib/analytics/browser';
import {
  LEGACY_CONSENT_STORAGE_KEY,
  NOTICE_ACKNOWLEDGED,
  NOTICE_STORAGE_KEY,
  acknowledgeNotice,
  clearLegacyConsent,
  isNoticeAcknowledged,
} from '@/lib/analytics/notice';
import type { NoticeStorage } from '@/lib/analytics/notice';

function memoryStorage(initial: Record<string, string> = {}): NoticeStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
}

describe('analytics configuration', () => {
  it('uses the owner-provided GTM container only in production by default', () => {
    expect(DEFAULT_GTM_CONTAINER_ID).toBe('GTM-NH2ZN8H6');
    expect(resolveAnalyticsConfig({ PROD: true })).toEqual({
      enabled: true,
      containerId: 'GTM-NH2ZN8H6',
    });
    expect(resolveAnalyticsConfig({})).toEqual({
      enabled: false,
      containerId: 'GTM-NH2ZN8H6',
    });
    expect(resolveAnalyticsConfig({ PROD: false })).toEqual({
      enabled: false,
      containerId: 'GTM-NH2ZN8H6',
    });
  });

  it('allows explicit build-time on and off overrides', () => {
    expect(
      resolveAnalyticsConfig({ PROD: false, PUBLIC_ANALYTICS_ENABLED: ' true ' }),
    ).toEqual({ enabled: true, containerId: 'GTM-NH2ZN8H6' });
    expect(
      resolveAnalyticsConfig({ PROD: true, PUBLIC_ANALYTICS_ENABLED: 'FALSE' }),
    ).toEqual({ enabled: false, containerId: 'GTM-NH2ZN8H6' });
  });

  it('ignores unrecognized enable values and falls back to the build default', () => {
    expect(resolveAnalyticsConfig({ PROD: true, PUBLIC_ANALYTICS_ENABLED: 'yes' })).toEqual({
      enabled: true,
      containerId: 'GTM-NH2ZN8H6',
    });
    expect(resolveAnalyticsConfig({ PROD: false, PUBLIC_ANALYTICS_ENABLED: '1' })).toEqual({
      enabled: false,
      containerId: 'GTM-NH2ZN8H6',
    });
  });

  it('normalizes a replacement container ID and uses it when enabled', () => {
    expect(normalizeGtmContainerId(' gtm-ab12cd3 ')).toBe('GTM-AB12CD3');
    expect(
      resolveAnalyticsConfig({
        PROD: true,
        PUBLIC_GTM_CONTAINER_ID: ' gtm-ab12cd3 ',
      }),
    ).toEqual({ enabled: true, containerId: 'GTM-AB12CD3' });
  });

  it('falls back to the default container when the override is empty', () => {
    expect(
      resolveAnalyticsConfig({ PROD: true, PUBLIC_GTM_CONTAINER_ID: '   ' }),
    ).toEqual({ enabled: true, containerId: 'GTM-NH2ZN8H6' });
  });

  it.each([
    'GTM-ABC',
    'GTM-',
    'G-ABC123456',
    'GTM-ABC123&l=datalayer',
    'GTM-ABC123?x=1',
    'GTM-<script>',
    'GTM-ABC 123',
    'GTM-ABCD12345678901234567',
  ])('disables analytics instead of using invalid container ID %j', (candidate) => {
    expect(normalizeGtmContainerId(candidate)).toBeNull();
    expect(
      resolveAnalyticsConfig({
        PROD: true,
        PUBLIC_ANALYTICS_ENABLED: 'true',
        PUBLIC_GTM_CONTAINER_ID: candidate,
      }),
    ).toEqual({ enabled: false, containerId: null });
  });
});

describe('analytics notice acknowledgement storage', () => {
  it('names the notice key and acknowledgement value explicitly', () => {
    expect(NOTICE_STORAGE_KEY).toBe('epixtools-analytics-notice');
    expect(NOTICE_ACKNOWLEDGED).toBe('acknowledged');
    expect(LEGACY_CONSENT_STORAGE_KEY).toBe('epixtools-analytics-consent');
  });

  it('accepts only the exact persisted acknowledgement', () => {
    expect(isNoticeAcknowledged(memoryStorage({ [NOTICE_STORAGE_KEY]: 'acknowledged' }))).toBe(true);
    for (const value of [null, '', 'ACKNOWLEDGED', ' acknowledged', 'granted', 'denied', 'true']) {
      expect(isNoticeAcknowledged(memoryStorage(value === null ? {} : { [NOTICE_STORAGE_KEY]: value }))).toBe(
        false,
      );
    }
  });

  it('persists acknowledgement under its own key without touching other storage', () => {
    const storage = memoryStorage({ 'epixtools-theme': 'dark' });
    expect(isNoticeAcknowledged(storage)).toBe(false);
    expect(acknowledgeNotice(storage)).toBe(true);
    expect([...storage.data.entries()]).toEqual([
      ['epixtools-theme', 'dark'],
      ['epixtools-analytics-notice', 'acknowledged'],
    ]);
    expect(isNoticeAcknowledged(storage)).toBe(true);
  });

  it('treats unavailable or malformed storage as not acknowledged', () => {
    expect(isNoticeAcknowledged(undefined)).toBe(false);
    expect(acknowledgeNotice(undefined)).toBe(false);
    expect(
      isNoticeAcknowledged({
        getItem: () => {
          throw new DOMException('Storage blocked', 'SecurityError');
        },
        setItem: () => undefined,
      }),
    ).toBe(false);
  });

  it('reports a failed acknowledgement without throwing', () => {
    const storage: NoticeStorage = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };
    expect(acknowledgeNotice(storage)).toBe(false);
  });

  it('clears only the retired consent key and tolerates removal failures', () => {
    const storage = memoryStorage({
      'epixtools-theme': 'light',
      [NOTICE_STORAGE_KEY]: 'acknowledged',
      [LEGACY_CONSENT_STORAGE_KEY]: 'denied',
    });
    clearLegacyConsent(storage);
    expect([...storage.data.keys()]).toEqual(['epixtools-theme', NOTICE_STORAGE_KEY]);
    clearLegacyConsent(undefined);
    expect(() =>
      clearLegacyConsent({
        getItem: () => null,
        setItem: () => undefined,
        removeItem: () => {
          throw new DOMException('Storage blocked', 'SecurityError');
        },
      }),
    ).not.toThrow();
  });
});

describe('GTM URL builder', () => {
  it('builds the official GTM loader URL from a validated, normalized container ID', () => {
    expect(buildGtmScriptUrl('gtm-nh2zn8h6')).toBe(
      'https://www.googletagmanager.com/gtm.js?id=GTM-NH2ZN8H6',
    );
    expect(buildGtmScriptUrl('GTM-ab12cd3')).toBe(
      'https://www.googletagmanager.com/gtm.js?id=GTM-AB12CD3',
    );
  });

  it.each(['', 'G-1234567890', 'GTM-x', 'GTM-ABC123&l=dataLayer', 'gtm.js?id=GTM-ABC1234'])(
    'refuses to build a loader URL for %j',
    (candidate) => {
      expect(buildGtmScriptUrl(candidate)).toBeNull();
    },
  );
});

describe('analytics page address sanitization', () => {
  it('removes free-text directory search terms while preserving navigation filters and hash', () => {
    expect(
      stripSearchTermFromUrl('https://epixtools.com/tools/?q=my-secret-term&category=images#results'),
    ).toBe('/tools/?category=images#results');
    expect(stripSearchTermFromUrl('/tools/?q=crop%20photo')).toBe('/tools/');
  });

  it('removes empty, repeated and differently-cased search parameters', () => {
    expect(stripSearchTermFromUrl('/tools/?q=')).toBe('/tools/');
    expect(
      stripSearchTermFromUrl('/tools/?q=first&category=developer&Q=second&tags=hash%2Cnot-a-tag'),
    ).toBe('/tools/?category=developer&tags=hash%2Cnot-a-tag');
  });

  it('leaves addresses without a free-text search parameter untouched', () => {
    expect(stripSearchTermFromUrl('https://epixtools.com/')).toBeNull();
    expect(stripSearchTermFromUrl('https://epixtools.com/tools/')).toBeNull();
    expect(stripSearchTermFromUrl('https://epixtools.com/tools/?category=images&tags=crop')).toBeNull();
    expect(stripSearchTermFromUrl('https://epixtools.com/privacy/#q=not-a-query')).toBeNull();
  });

  it('distinguishes unchanged addresses from parse failures', () => {
    expect(sanitizeAnalyticsUrl('https://epixtools.com/tools/')).toEqual({
      ok: true,
      changed: false,
      href: null,
    });
    expect(sanitizeAnalyticsUrl('/tools/?q=secret&category=images')).toEqual({
      ok: true,
      changed: true,
      href: '/tools/?category=images',
    });
    expect(sanitizeAnalyticsUrl('http://[')).toEqual({
      ok: false,
      changed: false,
      href: null,
    });
  });
});

function fakeLoaderBrowser(href: string): {
  doc: Document;
  win: Window;
  appendChild: ReturnType<typeof vi.fn>;
  replaceState: ReturnType<typeof vi.fn>;
} {
  const appendChild = vi.fn();
  const replaceState = vi.fn();
  const doc = {
    querySelector: vi.fn(() => null),
    createElement: vi.fn(() => ({
      dataset: {},
      addEventListener: vi.fn(),
      remove: vi.fn(),
    })),
    head: { appendChild },
  } as unknown as Document;
  const win = {
    location: { href },
    history: { state: null, replaceState },
    dataLayer: undefined,
  } as unknown as Window;
  return { doc, win, appendChild, replaceState };
}

describe('GTM loader fail-closed behavior', () => {
  it('refuses to inject GTM when the page address cannot be parsed', () => {
    const { doc, win, appendChild, replaceState } = fakeLoaderBrowser('http://[');
    const onSettled = vi.fn();
    expect(loadGoogleTagManager('GTM-NH2ZN8H6', doc, win, onSettled)).toBe(false);
    expect(onSettled).toHaveBeenCalledWith('failed');
    expect(appendChild).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    expect(win.dataLayer).toBeUndefined();
  });

  it('scrubs the search term before injecting GTM', () => {
    const { doc, win, appendChild, replaceState } = fakeLoaderBrowser(
      'https://epixtools.com/tools/?q=secret&category=images',
    );
    expect(loadGoogleTagManager('GTM-NH2ZN8H6', doc, win)).toBe(true);
    expect(replaceState).toHaveBeenCalledWith(null, '', '/tools/?category=images');
    expect(appendChild).toHaveBeenCalledTimes(1);
    expect(win.dataLayer).toHaveLength(1);
  });
});
