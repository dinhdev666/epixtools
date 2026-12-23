import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LOCALE_CODES } from '../../src/i18n/config';
import de from '../../src/i18n/locales/de';
import { EMPTY_STORAGE_STATE, consentBanner, footerPrivacySettings, probeGoogle } from './analytics-support';
import { expectLayoutFits } from './support';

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
  const banner = consentBanner(page);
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
  expect(metrics.buttons.length, `${label}: three controls`).toBe(3);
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

test.describe('Analytics consent layout', () => {
  test('every locale keeps the first-visit banner controls readable and contained at 390px and 320px', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    const google = await probeGoogle(page);
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const code of LOCALE_CODES) {
        const path = code === 'en' ? '/' : `/${code}/`;
        await page.goto(path, { waitUntil: 'load' });
        await expect(page.locator('html')).toHaveAttribute('data-analytics-consent', 'undecided');
        await expectLayoutFits(page);
        expectContained(await bannerGeometry(page), `${code} at ${width}px`);
      }
    }
    expect(google.externalRequests).toEqual([]);
  });

  test('desktop and tablet widths keep the banner clear of RTL and verbose copy', async ({ page }) => {
    test.setTimeout(120_000);
    await probeGoogle(page);
    for (const width of [1440, 1024, 768]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/', '/de/', '/ar/', '/vi/']) {
        await page.goto(path, { waitUntil: 'load' });
        await expect(consentBanner(page)).toBeVisible();
        await expectLayoutFits(page);
        expectContained(await bannerGeometry(page), `${path} at ${width}px`);
      }
    }
  });

  test('reserves document space so footer privacy settings can scroll above the open banner', async ({
    page,
  }) => {
    await probeGoogle(page);
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto('/de/');
    await expect(consentBanner(page)).toBeVisible();
    await page.waitForTimeout(350);
    const spacing = await page.evaluate(() => {
      window.scrollTo({ top: document.documentElement.scrollHeight, left: 0, behavior: 'instant' });
      const banner = document.querySelector<HTMLElement>('[data-analytics-consent-banner]')!;
      const footerButton = document.querySelector<HTMLElement>('.site-footer [data-analytics-preferences]')!;
      const disclaimer = document.querySelector<HTMLElement>('.footer-disclaimer')!;
      const bannerRect = banner.getBoundingClientRect();
      const buttonRect = footerButton.getBoundingClientRect();
      const disclaimerRect = disclaimer.getBoundingClientRect();
      return {
        reserved: Number.parseFloat(getComputedStyle(document.body).paddingBlockEnd),
        bannerHeight: bannerRect.height,
        bannerTop: bannerRect.top,
        footerBottom: buttonRect.bottom,
        disclaimerBottom: disclaimerRect.bottom,
        viewportHeight: window.innerHeight,
        footerVisible: buttonRect.top >= 0 && buttonRect.bottom <= window.innerHeight,
        rootOpen: document.documentElement.getAttribute('data-analytics-banner'),
      };
    });
    expect(spacing.rootOpen).toBe('open');
    expect(spacing.reserved).toBeGreaterThanOrEqual(spacing.bannerHeight + 20);
    expect(spacing.footerVisible).toBe(true);
    expect(spacing.footerBottom).toBeLessThanOrEqual(spacing.bannerTop + 0.5);
    expect(spacing.disclaimerBottom).toBeLessThanOrEqual(spacing.bannerTop + 0.5);

    // The reserved space disappears again when the visitor dismisses the banner.
    await consentBanner(page).getByRole('button', { name: de['common.close'], exact: true }).click();
    await expect(consentBanner(page)).toHaveCount(0);
    await expect(footerPrivacySettings(page)).toBeVisible();
    await expect(page.locator('html')).not.toHaveAttribute('data-analytics-banner', 'open');
    expect(await page.evaluate(() => getComputedStyle(document.body).paddingBlockEnd)).toBe('0px');
  });
});
