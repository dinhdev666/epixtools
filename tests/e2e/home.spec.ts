import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LOCALE_CODES } from '../../src/i18n/config';
import ar from '../../src/i18n/locales/ar';
import fa from '../../src/i18n/locales/fa';
import vi from '../../src/i18n/locales/vi';
import yue from '../../src/i18n/locales/yue';
import { expectNoHorizontalOverflow } from './support';

const html = (page: Page) => page.locator('html');

test.describe('Home, localization and appearance', () => {
  test('English home renders complete metadata, three tools, thirty languages and real hero art', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(html(page)).toHaveAttribute('lang', 'en');
    await expect(html(page)).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle('EpixTools — Free online tools that stay in your browser');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /Create custom QR codes, compress images, and download YouTube thumbnails/,
    );
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://epixtools.com/');
    await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(LOCALE_CODES.length + 1);
    await expect(page.locator('link[hreflang="ar"]')).toHaveAttribute('href', 'https://epixtools.com/ar/');
    await expect(page.locator('link[hreflang="x-default"]')).toHaveAttribute('href', 'https://epixtools.com/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute(
      'content',
      'https://epixtools.com/og-image.png',
    );
    await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image');
    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', '/favicon.svg');
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/site.webmanifest');

    const structured = await page
      .locator('script[type="application/ld+json"]')
      .evaluateAll((scripts) =>
        scripts.flatMap((script) => JSON.parse(script.textContent ?? '[]') as Array<{ '@type'?: string }>),
      );
    expect(structured.map((item) => item['@type'])).toEqual(['WebSite', 'Organization']);

    const heading = page.locator('h1');
    await expect(heading).toContainText('Small tools.');
    await expect(heading).toContainText('Zero uploads.');
    await expect(page.locator('.hero-actions .btn-primary')).toHaveAttribute('href', '#tools');
    await expect(page.locator('.deck-card.qr-card .qr-surface svg')).toBeVisible();
    await expect(page.locator('.deck-card.qr-card')).toContainText('Live QR preview');
    await expect(page.locator('.deck-note')).toContainText('QR is live. Other previews are illustrative.');
    await expect(page.locator('.hero-proof')).toContainText('30 languages');
    await expect(page.locator('#languages-title')).toHaveText('Thirty languages. Same simple tools.');

    const cards = page.locator('.tools-grid .tool-card');
    await expect(cards).toHaveCount(3);
    expect(await cards.evaluateAll((items) => items.map((item) => item.getAttribute('href')))).toEqual([
      '/tools/qr-code/',
      '/tools/compress-image/',
      '/tools/youtube-thumbnail/',
    ]);
    await expect(page.locator('.language-cloud .language-chip')).toHaveCount(LOCALE_CODES.length);
    const expectedHrefs = LOCALE_CODES.map((code) => (code === 'en' ? '/' : `/${code}/`));
    expect(
      await page.locator('.language-cloud .language-chip').evaluateAll((items) => items.map((item) => item.getAttribute('href'))),
    ).toEqual(expectedHrefs);

    const footer = page.locator('footer.site-footer');
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toContainText('© 2026 EpixTools. Built by Phạm Văn Định.');
    await expect(footer).toContainText('Not affiliated with YouTube.');
    await expect(footer).toContainText('MIT License');
    await expect(footer).toContainText('Source code');
  });

  test('language menu focuses its search, filters live, and switches to Arabic RTL and Vietnamese', async ({
    page,
  }) => {
    await page.goto('/');
    const trigger = page.locator('.lang-button');
    await trigger.click();
    const panel = page.locator('.lang-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('role', 'dialog');
    const search = panel.locator('.lang-search');
    await expect(search).toBeFocused();
    await expect(panel.locator('.lang-option')).toHaveCount(LOCALE_CODES.length);

    await search.fill('arabic');
    await expect(panel.locator('.lang-option')).toHaveCount(2);
    await expect(panel.locator('.lang-option[href="/ar/"]')).toHaveAttribute('hreflang', 'ar');
    // The current locale is marked, and a new query that matches nothing reports it politely.
    await search.fill('zzzz-no-such-language');
    await expect(panel.locator('.lang-empty')).toHaveAttribute('role', 'status');
    await expect(panel.locator('.lang-option')).toHaveCount(0);
    await search.fill('arabic');

    await Promise.all([
      page.waitForURL('**/ar/'),
      panel.locator('.lang-option[href="/ar/"]').click(),
    ]);
    await expect(html(page)).toHaveAttribute('lang', 'ar');
    await expect(html(page)).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveTitle(ar['home.metaTitle']);
    await expect(page.locator('h1')).toContainText(ar['home.heroTitleLine1']);
    await expect(page.locator('h1')).toContainText(ar['home.heroTitleLine2']);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://epixtools.com/ar/');
    await expect(page.locator('link[hreflang="en"]')).toHaveAttribute('href', 'https://epixtools.com/');
    await expect(page.locator('.lang-button')).toContainText('العربية');
    await expectNoHorizontalOverflow(page);

    await page.locator('.lang-button').click();
    await expect(page.locator('.lang-search')).toBeFocused();
    await page.locator('.lang-search').fill('viet');
    await expect(page.locator('.lang-option')).toHaveCount(1);
    await Promise.all([
      page.waitForURL('**/vi/'),
      page.locator('.lang-option[href="/vi/"]').click(),
    ]);
    await expect(html(page)).toHaveAttribute('lang', 'vi');
    await expect(html(page)).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle(vi['home.metaTitle']);
    await expect(page.locator('h1')).toContainText(vi['home.heroTitleLine1']);
    await expect(page.locator('.lang-button')).toContainText('Tiếng Việt');
    await expectNoHorizontalOverflow(page);

    // Escape and outside-click both dismiss the menu and return focus to its trigger.
    await page.locator('.lang-button').click();
    await expect(page.locator('.lang-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.lang-panel')).toHaveCount(0);
    await expect(page.locator('.lang-button')).toBeFocused();
    await page.locator('.lang-button').click();
    await page.locator('h1').click();
    await expect(page.locator('.lang-panel')).toHaveCount(0);
  });

  test('language menu finds and opens the new Persian RTL and Cantonese locales', async ({
    page,
  }) => {
    await page.goto('/');
    const trigger = page.locator('.lang-button');
    await trigger.click();
    const search = page.locator('.lang-search');
    await expect(search).toBeFocused();

    await search.fill('persian');
    await expect(page.locator('.lang-option')).toHaveCount(1);
    await Promise.all([
      page.waitForURL('**/fa/'),
      page.locator('.lang-option[href="/fa/"]').click(),
    ]);
    await expect(html(page)).toHaveAttribute('lang', 'fa');
    await expect(html(page)).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveTitle(fa['home.metaTitle']);
    await expect(page.locator('h1')).toContainText(fa['home.heroTitleLine1']);
    await expect(page.locator('h1')).toContainText(fa['home.heroTitleLine2']);
    await expect(trigger).toContainText('فارسی');
    await expect(page.locator('.hero-proof')).toContainText('30');
    await expectNoHorizontalOverflow(page);

    await trigger.click();
    await expect(search).toBeFocused();
    await search.fill('cantonese');
    await expect(page.locator('.lang-option')).toHaveCount(1);
    await Promise.all([
      page.waitForURL('**/yue/'),
      page.locator('.lang-option[href="/yue/"]').click(),
    ]);
    await expect(html(page)).toHaveAttribute('lang', 'yue');
    await expect(html(page)).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle(yue['home.metaTitle']);
    await expect(page.locator('h1')).toContainText(yue['home.heroTitleLine1']);
    await expect(page.locator('h1')).toContainText(yue['home.heroTitleLine2']);
    await expect(trigger).toContainText('粵語');
    await expect(page.locator('.hero-proof')).toContainText('30');
    await expectNoHorizontalOverflow(page);
  });

  test('system theme follows the OS live while explicit choices persist across reloads', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const light = page.getByRole('button', { name: 'Light', exact: true });
    const system = page.getByRole('button', { name: 'System', exact: true });
    const dark = page.getByRole('button', { name: 'Dark', exact: true });

    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await expect(system).toHaveAttribute('aria-pressed', 'true');
    await expect(dark).toHaveAttribute('aria-pressed', 'false');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBeNull();

    await light.click();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('light');

    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('dark');
    await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await page.getByRole('button', { name: 'System', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('system');
    await expect(page.getByRole('button', { name: 'System', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.emulateMedia({ colorScheme: 'light' });
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('system');
  });

  test('theme toggling still works when localStorage throws', async ({ page }) => {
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
    await page.emulateMedia({ colorScheme: 'light' });
    await page.goto('/');
    await expect(html(page)).toHaveAttribute('data-theme', 'light');

    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await expect(page.getByRole('button', { name: 'Dark', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.getByRole('button', { name: 'Light', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await expect(page.getByRole('button', { name: 'Light', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(errors).toEqual([]);
  });

  test('keyboard skip link, desktop navigation, and visible focus reach the tools', async ({
    page,
  }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.locator('.skip-link');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await skip.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    await expect(page.locator('#main-content')).toBeFocused();

    const desktopNav = page.locator('.desktop-nav');
    await expect(desktopNav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    for (const [name, href] of [
      ['QR Code', '/tools/qr-code/'],
      ['Compress Image', '/tools/compress-image/'],
      ['YouTube Thumbnails', '/tools/youtube-thumbnail/'],
    ] as const) {
      await expect(desktopNav.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    await desktopNav.getByRole('link', { name: 'Compress Image', exact: true }).click();
    await page.waitForURL('**/tools/compress-image/');
    await expect(page.getByRole('heading', { level: 1, name: 'Image Compressor' })).toBeVisible();
    await expect(page.locator('.desktop-nav').getByRole('link', { name: 'Compress Image', exact: true })).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('Mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('frosted sheet holds all four links, closes with Escape, and returns focus', async ({
    page,
  }) => {
    await page.goto('/');
    await expectNoHorizontalOverflow(page);
    const toggle = page.locator('.menu-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName('Open navigation menu');
    await expect(page.locator('.desktop-nav')).toBeHidden();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName('Close navigation menu');
    const sheet = page.locator('#mobile-navigation');
    await expect(sheet).toBeVisible();
    const links = sheet.getByRole('link');
    await expect(links).toHaveCount(4);
    expect(await links.evaluateAll((items) => items.map((item) => item.getAttribute('href')))).toEqual([
      '/',
      '/tools/qr-code/',
      '/tools/compress-image/',
      '/tools/youtube-thumbnail/',
    ]);
    await expect(sheet.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute('aria-current', 'page');

    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toBeFocused();

    await toggle.click();
    await page.locator('.hero-proof li').first().click();
    await expect(sheet).toHaveCount(0);

    await toggle.click();
    await Promise.all([
      page.waitForURL('**/tools/qr-code/'),
      sheet.getByRole('link', { name: 'QR Code', exact: true }).click(),
    ]);
    await expect(page.getByRole('heading', { level: 1, name: 'QR Code Generator' })).toBeVisible();
    await expect(page.locator('#mobile-navigation')).toHaveCount(0);
    await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expectNoHorizontalOverflow(page);
  });
});
