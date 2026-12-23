import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GTM_CONTAINER_ID,
  normalizeGtmContainerId,
  resolveAnalyticsConfig,
} from '@/lib/analytics/config';
import {
  CONSENT_STORAGE_KEY,
  parseConsent,
  readConsent,
  storeConsent,
} from '@/lib/analytics/consent';
import type { ConsentStorage } from '@/lib/analytics/consent';
import {
  buildGtmScriptUrl,
  getCookieNames,
  isGoogleAnalyticsCookie,
  stripSearchTermFromUrl,
} from '@/lib/analytics/gtm';

function memoryStorage(initial: Record<string, string> = {}): ConsentStorage & {
  data: Map<string, string>;
} {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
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

describe('analytics consent storage', () => {
  it('accepts only the two explicit persisted values', () => {
    expect(parseConsent('granted')).toBe('granted');
    expect(parseConsent('denied')).toBe('denied');
    for (const value of [null, undefined, '', 'GRANTED', 'true', ' granted', 'accepted']) {
      expect(parseConsent(value)).toBeUndefined();
    }
  });

  it('reads and persists choices under one namespaced key without touching other storage', () => {
    const storage = memoryStorage({ 'epixtools-theme': 'dark' });
    expect(CONSENT_STORAGE_KEY).toBe('epixtools-analytics-consent');
    expect(readConsent(storage)).toBeUndefined();

    expect(storeConsent(storage, 'granted')).toBe(true);
    expect([...storage.data.entries()]).toEqual([
      ['epixtools-theme', 'dark'],
      ['epixtools-analytics-consent', 'granted'],
    ]);
    expect(readConsent(storage)).toBe('granted');

    expect(storeConsent(storage, 'denied')).toBe(true);
    expect(readConsent(storage)).toBe('denied');
  });

  it('treats unavailable or malformed storage as no consent', () => {
    expect(readConsent(undefined)).toBeUndefined();
    expect(
      readConsent({
        getItem: () => {
          throw new DOMException('Storage blocked', 'SecurityError');
        },
        setItem: () => undefined,
      }),
    ).toBeUndefined();
    expect(readConsent(memoryStorage({ [CONSENT_STORAGE_KEY]: 'yes' }))).toBeUndefined();
  });

  it('reports a failed grant without removing a previously denied choice', () => {
    const denied = memoryStorage({ [CONSENT_STORAGE_KEY]: 'denied' });
    const storage: ConsentStorage = {
      getItem: denied.getItem,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
    };
    expect(storeConsent(storage, 'granted')).toBe(false);
    expect(denied.data.get(CONSENT_STORAGE_KEY)).toBe('denied');
    expect(storeConsent(undefined, 'granted')).toBe(false);
  });

  it('removes an old grant when denial cannot be written', () => {
    const backing = memoryStorage({ [CONSENT_STORAGE_KEY]: 'granted', 'epixtools-theme': 'light' });
    const storage: ConsentStorage = {
      getItem: backing.getItem,
      setItem: () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      },
      removeItem: (key) => {
        backing.data.delete(key);
      },
    };
    expect(storeConsent(storage, 'denied')).toBe(false);
    expect(readConsent(storage)).toBeUndefined();
    expect(backing.data.get('epixtools-theme')).toBe('light');
  });
});

describe('GTM URL and Google Analytics cookie helpers', () => {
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

  it('reads unique cookie names from document.cookie syntax', () => {
    expect(
      getCookieNames('_ga=GA1.1.123; _gid=GA1.1.456; theme=dark; encoded=a%3Db%3Dc; ; empty='),
    ).toEqual(['_ga', '_gid', 'theme', 'encoded', 'empty']);
    expect(getCookieNames('')).toEqual([]);
  });

  it.each([
    '_ga',
    '_ga_2X9ABCDEFG',
    '_ga_H123456789',
    '_gid',
    '_gat',
    '_gat_gtag_UA_123456_1',
    '_gcl_au',
    '_gcl_aw',
    '_gcl_dc',
    '_gcl_gs',
    '_gac_G-ABC123',
    '__utma',
    '__utmb',
    '__utmc',
    '__utmt',
    '__utmz',
    '__utmv',
    '__utmx',
    '__utmxx',
  ])('recognizes first-party Google Analytics cookie %s for scoped cleanup', (name) => {
    expect(isGoogleAnalyticsCookie(name)).toBe(true);
  });

  it.each([
    '',
    'theme',
    'epixtools-theme',
    'epixtools-analytics-consent',
    'ga',
    '_ga-',
    '_gax',
    '_gatorade',
    '_gcl_',
    '_gac_',
    '__utm',
    'my_ga_note',
  ])('leaves unrelated cookie %j alone', (name) => {
    expect(isGoogleAnalyticsCookie(name)).toBe(false);
  });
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
});
