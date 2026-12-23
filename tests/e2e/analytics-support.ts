import { expect } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';

export const ANALYTICS_CONSENT_KEY = 'epixtools-analytics-consent';
export const EXPECTED_GTM_URL = 'https://www.googletagmanager.com/gtm.js?id=GTM-NH2ZN8H6';

/**
 * Fresh visitors have no stored consent. Existing unrelated suites opt out via
 * playwright.config.ts so their pages are not covered by the first-visit banner.
 */
export const EMPTY_STORAGE_STATE = { cookies: [], origins: [] };

const FAKE_GTM = [
  'window.__epixtoolsGtmRuns = (window.__epixtoolsGtmRuns || 0) + 1;',
  'window.__epixtoolsGtmLocation = window.location.href;',
  'window.__epixtoolsGtmReferrer = document.referrer;',
  "document.cookie = '_ga=GA1.1.123456789.1700000000; path=/';",
  "document.cookie = '_ga_EPI12345=GS1.1.1700000000.1.0.0; path=/';",
  "document.cookie = '_gid=GA1.1.987654321.1700000000; path=/';",
  "document.cookie = 'epixtools-test=keep; path=/';",
].join('\n');

const GOOGLE_HOSTS =
  /^https:\/\/(?:[^/]+\.)?(?:googletagmanager\.com|google-analytics\.com|analytics\.google\.com|doubleclick\.net|googlesyndication\.com)(?::\d+)?\//;

export interface GoogleProbe {
  gtmRequests: string[];
  externalRequests: string[];
}

/** Mock GTM and record every Google request the page attempts. */
export async function probeGoogle(
  page: Page,
  options: { failFirstAttempts?: number } = {},
): Promise<GoogleProbe> {
  const probe: GoogleProbe = { gtmRequests: [], externalRequests: [] };
  let attempts = 0;
  page.on('request', (request) => {
    if (GOOGLE_HOSTS.test(request.url())) probe.externalRequests.push(request.url());
  });
  await page.route('https://www.googletagmanager.com/**', async (route) => {
    attempts += 1;
    probe.gtmRequests.push(route.request().url());
    if (attempts <= (options.failFirstAttempts ?? 0)) {
      await route.abort('failed');
      return;
    }
    await route.fulfill({ status: 200, contentType: 'application/javascript', body: FAKE_GTM });
  });
  return probe;
}

export function consentBanner(page: Page): Locator {
  return page.locator('[data-analytics-consent-banner]');
}

export function footerPrivacySettings(page: Page): Locator {
  return page.locator('.site-footer [data-analytics-preferences]');
}

export function pageRuns(page: Page): Promise<number> {
  return page.evaluate(
    () => (window as Window & { __epixtoolsGtmRuns?: number }).__epixtoolsGtmRuns ?? 0,
  );
}

export function gtmScriptLocation(page: Page): Promise<string> {
  return page.evaluate(
    () => (window as Window & { __epixtoolsGtmLocation?: string }).__epixtoolsGtmLocation ?? '',
  );
}

export function gtmScriptReferrer(page: Page): Promise<string> {
  return page.evaluate(
    () => (window as Window & { __epixtoolsGtmReferrer?: string }).__epixtoolsGtmReferrer ?? '',
  );
}

export async function expectGtmLoadedOnce(page: Page): Promise<void> {
  await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(1);
  await expect.poll(() => pageRuns(page)).toBe(1);
}

export function cookieNames(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    document.cookie
      .split(';')
      .map((part) => part.split('=')[0]?.trim() ?? '')
      .filter(Boolean),
  );
}
