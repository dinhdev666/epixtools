import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { LOCALE_CODES } from '../../src/i18n/config';
import ar from '../../src/i18n/locales/ar';
import fa from '../../src/i18n/locales/fa';
import vi from '../../src/i18n/locales/vi';
import yue from '../../src/i18n/locales/yue';
import { expectNoHorizontalOverflow, waitForIslandHydration } from './support';

const html = (page: Page) => page.locator('html');

async function openThemeMenu(page: Page) {
  await waitForIslandHydration(page, '.theme-button');
  await page.locator('.theme-button').click();
  await expect(page.locator('.theme-menu')).toBeVisible();
}

test.describe('Home, localization and appearance', () => {
  test('English home renders metadata, generic privacy-first overview, thirty languages and footer', async ({
    page,
  }) => {
    await page.goto('/');

    await expect(html(page)).toHaveAttribute('lang', 'en');
    await expect(html(page)).toHaveAttribute('dir', 'ltr');
    await expect(page).toHaveTitle('EpixTools — Free online tools that stay in your browser');
    await expect(page.locator('meta[name="description"]')).toHaveAttribute(
      'content',
      /Free browser tools for everyday tasks/,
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
    expect(JSON.stringify(structured)).not.toContain('Phạm Văn Định');
    expect(await page.content()).not.toMatch(/github\.com|GitHub Pages/i);

    const heading = page.locator('h1');
    await expect(heading).toContainText('Everything you need.');
    await expect(heading).toContainText('Nothing you upload.');
    await expect(page.locator('.hero-description')).toContainText('ready in one tab');
    const heroSearch = page.locator('.hero-search');
    await expect(heroSearch).toHaveAttribute('role', 'search');
    await expect(heroSearch).toHaveAttribute('action', '/tools/');
    await expect(heroSearch.locator('input[name="q"]')).toBeVisible();
    await expect(heroSearch.locator('.hero-search-submit')).toContainText('Search tools');
    await expect(page.locator('.hero-actions .btn-primary')).toHaveAttribute('href', '/tools/');
    await expect(page.locator('.hero-actions .btn-primary')).toContainText('Explore all tools');
    await expect(page.locator('.hero-actions .btn-secondary')).toHaveAttribute('href', '#privacy');
    await expect(page.locator('.hero-actions .btn-secondary')).toContainText('See how privacy works');
    await expect(page.locator('.hero-visual .hero-deck')).toBeVisible();
    await expect(page.locator('.hero-deck .hero-tool')).toHaveCount(6);
    await expect(page.locator('.hero-deck .hero-tool').first()).toContainText('QR Code Generator');
    await expect(page.locator('.hero-deck .hero-tool').first()).toHaveAttribute('href', '/tools/qr-code/');
    await expect(page.locator('.hero-visual .hero-float')).toHaveCount(3);
    await expect(page.locator('.hero-proof')).toContainText('100% free');
    await expect(page.locator('.hero-proof')).toContainText('Runs on your device');
    await expect(page.locator('.hero-proof')).toContainText('30 languages');

    // The home page showcases the toolbox, but stays free of tool-specific disclaimers.
    const main = page.locator('main');
    await expect(
      main.locator(
        '.tool-card, .new-tool-card, .tools-grid, .home-new-grid, .home-more-grid, .deck-card, .qr-card, .thumb-card, .image-card',
      ),
    ).toHaveCount(0);
    await expect(main).not.toContainText(/YouTube|thumbnail/i);

    const stats = page.locator('.stats-band .stat');
    await expect(stats).toHaveCount(4);
    await expect(stats.nth(0)).toContainText('53');
    await expect(stats.nth(0)).toContainText('free browser tools');
    await expect(stats.nth(1)).toContainText('30');
    await expect(stats.nth(1)).toContainText('languages supported');
    await expect(stats.nth(2)).toContainText('0 bytes');
    await expect(stats.nth(2)).toContainText('uploaded to EpixTools');
    await expect(stats.nth(3)).toContainText('Free');

    const categories = page.locator('#categories');
    await expect(categories.getByRole('heading', { name: 'Start with what you need.' })).toBeVisible();
    await expect(categories.locator('.category-card')).toHaveCount(5);
    await expect(categories.locator('.category-card').first()).toContainText('Generators');
    await expect(categories.locator('.category-card').first()).toHaveAttribute(
      'href',
      '/tools/?category=generators',
    );
    await expect(categories.locator('.category-card').nth(1)).toHaveAttribute(
      'href',
      '/tools/?category=images',
    );

    const privacy = page.locator('#privacy');
    await expect(privacy.getByRole('heading', { name: 'Your work stays yours.' })).toBeVisible();
    await expect(privacy.locator('.privacy-point')).toHaveCount(3);
    for (const point of ['No file uploads', 'No account needed', 'Analytics is always on']) {
      await expect(privacy.locator('.privacy-points')).toContainText(point);
    }
    await expect(privacy.locator('.privacy-flow')).toContainText('Your file');
    await expect(privacy.locator('.privacy-flow')).toContainText('Your browser');
    await expect(privacy.locator('.privacy-flow')).toContainText('Your download');
    await expect(privacy.locator('.flow-block')).toContainText('No upload to EpixTools');
    await expect(privacy.locator('.zero-value')).toHaveText('0 bytes');

    await expect(page.locator('.free-panel')).toHaveCount(0);

    const steps = page.locator('.steps-panel .step');
    await expect(steps).toHaveCount(3);
    await expect(steps.locator('.step-title')).toHaveText([
      'Pick a tool',
      'Work in your browser',
      'Save the result',
    ]);

    await expect(page.locator('#languages-title')).toHaveText('30 languages. Same simple tools.');

    const faq = page.locator('.faq-section');
    await expect(faq.getByRole('heading', { name: 'Questions, answered.' })).toBeVisible();
    await expect(faq.locator('.faq-item')).toHaveCount(4);
    await expect(faq.locator('.faq-item summary')).toContainText([
      'Are EpixTools really free?',
      'Are my files uploaded to your servers?',
      'Do I need an account?',
      'Does it work on phones and tablets?',
    ]);
    await expect(faq.locator('.faq-list')).not.toContainText(
      /YouTube|thumbnail|affiliat|copyright|permission/i,
    );

    await expect(page.locator('.close-title')).toHaveText('Find the right tool for the task.');
    await expect(page.locator('.close-actions .btn-primary')).toHaveAttribute('href', '/tools/');
    await expect(page.locator('.close-actions .btn-secondary')).toHaveAttribute('href', '#privacy');

    await expect(page.locator('.language-cloud .language-chip')).toHaveCount(LOCALE_CODES.length);
    const expectedHrefs = LOCALE_CODES.map((code) => (code === 'en' ? '/' : `/${code}/`));
    expect(
      await page.locator('.language-cloud .language-chip').evaluateAll((items) => items.map((item) => item.getAttribute('href'))),
    ).toEqual(expectedHrefs);

    const footer = page.locator('footer.site-footer');
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toContainText('© 2026 EpixTools. All rights reserved.');
    await expect(footer).not.toContainText('Phạm Văn Định');
    await expect(footer).toContainText('Private by design. Tools run in your browser.');
    await expect(footer).not.toContainText(
      /YouTube|thumbnail|affiliat|copyright|permission/i,
    );
    await expect(footer.locator('.footer-disclaimer')).toHaveCount(0);
    await expect(footer).not.toContainText(/GitHub|Source code|Contributing/i);
    await expect(footer.locator('a[href*="github"]')).toHaveCount(0);
    for (const [name, href] of [
      ['All tools', '/tools/'],
      ['About', '/about/'],
      ['Privacy Policy', '/privacy/'],
      ['Terms of Use', '/terms/'],
      ['Contact', '/contact/'],
    ] as const) {
      await expect(footer.getByRole('link', { name, exact: true })).toHaveAttribute('href', href);
    }
    await expect(footer.locator('.footer-donate-link')).toHaveCount(0);
    await expect(footer.locator('a[href="https://www.buymeacoffee.com/"]')).toHaveCount(0);
  });

  test('language menu is opaque, focuses search, filters live, and switches to Arabic RTL and Vietnamese', async ({
    page,
  }) => {
    await page.goto('/');
    const trigger = page.locator('.lang-button');
    await waitForIslandHydration(page, '.lang-button');
    await trigger.click();
    const panel = page.locator('.lang-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute('role', 'dialog');
    const surface = await panel.evaluate((element) => {
      const style = getComputedStyle(element);
      return { background: style.backgroundColor, backdrop: style.backdropFilter };
    });
    expect(surface.background).toMatch(/^rgb\(/);
    expect(surface.backdrop).toBe('none');
    const search = panel.locator('.lang-search');
    await expect(search).toBeFocused();
    await expect(panel.locator('.lang-option')).toHaveCount(LOCALE_CODES.length);

    await search.fill('arabic');
    await expect(panel.locator('.lang-option')).toHaveCount(2);
    await expect(panel.locator('.lang-option[href="/ar/"]')).toHaveAttribute('hreflang', 'ar');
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

    await waitForIslandHydration(page, '.lang-button');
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
    await expect(page.locator('footer.site-footer')).not.toContainText(/GitHub|Pages/i);
    await expectNoHorizontalOverflow(page);

    await waitForIslandHydration(page, '.lang-button');
    await page.locator('.lang-button').click();
    await expect(page.locator('.lang-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('.lang-panel')).toHaveCount(0);
    await expect(page.locator('.lang-button')).toBeFocused();
    await page.locator('.lang-button').click();
    await page.locator('h1').click();
    await expect(page.locator('.lang-panel')).toHaveCount(0);
  });

  test('language menu finds and opens the Persian RTL and Cantonese locales', async ({ page }) => {
    await page.goto('/');
    const trigger = page.locator('.lang-button');
    await waitForIslandHydration(page, '.lang-button');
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

    await waitForIslandHydration(page, '.lang-button');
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

  test('appearance is one compact trigger whose popover keeps light, system and dark working', async ({
    page,
  }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/');
    const trigger = page.locator('.theme-button');
    await expect(page.locator('.theme-switch')).toHaveCount(0);
    await expect(page.locator('.theme-menu')).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toHaveAccessibleName('Appearance: System');
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBeNull();
    const triggerWidth = await trigger.evaluate((element) => element.getBoundingClientRect().width);
    expect(triggerWidth).toBeLessThanOrEqual(48);

    await openThemeMenu(page);
    const light = page.locator('.theme-menu').getByRole('button', { name: 'Light', exact: true });
    const system = page.locator('.theme-menu').getByRole('button', { name: 'System', exact: true });
    await expect(system).toHaveAttribute('aria-pressed', 'true');
    await expect(system).toBeFocused();
    const menuSurface = await page.locator('.theme-menu').evaluate((element) => getComputedStyle(element).backgroundColor);
    expect(menuSurface).toMatch(/^rgb\(/);

    await light.click();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.theme-menu')).toHaveCount(0);
    await expect(trigger).toHaveAccessibleName('Appearance: Light');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('light');

    await page.reload();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await openThemeMenu(page);
    await expect(page.locator('.theme-menu').getByRole('button', { name: 'Light', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await page.locator('.theme-menu').getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('dark');
    await expect(trigger).toHaveAccessibleName('Appearance: Dark');

    await openThemeMenu(page);
    await page.keyboard.press('Escape');
    await expect(page.locator('.theme-menu')).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await openThemeMenu(page);
    await page.locator('.theme-menu').getByRole('button', { name: 'System', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    expect(await page.evaluate(() => localStorage.getItem('epixtools-theme'))).toBe('system');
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

    await openThemeMenu(page);
    await page.locator('.theme-menu').getByRole('button', { name: 'Dark', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'dark');
    await expect(page.locator('.theme-button')).toHaveAccessibleName('Appearance: Dark');
    await openThemeMenu(page);
    await page.locator('.theme-menu').getByRole('button', { name: 'Light', exact: true }).click();
    await expect(html(page)).toHaveAttribute('data-theme', 'light');
    await expect(page.locator('.theme-button')).toHaveAccessibleName('Appearance: Light');
    expect(errors).toEqual([]);
  });

  test('keyboard skip link, desktop navigation, and visible focus reach the directory', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.locator('.skip-link');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await skip.press('Enter');
    await expect(page).toHaveURL(/#main-content$/);
    await expect(page.locator('#main-content')).toBeFocused();

    const desktopNav = page.locator('.desktop-nav');
    await expect(desktopNav.locator('a')).toHaveCount(3);
    await expect(desktopNav.getByRole('link', { name: 'Home', exact: true })).toHaveAttribute(
      'aria-current',
      'page',
    );
    await expect(desktopNav.getByRole('link', { name: 'Tools', exact: true })).toHaveAttribute('href', '/tools/');
    await expect(desktopNav.getByRole('link', { name: 'About', exact: true })).toHaveAttribute('href', '/about/');
    await expect(page.locator('.header-donate')).toHaveCount(0);
    await expect(page.locator('.header-search-button')).toBeVisible();
    await desktopNav.getByRole('link', { name: 'Tools', exact: true }).click();
    await page.waitForURL('**/tools/');
    await expect(page.locator('.directory-search-input')).toBeVisible();
    await expect(
      page.locator('.desktop-nav').getByRole('link', { name: 'Tools', exact: true }),
    ).toHaveAttribute('aria-current', 'page');
  });
});

test.describe('Mobile navigation', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('frosted sheet holds primary and legal links, closes with Escape, and returns focus', async ({
    page,
  }) => {
    await page.goto('/');
    await expectNoHorizontalOverflow(page);
    await waitForIslandHydration(page, '.menu-toggle');
    const toggle = page.locator('.menu-toggle');
    await expect(toggle).toBeVisible();
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).toHaveAccessibleName('Open navigation menu');
    await expect(page.locator('.desktop-nav')).toBeHidden();
    await expect(page.locator('.header-donate')).toHaveCount(0);
    await expect(page.locator('.header-search-button')).toBeVisible();
    await expect(page.locator('.theme-button')).toBeVisible();

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAccessibleName('Close navigation menu');
    const sheet = page.locator('#mobile-navigation');
    await expect(sheet).toBeVisible();
    const links = sheet.getByRole('link');
    await expect(links).toHaveCount(6);
    expect(await links.evaluateAll((items) => items.map((item) => item.getAttribute('href')))).toEqual([
      '/',
      '/tools/',
      '/about/',
      '/contact/',
      '/privacy/',
      '/terms/',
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
      page.waitForURL('**/tools/'),
      sheet.getByRole('link', { name: 'Tools', exact: true }).click(),
    ]);
    await expect(page.locator('.directory-search-input')).toBeVisible();
    await expect(page.locator('#mobile-navigation')).toHaveCount(0);
    await expect(page.locator('.menu-toggle')).toHaveAttribute('aria-expanded', 'false');
    await expectNoHorizontalOverflow(page);
  });
});

test('hero search hands its term to the directory without a GET q request or window global', async ({
  page,
}) => {
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await page.goto('/');
  await page.locator('.hero-search-input').fill('md5');
  await page.locator('.hero-search-submit').click();
  await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
  await expect(page).toHaveURL(/\/tools\/$/);
  await expect(page.locator('.directory-search-input')).toHaveValue('md5');
  await expect(page.locator('.directory-card')).toHaveCount(1);
  expect(requests.some((url) => /[?&]q=/.test(url))).toBe(false);
  expect(await page.evaluate(() => '__epixtoolsInitialQuery' in window)).toBe(false);
});
