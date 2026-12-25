import { expect, test } from '@playwright/test';
import en from '../../src/i18n/en';
import {
  ANALYTICS_NOTICE_KEY,
  EMPTY_STORAGE_STATE,
  EXPECTED_GTM_URL,
  LEGACY_CONSENT_KEY,
  analyticsNotice,
  cookieNames,
  expectGtmLoadedOnce,
  gtmScriptLocation,
  gtmScriptReferrer,
  probeGoogle,
} from './analytics-support';

test.use({ storageState: EMPTY_STORAGE_STATE });

test.describe('Always-on Google Analytics notice', () => {
  test('loads one official GTM container immediately and presents only an Agree action', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    await expectGtmLoadedOnce(page);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/');
    expect(await cookieNames(page)).toEqual(
      expect.arrayContaining(['_ga', '_ga_EPI12345', '_gid', 'epixtools-test']),
    );

    const notice = analyticsNotice(page);
    await expect(notice).toBeVisible();
    await expect(
      notice.getByRole('heading', { name: en['analyticsNotice.title'], exact: true }),
    ).toBeVisible();
    await expect(notice).toContainText(en['analyticsNotice.body']);
    await expect(notice.getByRole('button')).toHaveCount(1);
    const agree = notice.getByRole('button', { name: en['analyticsNotice.accept'], exact: true });
    await expect(agree).toBeVisible();
    await expect(agree).toHaveClass(/btn-primary/);
    await expect(notice.locator('.analytics-banner-close, .btn-secondary, .analytics-revoke')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-analytics-banner', 'open');
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_NOTICE_KEY)).toBeNull();

    const footer = page.locator('footer.site-footer');
    await expect(footer.locator('[data-analytics-preferences]')).toHaveCount(0);
    await expect(footer.getByRole('button', { name: 'Privacy settings', exact: true })).toHaveCount(0);
    await expect(footer.getByRole('link', { name: 'Privacy Policy', exact: true })).toHaveAttribute(
      'href',
      '/privacy/',
    );

    // Escape is not a hidden decline or close path.
    await agree.focus();
    await page.keyboard.press('Escape');
    await expect(notice).toBeVisible();
  });

  test('Agree only acknowledges the notice, persists across visits and never changes GTM loading', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/');
    await expect(analyticsNotice(page)).toBeVisible();
    await expectGtmLoadedOnce(page);

    const agree = analyticsNotice(page).getByRole('button', {
      name: en['analyticsNotice.accept'],
      exact: true,
    });
    await agree.focus();
    await page.keyboard.press('Enter');
    await expect(analyticsNotice(page)).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_NOTICE_KEY)).toBe(
      'acknowledged',
    );
    expect(await page.evaluate((key) => localStorage.getItem(key), LEGACY_CONSENT_KEY)).toBeNull();
    await expect(page.locator('html')).not.toHaveAttribute('data-analytics-banner', 'open');
    expect(await page.evaluate(() => getComputedStyle(document.body).paddingBlockEnd)).toBe('0px');
    // Acknowledgement is not a consent gate or a cookie cleanup action.
    expect(await cookieNames(page)).toEqual(
      expect.arrayContaining(['_ga', '_ga_EPI12345', '_gid', 'epixtools-test']),
    );
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);

    await page.reload();
    await expectGtmLoadedOnce(page);
    await expect(analyticsNotice(page)).toHaveCount(0);

    await page.goto('/tools/');
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    await expectGtmLoadedOnce(page);
    await expect(analyticsNotice(page)).toHaveCount(0);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
  });

  for (const stored of [
    { key: ANALYTICS_NOTICE_KEY, value: 'granted', label: 'a new-key granted value' },
    { key: ANALYTICS_NOTICE_KEY, value: 'true', label: 'a new-key boolean' },
    { key: ANALYTICS_NOTICE_KEY, value: 'acknowledged ', label: 'a padded acknowledgement' },
    { key: LEGACY_CONSENT_KEY, value: 'denied', label: 'the retired denied choice' },
    { key: LEGACY_CONSENT_KEY, value: 'granted', label: 'the retired granted choice' },
  ]) {
    test(`ignores ${stored.label} and still loads analytics and the notice`, async ({ page }) => {
      const google = await probeGoogle(page);
      await page.addInitScript(
        ({ key, value }) => localStorage.setItem(key, value),
        { key: stored.key, value: stored.value },
      );
      await page.goto('/');
      await expectGtmLoadedOnce(page);
      await expect(analyticsNotice(page)).toBeVisible();
      expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
      if (stored.key === LEGACY_CONSENT_KEY) {
        expect(await page.evaluate((key) => localStorage.getItem(key), LEGACY_CONSENT_KEY)).toBeNull();
        expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_NOTICE_KEY)).toBeNull();
      } else {
        expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_NOTICE_KEY)).toBe(
          stored.value,
        );
      }
    });
  }

  test('still loads GTM and can dismiss the notice for this view when storage throws', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page);
    await page.addInitScript(() => {
      const blocked = () => {
        throw new DOMException('Storage blocked', 'SecurityError');
      };
      Storage.prototype.getItem = blocked;
      Storage.prototype.setItem = blocked;
      Storage.prototype.removeItem = blocked;
    });
    await page.goto('/');
    await expectGtmLoadedOnce(page);
    const notice = analyticsNotice(page);
    await expect(notice).toBeVisible();
    await notice.getByRole('button', { name: en['analyticsNotice.accept'], exact: true }).click();
    await expect(notice).toHaveCount(0);
    expect(errors).toEqual([]);

    // Without persistent storage the informational notice returns next visit,
    // while GTM loads again regardless.
    await page.goto('/vi/');
    await expectGtmLoadedOnce(page);
    await expect(analyticsNotice(page)).toBeVisible();
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    expect(errors).toEqual([]);
  });

  test('failed automatic GTM load cleans its script and marker without blocking the page', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page, { failFirstAttempts: 1 });
    await page.goto('/');
    const notice = analyticsNotice(page);
    await expect(notice).toBeVisible();
    await expect.poll(() => google.gtmRequests.length).toBe(1);
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(
      await page.evaluate(() => {
        const win = window as Window & { dataLayer?: unknown[] };
        return { hasLayer: 'dataLayer' in win, pending: win.dataLayer?.length ?? 0 };
      }),
    ).toEqual({ hasLayer: true, pending: 0 });
    await expect(notice.getByRole('button')).toHaveCount(1);
    await expect(notice.getByRole('button', { name: en['analyticsNotice.accept'], exact: true })).toBeVisible();
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    expect(errors).toEqual([]);

    // A later page view retries automatically; acknowledgement is not required.
    await page.reload();
    await expectGtmLoadedOnce(page);
    await expect(notice).toBeVisible();
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    expect(errors).toEqual([]);
  });

  test('keeps free-text directory searches in memory and out of the address and GTM', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/tools/');
    await expectGtmLoadedOnce(page);
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    await expect(analyticsNotice(page)).toBeVisible();
    const input = page.locator('.directory-search-input');
    await input.fill('my-secret-term');
    await expect(input).toHaveValue('my-secret-term');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/');
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/tools/');

    await input.fill('md5');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('restores a shared directory search from memory after scrubbing it before GTM and hydration', async ({
    page,
  }) => {
    const google = await probeGoogle(page);
    await page.goto('/tools/?q=reopened-secret&category=developer&tags=hash');
    await expectGtmLoadedOnce(page);
    const directory = page.locator('.directory');
    await expect(directory).toHaveAttribute('data-ready', 'true');
    const cleanUrl = 'http://127.0.0.1:4321/tools/?category=developer&tags=hash';
    await expect(page).toHaveURL(cleanUrl);
    expect(await gtmScriptLocation(page)).toBe(cleanUrl);
    const input = page.locator('.directory-search-input');
    await expect(input).toHaveValue('reopened-secret');
    await expect(page.locator('.directory-card')).toHaveCount(0);

    // The restored term still filters locally once it matches, without returning to the URL.
    await input.fill('md5');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    await expect(page).toHaveURL(cleanUrl);
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
  });

  test('never sends directory search text as the next page referrer', async ({ page }) => {
    const google = await probeGoogle(page);
    await page.goto('/tools/');
    await expectGtmLoadedOnce(page);
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    const input = page.locator('.directory-search-input');
    await input.fill('md5');
    await expect(page).toHaveURL('http://127.0.0.1:4321/tools/');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await page.locator('.directory-card').click();
    await page.waitForURL('**/tools/md5-hash/');
    await expectGtmLoadedOnce(page);
    await expect(analyticsNotice(page)).toBeVisible();
    expect(await gtmScriptLocation(page)).toBe('http://127.0.0.1:4321/tools/md5-hash/');
    expect(await gtmScriptReferrer(page)).toBe('');
    expect(await page.evaluate(() => document.referrer)).toBe('');
    expect(google.gtmRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
    expect(google.externalRequests).toEqual([EXPECTED_GTM_URL, EXPECTED_GTM_URL]);
  });

  test('refuses to inject GTM when the address cannot be scrubbed, while local search still works', async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const google = await probeGoogle(page);
    await page.addInitScript(() => {
      history.replaceState = () => {
        throw new DOMException('History blocked', 'SecurityError');
      };
    });
    await page.goto('/tools/?q=blocked-by-history');
    const directory = page.locator('.directory');
    await expect(directory).toHaveAttribute('data-ready', 'true');
    await expect(analyticsNotice(page)).toBeVisible();
    await expect(page.locator('script[data-epixtools-gtm]')).toHaveCount(0);
    expect(google.gtmRequests).toEqual([]);
    expect(google.externalRequests).toEqual([]);
    expect(await page.evaluate(() => 'dataLayer' in window)).toBe(false);
    const input = page.locator('.directory-search-input');
    await expect(input).toHaveValue('blocked-by-history');
    await input.fill('md5');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    expect(errors).toEqual([]);
  });
});
