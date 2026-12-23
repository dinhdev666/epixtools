import { expect, test } from '@playwright/test';
import en from '../../src/i18n/en';
import vi from '../../src/i18n/locales/vi';
import {
  ANALYTICS_CONSENT_KEY,
  EMPTY_STORAGE_STATE,
  EXPECTED_GTM_URL,
  consentBanner,
  cookieNames,
  expectGtmLoadedOnce,
  footerPrivacySettings,
  gtmScriptLocation,
  gtmScriptReferrer,
  pageRuns,
  probeGoogle,
} from './analytics-support';

test.use({ storageState: EMPTY_STORAGE_STATE });

test.describe('Consent-gated Google Tag Manager analytics', () => {
  test('loads no Google code before an explicit choice and presents accessible controls', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    const banner = page.getByRole('region', { name: en['consent.title'] });
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-analytics-consent-banner', 'visible');
    await expect(banner.getByRole('heading', { level: 2 })).toHaveText(en['consent.title']);
    await expect(banner).toContainText(en['consent.body']);
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusOff']);
    await expect(banner.getByRole('button', { name: en['consent.accept'], exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: en['consent.decline'], exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: en['common.close'], exact: true })).toBeVisible();
    await expect(footerPrivacySettings(page)).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    await expect(page.locator('html')).toHaveAttribute('data-analytics-banner', 'open');

    // First visit explains the choice without stealing focus from the page.
    expect(await banner.evaluate((element) => element.contains(document.activeElement))).toBe(false);
    await page.waitForTimeout(250);
    expect(google.externalRequests).toEqual([]);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBeNull();
  });

  test('allows analytics on request, loads one official GTM container and remembers the choice', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();

    await expect(consentBanner(page)).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'granted');
    await expect(page.locator('html')).not.toHaveAttribute('data-analytics-banner', 'open');
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    await expect.poll(() => google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    await expectGtmLoadedOnce(page);
    expect(await pageRuns(page)).toBe(1);

    const script = await page.locator('script[data-epixtools-gtm]').evaluate((element) => {
      const node = element as HTMLScriptElement;
      return {
        src: node.getAttribute('src'),
        async: node.async,
        container: node.dataset.epixtoolsGtm,
        inHead: node.parentElement === document.head,
      };
    });
    expect(script).toEqual({
      src: EXPECTED_GTM_URL,
      async: true,
      container: 'GTM-NH2ZN8H6',
      inHead: true,
    });
    const layer = await page.evaluate(() => {
      const dataLayer = (
        window as unknown as { dataLayer?: Array<Record<string, unknown>> }
      ).dataLayer;
      return dataLayer?.map((entry) => ({ event: entry.event, start: typeof entry['gtm.start'] }));
    });
    expect(layer).toEqual([{ event: 'gtm.js', start: 'number' }]);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('granted');
    expect(await cookieNames(page)).toEqual(
      expect.arrayContaining(['_ga', '_ga_EPI12345', '_gid', 'epixtools-test']),
    );

    // A reload and a later page each receive one fresh container only because consent is stored.
    await page.reload({ waitUntil: 'load' });
    await expectGtmLoadedOnce(page);
    await expect(consentBanner(page)).toHaveCount(0);
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    await page.goto('/tools/qr-code/');
    await expectGtmLoadedOnce(page);
    await expect(consentBanner(page)).toHaveCount(0);
    await expect.poll(() => google.gtmRequests.length).toBe(3);
    await expect.poll(() => google.externalRequests.length).toBe(3);
    expect(google.externalRequests.every((url) => url === EXPECTED_GTM_URL)).toBe(true);

    // Footer settings is the stable, keyboard-operable way back to the choice.
    await footerPrivacySettings(page).click();
    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusOn']);
    await expect(banner.getByRole('button', { name: en['consent.revoke'], exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: en['consent.accept'], exact: true })).toHaveCount(0);
    await expect(banner.getByRole('button', { name: en['consent.decline'], exact: true })).toHaveCount(0);
    await expect(banner).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(banner.getByRole('button', { name: en['common.close'], exact: true })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(banner.getByRole('button', { name: en['consent.revoke'], exact: true })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(banner).toHaveCount(0);
    await expect(footerPrivacySettings(page)).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'granted');
    expect(errors).toEqual([]);
  });

  test('remembers Essential only across reloads and navigation, then can enable later', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.decline'], exact: true }).click();
    await expect(consentBanner(page)).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('denied');

    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    await expect(consentBanner(page)).toHaveCount(0);
    await page.goto('/vi/privacy/');
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    await expect(consentBanner(page)).toHaveCount(0);
    await page.waitForTimeout(250);
    expect(google.externalRequests).toEqual([]);
    expect(await pageRuns(page)).toBe(0);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);

    await footerPrivacySettings(page).click();
    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await expect(banner).toBeFocused();
    await expect(banner.getByRole('status')).toHaveText(vi['consent.statusOff']);
    await expect(banner.getByRole('button', { name: vi['consent.decline'], exact: true })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(banner).toHaveCount(0);
    await expect(footerPrivacySettings(page)).toBeFocused();
    expect(google.externalRequests).toEqual([]);

    await footerPrivacySettings(page).click();
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: vi['consent.accept'], exact: true }).click();
    await expect(banner).toHaveCount(0);
    await expectGtmLoadedOnce(page);
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('granted');
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'granted');
  });

  test('closing without choosing stays off and asks again on the next visit', async ({ page }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await banner.getByRole('button', { name: en['common.close'], exact: true }).click();
    await expect(banner).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBeNull();
    expect(google.externalRequests).toEqual([]);

    await page.reload({ waitUntil: 'load' });
    await expect(consentBanner(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    await page.waitForTimeout(250);
    expect(google.externalRequests).toEqual([]);
    expect(await pageRuns(page)).toBe(0);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
  });

  for (const malformed of ['accepted', 'true', 'GRANTED', 'granted ', '']) {
    test(`ignores malformed stored consent ${JSON.stringify(malformed)} until an explicit choice`, async ({
      page,
    }) => {
      const google = await probeGoogle(page);
      await page.addInitScript(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: ANALYTICS_CONSENT_KEY, value: malformed },
      );
      await page.goto('/');
      const banner = consentBanner(page);
      await expect(banner).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
      await page.waitForTimeout(200);
      expect(google.externalRequests).toEqual([]);
      await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
      expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);

      // An explicit denial replaces even a misleading stored value.
      await banner.getByRole('button', { name: en['consent.decline'], exact: true }).click();
      await expect(consentBanner(page)).toHaveCount(0);
      expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('denied');
      expect(google.externalRequests).toEqual([]);
    });
  }

  test('withdrawing stops future GTM loading and clears only readable Google cookies', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    expect(await cookieNames(page)).toEqual(
      expect.arrayContaining(['_ga', '_ga_EPI12345', '_gid', 'epixtools-test']),
    );
    await page.evaluate(() => localStorage.setItem('epixtools-theme', 'dark'));
    await page.evaluate(() => {
      (window as Window & { __epixtoolsBeforeWithdrawal?: boolean }).__epixtoolsBeforeWithdrawal = true;
    });

    await footerPrivacySettings(page).click();
    const banner = consentBanner(page);
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusOn']);
    const reloaded = page.waitForEvent('load');
    await banner.getByRole('button', { name: en['consent.revoke'], exact: true }).click();
    await reloaded;
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    expect(
      await page.evaluate(
        () => (window as Window & { __epixtoolsBeforeWithdrawal?: boolean }).__epixtoolsBeforeWithdrawal,
      ),
    ).toBeUndefined();
    await expect(consentBanner(page)).toHaveCount(0);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await pageRuns(page)).toBe(0);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);

    const names = await cookieNames(page);
    expect(names).not.toContain('_ga');
    expect(names).not.toContain('_ga_EPI12345');
    expect(names).not.toContain('_gid');
    expect(names).toContain('epixtools-test');
    expect(await page.evaluate(() => document.cookie)).toContain('epixtools-test=keep');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-analytics-consent'))).toBe('denied');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('dark');

    // The preference remains revisitable and off on later navigation.
    await page.goto('/tools/md5-hash/');
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    await page.waitForTimeout(250);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    await footerPrivacySettings(page).click();
    await expect(page.getByRole('status')).toHaveText(en['consent.statusOff']);
    await expect(page.getByRole('button', { name: en['consent.accept'], exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('withdrawal in one tab also stops analytics in other already-open tabs', async ({
    context,
  }) => {
    const first = await context.newPage();
    const second = await context.newPage();
    const googleFirst = await probeGoogle(first);
    const googleSecond = await probeGoogle(second);
    await first.goto('/');
    await expect(consentBanner(first)).toBeVisible();
    await first.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(first);

    await second.goto('/about/');
    await expectGtmLoadedOnce(second);
    await expect(consentBanner(second)).toHaveCount(0);
    await footerPrivacySettings(second).click();
    await expect(consentBanner(second).getByRole('status')).toHaveText(en['consent.statusOn']);
    const firstReloaded = first.waitForEvent('load');
    const secondReloaded = second.waitForEvent('load');
    await consentBanner(second)
      .getByRole('button', { name: en['consent.revoke'], exact: true })
      .click();
    await Promise.all([firstReloaded, secondReloaded]);

    for (const tab of [first, second]) {
      await expect(tab.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
      await expect(consentBanner(tab)).toHaveCount(0);
      await expect(tab.locator('script[data-epixtools-gtm]')).toHaveCount(0);
      expect(await pageRuns(tab)).toBe(0);
      expect(await tab.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('denied');
    }
    await first.waitForTimeout(250);
    expect(googleFirst.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(googleSecond.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(googleFirst.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(googleSecond.externalRequests).toEqual([EXPECTED_GTM_URL]);
    await first.close();
    await second.close();
  });

  test('a page restored from bfcache re-checks consent and stops when it was withdrawn', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);

    // Simulate a withdrawal saved elsewhere while this document was frozen.
    // Writing directly in the same document deliberately emits no storage event.
    await page.evaluate((key) => localStorage.setItem(key, 'denied'), ANALYTICS_CONSENT_KEY);
    const reloaded = page.waitForEvent('load');
    await page.evaluate(() => {
      setTimeout(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })), 0);
    });
    await reloaded;

    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    await expect(consentBanner(page)).toHaveCount(0);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    await expect.poll(() => pageRuns(page)).toBe(0);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('browser Back to a granted page after withdrawal does not resurrect GTM', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    await page.goto('/about/');
    await expectGtmLoadedOnce(page);
    await expect.poll(() => google.gtmRequests.length).toBe(2);

    await footerPrivacySettings(page).click();
    const reloaded = page.waitForEvent('load');
    await consentBanner(page)
      .getByRole('button', { name: en['consent.revoke'], exact: true })
      .click();
    await reloaded;
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');

    await page.goBack({ waitUntil: 'load' });
    await expect(page).toHaveURL('http://127.0.0.1:4321/');
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'denied');
    await expect(consentBanner(page)).toHaveCount(0);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    await expect.poll(() => pageRuns(page)).toBe(0);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
  });

  test('reports a GTM load failure honestly, keeps the choice, and retries without a reload', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page, { failFirstAttempts: 1 });
    await page.goto('/');
    await expect(consentBanner(page)).toBeVisible();
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();

    // The failed script is removed and the banner returns with an honest status.
    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await expect(banner).toBeFocused();
    await expect(banner).toHaveAttribute('data-consent-state', 'failed');
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusError']);
    await expect(banner.getByRole('button', { name: en['consent.retry'], exact: true })).toBeVisible();
    await expect(banner.getByRole('button', { name: en['consent.revoke'], exact: true })).toBeVisible();
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await pageRuns(page)).toBe(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('granted');
    const pendingLayer = await page.evaluate(
      () => (window as unknown as { dataLayer?: unknown[] }).dataLayer,
    );
    expect(pendingLayer).toEqual([]);

    await banner.getByRole('button', { name: en['consent.retry'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    await expect(banner).toHaveCount(0);
    await expect.poll(() => google.gtmRequests.length).toBe(2);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    const layerEvents = await page.evaluate(() =>
      ((window as unknown as { dataLayer?: Array<{ event?: string }> }).dataLayer ?? []).map(
        (entry) => entry.event,
      ),
    );
    expect(layerEvents).toEqual(['gtm.js']);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'granted');
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(1);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('granted');

    await footerPrivacySettings(page).click();
    await expect(consentBanner(page).getByRole('status')).toHaveText(en['consent.statusOn']);
    await expect(consentBanner(page).getByRole('button', { name: en['consent.retry'], exact: true })).toHaveCount(0);
    await expect(consentBanner(page).getByRole('button', { name: en['consent.revoke'], exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('keeps free-text directory searches out of the address before GTM loads and while allowed', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/tools/');
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    await expect(consentBanner(page)).toBeVisible();
    const input = page.locator('.directory-search-input');
    await input.fill('my-secret-term');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/?q=my-secret-term');
    expect(google.externalRequests).toEqual([]);

    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/tools/');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/');
    await expect(input).toHaveValue('my-secret-term');

    // Search still works locally after the address has been scrubbed.
    await input.fill('md5');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    expect(page.url()).toBe('http://127.0.0.1:4321/tools/');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('scrubs a shared directory search URL before GTM or the directory reads it when already granted', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.addInitScript((key) => localStorage.setItem(key, 'granted'), ANALYTICS_CONSENT_KEY);
    await page.goto('/tools/?q=reopened-secret&category=developer&tags=hash');
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    await expectGtmLoadedOnce(page);
    // The raw term is scrubbed before hydration reads the address, so it never
    // enters analytics, browser history, or the granted page's search UI.
    await expect(page.locator('.directory-search-input')).toHaveValue('');
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    expect(await gtmScriptLocation(page)).toBe(
      'http://127.0.0.1:4321/tools/?category=developer&tags=hash',
    );
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/?category=developer&tags=hash');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('never sends directory search text as page referrer when the visitor later allows analytics on another page', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/tools/');
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    const input = page.locator('.directory-search-input');
    await input.fill('md5');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/?q=md5');
    await expect(page.locator('.directory-card')).toHaveCount(1);

    // Leave the directory without deciding on analytics. The next page must
    // not receive the search-bearing directory URL as document.referrer.
    await page.locator('.directory-card').click();
    await page.waitForURL('**/tools/md5-hash/');
    await expect(consentBanner(page)).toBeVisible();
    await expect.poll(() => page.evaluate(() => document.referrer)).toBe('');
    expect(google.externalRequests).toEqual([]);

    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/tools/md5-hash/');
    expect(await gtmScriptReferrer(page)).toBe('');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('reports a sanitization failure and retries cleanly once history is writable again', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page);
    await page.goto('/tools/');
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    await expect(consentBanner(page)).toBeVisible();
    await page.locator('.directory-search-input').fill('blocked-by-history');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/?q=blocked-by-history');

    await page.evaluate(() => {
      const browserWindow = window as Window & { __epiReplaceState?: typeof history.replaceState };
      browserWindow.__epiReplaceState = history.replaceState;
      history.replaceState = () => {
        throw new DOMException('History rate limit', 'SecurityError');
      };
    });
    await page.getByRole('button', { name: en['consent.accept'], exact: true }).click();

    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await expect(banner).toHaveAttribute('data-consent-state', 'failed');
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusError']);
    await expect(banner.getByRole('button', { name: en['consent.retry'], exact: true })).toBeVisible();
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(google.externalRequests).toEqual([]);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_CONSENT_KEY)).toBe('granted');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/?q=blocked-by-history');

    await page.evaluate(() => {
      const browserWindow = window as Window & { __epiReplaceState?: typeof history.replaceState };
      if (browserWindow.__epiReplaceState) history.replaceState = browserWindow.__epiReplaceState;
    });
    await banner.getByRole('button', { name: en['consent.retry'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    await expect(banner).toHaveCount(0);
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/tools/');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(errors).toEqual([]);
  });

  test('still offers a session-only grant and safely withdraws when browser storage throws', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      Storage.prototype.getItem = () => {
        throw new DOMException('Storage blocked', 'SecurityError');
      };
      Storage.prototype.setItem = () => {
        throw new DOMException('Storage blocked', 'SecurityError');
      };
    });
    const google = await probeGoogle(page);
    await page.goto('/');
    const banner = consentBanner(page);
    await expect(banner).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    await banner.getByRole('button', { name: en['consent.accept'], exact: true }).click();
    await expectGtmLoadedOnce(page);
    await expect(banner).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'granted');

    await footerPrivacySettings(page).click();
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusOn']);
    await page.evaluate(() => {
      (window as Window & { __epixtoolsBeforeWithdrawal?: boolean }).__epixtoolsBeforeWithdrawal = true;
    });
    const reloaded = page.waitForEvent('load');
    await banner.getByRole('button', { name: en['consent.revoke'], exact: true }).click();
    await reloaded;

    // Without storage the fresh document is undecided again: safe default is off.
    await expect(consentBanner(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    expect(
      await page.evaluate(
        () => (window as Window & { __epixtoolsBeforeWithdrawal?: boolean }).__epixtoolsBeforeWithdrawal,
      ),
    ).toBeUndefined();
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await pageRuns(page)).toBe(0);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('removes an old grant instead of re-enabling when denial cannot be saved', async ({ page }) => {
    await page.addInitScript((key) => {
      if (!sessionStorage.getItem('epixtools-grant-seeded')) {
        localStorage.setItem(key, 'granted');
        sessionStorage.setItem('epixtools-grant-seeded', 'yes');
      }
      Storage.prototype.setItem = () => {
        throw new DOMException('Quota exceeded', 'QuotaExceededError');
      };
    }, ANALYTICS_CONSENT_KEY);
    const google = await probeGoogle(page);
    await page.goto('/');
    await expectGtmLoadedOnce(page);
    await expect(consentBanner(page)).toHaveCount(0);

    await footerPrivacySettings(page).click();
    const banner = consentBanner(page);
    await expect(banner.getByRole('status')).toHaveText(en['consent.statusOn']);
    const reloaded = page.waitForEvent('load');
    await banner.getByRole('button', { name: en['consent.revoke'], exact: true }).click();
    await reloaded;

    // setItem failed, so the stale grant was removed and the next page asks again.
    await expect(consentBanner(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
    await expect.poll(() => google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await pageRuns(page)).toBe(0);
  });
});
