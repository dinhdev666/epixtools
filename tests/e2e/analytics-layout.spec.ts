import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LOCALE_CODES } from '../../src/i18n/config';
import de from '../../src/i18n/locales/de';
import {
  ANALYTICS_NOTICE_KEY,
  EMPTY_STORAGE_STATE,
  EXPECTED_GTM_URL,
  analyticsNotice,
  probeGoogle,
} from './analytics-support';
import { expectLayoutFits, waitForIslandHydration } from './support';

test.use({ storageState: EMPTY_STORAGE_STATE });

interface BannerGeometry {
  viewportWidth: number;
  viewportHeight: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  scrollWidth: number;
  clientWidth: number;
  buttons: Array<{ width: number; height: number; left: number; right: number; top: number; bottom: number }>;
  docOverflow: boolean;
}

async function bannerGeometry(page: Page): Promise<BannerGeometry> {
  const banner = analyticsNotice(page);
  await expect(banner).toBeVisible();
  const metrics = await banner.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    const buttons = [...element.querySelectorAll('button')].map((button) => {
      const box = button.getBoundingClientRect();
      return { width: box.width, height: box.height, left: box.left, right: box.right, top: box.top, bottom: box.bottom };
    });
    return {
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      buttons,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  return metrics;
}

function expectContained(metrics: BannerGeometry, label: string): void {
  expect(metrics.left, `${label}: left edge`).toBeGreaterThanOrEqual(-1);
  expect(metrics.right, `${label}: right edge`).toBeLessThanOrEqual(metrics.viewportWidth + 1);
  expect(metrics.top, `${label}: top edge`).toBeGreaterThanOrEqual(-1);
  expect(metrics.bottom, `${label}: bottom edge`).toBeLessThanOrEqual(metrics.viewportHeight + 1);
  expect(metrics.scrollWidth, `${label}: internal horizontal overflow`).toBeLessThanOrEqual(
    metrics.clientWidth + 1,
  );
  expect(metrics.docOverflow, `${label}: document overflow`).toBe(false);
  expect(metrics.buttons.length, `${label}: one Agree control`).toBe(1);
  for (const [index, box] of metrics.buttons.entries()) {
    // 2.5rem is 40px; allow floating-point subpixel rounding from the entrance transform.
    expect(box.width, `${label}: button ${index} width`).toBeGreaterThanOrEqual(39.5);
    expect(box.height, `${label}: button ${index} height`).toBeGreaterThanOrEqual(39.5);
    expect(box.left, `${label}: button ${index} left`).toBeGreaterThanOrEqual(metrics.left - 1);
    expect(box.right, `${label}: button ${index} right`).toBeLessThanOrEqual(metrics.right + 1);
    expect(box.top, `${label}: button ${index} top`).toBeGreaterThanOrEqual(metrics.top - 1);
    expect(box.bottom, `${label}: button ${index} bottom`).toBeLessThanOrEqual(metrics.bottom + 1);
  }
}

test.describe('Always-on analytics notice layout', () => {
  test('every locale keeps the first-visit notice and Agree control readable and contained at 390px and 320px', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const google = await probeGoogle(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const code of LOCALE_CODES) {
        const path = code === 'en' ? '/' : `/${code}/`;
        await page.goto(path, { waitUntil: 'load' });
        await expect(page.locator('html')).toHaveAttribute('data-analytics-banner', 'open');
        await expectLayoutFits(page);
        expectContained(await bannerGeometry(page), `${code} at ${width}px`);
      }
    }
    expect(google.externalRequests.length).toBeGreaterThan(0);
    expect(google.externalRequests.every((url) => url === EXPECTED_GTM_URL)).toBe(true);
  });

  test('desktop and tablet widths keep the banner clear of RTL and verbose copy', async ({ page }) => {
    test.setTimeout(120_000);
    await probeGoogle(page);
    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/', '/de/', '/ar/', '/vi/']) {
        await page.goto(path, { waitUntil: 'load' });
        await expect(analyticsNotice(page)).toBeVisible();
        await expectLayoutFits(page);
        expectContained(await bannerGeometry(page), `${path} at ${width}px`);
      }
    }
  });

  test('reserves document space so the footer bottom can scroll above the open notice', async ({
    page,
  }) => {
    await probeGoogle(page);
    await page.setViewportSize({ width: 320, height: 820 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/de/');
    await expect(analyticsNotice(page)).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-analytics-banner', 'open');
    await expect
      .poll(() =>
        page.evaluate(() =>
          Number.parseFloat(getComputedStyle(document.body).paddingBlockEnd),
        ),
      )
      .toBeGreaterThan(0);
    const spacing = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, left: 0, behavior: 'instant' });
      const notice = document.querySelector<HTMLElement>('[data-analytics-notice]')!;
      const footerEnd = document.querySelector<HTMLElement>('.site-footer .footer-bottom')!;
      const privacyLink = document.querySelector<HTMLElement>('.site-footer a[href="/de/privacy/"]')!;
      const noticeRect = notice.getBoundingClientRect();
      const footerEndRect = footerEnd.getBoundingClientRect();
      const privacyRect = privacyLink.getBoundingClientRect();
      return {
        reserved: Number.parseFloat(getComputedStyle(document.body).paddingBlockEnd),
        noticeHeight: noticeRect.height,
        noticeTop: noticeRect.top,
        footerEndBottom: footerEndRect.bottom,
        viewportHeight: window.innerHeight,
        footerEndVisible: footerEndRect.top >= 0 && footerEndRect.bottom <= window.innerHeight,
        privacyLinkVisible: privacyRect.top >= 0 && privacyRect.bottom <= window.innerHeight,
        rootOpen: document.documentElement.getAttribute('data-analytics-banner'),
      };
    });
    expect(spacing.rootOpen).toBe('open');
    expect(spacing.reserved).toBeGreaterThanOrEqual(spacing.noticeHeight + 20);
    expect(spacing.footerEndVisible).toBe(true);
    expect(spacing.privacyLinkVisible).toBe(true);
    expect(spacing.footerEndBottom).toBeLessThanOrEqual(spacing.noticeTop + 0.5);

    // The reserved space disappears again when the visitor acknowledges the notice.
    await analyticsNotice(page)
      .getByRole('button', { name: de['analyticsNotice.accept'], exact: true })
      .click();
    await expect(analyticsNotice(page)).toHaveCount(0);
    await expect(page.locator('.site-footer a[href="/de/privacy/"]')).toBeVisible();
    await expect(page.locator('.site-footer [data-analytics-preferences]')).toHaveCount(0);
    await expect(page.locator('html')).not.toHaveAttribute('data-analytics-banner', 'open');
    await expect
      .poll(() => page.evaluate(() => getComputedStyle(document.body).paddingBlockEnd))
      .toBe('0px');
  });

  test('first-visit notice sits below header popovers and never blocks search or navigation', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await probeGoogle(page);
    for (const { width, height } of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
      { width: 768, height: 600 },
      { width: 568, height: 320 },
    ]) {
      const where = `${width}x${height}`;
      await page.setViewportSize({ width, height });
      await page.goto('/', { waitUntil: 'load' });
      await expect(analyticsNotice(page), `notice for ${where}`).toBeVisible();
      await waitForIslandHydration(page, '.header-search-button');

      // The lower results and footer sit where the banner paints on a first visit.
      await page.locator('.header-search-button').click();
      await page.locator('.search-result').first().waitFor({ state: 'visible' });
      await page.locator('.search-dialog-input').click({ timeout: 2000 });
      const lastResult = page.locator('.search-result').last();
      const resultHref = await lastResult.getAttribute('href');
      expect(resultHref, `last search result href for ${where}`).toBeTruthy();
      await lastResult.click({ timeout: 2500 });
      await expect(page).toHaveURL(new RegExp(`${resultHref!.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`));

      await page.goto('/', { waitUntil: 'load' });
      await expect(analyticsNotice(page), `notice after search for ${where}`).toBeVisible();
      await waitForIslandHydration(page, '.lang-button');
      await page.locator('.lang-button').click();
      await expect(page.locator('.lang-panel')).toBeVisible();
      await page.locator('.lang-option[hreflang="es"]').click({ timeout: 2500 });
      await expect(page).toHaveURL(/\/es\/$/);

      await page.goto('/', { waitUntil: 'load' });
      await expect(analyticsNotice(page), `notice before appearance menu for ${where}`).toBeVisible();
      await waitForIslandHydration(page, '.theme-button');
      await page.locator('.theme-button').click();
      await expect(page.locator('.theme-menu')).toBeVisible();
      await page.locator('.theme-option').last().click({ timeout: 2500 });
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await page.locator('.theme-button').click();
      await page.locator('.theme-option').first().click({ timeout: 2500 });
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');

      await page.goto('/', { waitUntil: 'load' });
      await expect(analyticsNotice(page), `notice before mobile menu for ${where}`).toBeVisible();
      await waitForIslandHydration(page, '.menu-toggle');
      await page.locator('.menu-toggle').click();
      await expect(page.locator('.mobile-panel')).toBeVisible();
      await page.locator('.mobile-link[href="/terms/"]').click({ timeout: 2500 });
      await expect(page).toHaveURL(/\/terms\/$/);
    }
    expect(await page.evaluate((key) => localStorage.getItem(key), ANALYTICS_NOTICE_KEY)).toBeNull();
  });
});
