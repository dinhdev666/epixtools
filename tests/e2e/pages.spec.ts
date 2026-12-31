import { expect, test } from '@playwright/test';
import ar from '../../src/i18n/locales/ar';
import vi from '../../src/i18n/locales/vi';
import en from '../../src/i18n/en';
import { CONTACT_EMAIL, DONATE_URL } from '../../src/config/site';
import { LOCALE_CODES } from '../../src/i18n/config';
import { expectNoHorizontalOverflow } from './support';

const INFO_ROUTES = [
  { route: 'about', path: '/about/' },
  { route: 'privacy', path: '/privacy/' },
  { route: 'terms', path: '/terms/' },
  { route: 'contact', path: '/contact/' },
] as const;

const ALL_ENGLISH_PATHS = [
  '/',
  '/tools/',
  '/about/',
  '/privacy/',
  '/terms/',
  '/contact/',
  '/tools/qr-code/',
  '/tools/compress-image/',
  '/tools/youtube-thumbnail/',
  '/tools/md5-hash/',
  '/tools/crop-image/',
  '/tools/resize-image/',
  '/tools/screen-dpi/',
  '/tools/qr-code-scanner/',
  '/tools/favicon-generator/',
  '/tools/base64-encoder/',
  '/tools/image-converter/',
  '/tools/password-generator/',
  '/tools/json-formatter/',
  '/tools/exif-viewer/',
  '/tools/color-converter/',
  '/tools/color-contrast-checker/',
  '/tools/uuid-generator/',
  '/tools/unix-timestamp-converter/',
  '/tools/sha-hash-generator/',
  '/tools/text-diff/',
  '/tools/url-encoder/',
  '/tools/text-case-converter/',
  '/tools/word-counter/',
  '/tools/age-calculator/',
  '/tools/unit-converter/',
  '/tools/jwt-decoder/',
  '/tools/csv-json-converter/',
  '/tools/rotate-image/',
  '/tools/image-palette/',
  '/tools/css-gradient-generator/',
];

function english(key: string): string {
  return (en as Record<string, string>)[key] ?? '';
}

test.describe('About, Privacy, Terms and Contact', () => {
  for (const pageInfo of INFO_ROUTES) {
    test(`${pageInfo.route} renders complete metadata, localized content and safe surfaces`, async ({
      page,
      request,
    }) => {
      const response = await page.goto(pageInfo.path);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(english(`${pageInfo.route}.metaTitle`));
      await expect(page.locator('meta[name="description"]')).toHaveAttribute(
        'content',
        english(`${pageInfo.route}.metaDescription`),
      );
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
        'href',
        `https://epixtools.com${pageInfo.path}`,
      );
      await expect(page.locator('link[rel="alternate"][hreflang]')).toHaveCount(LOCALE_CODES.length + 1);
      await expect(page.locator('main h1')).toHaveText(english(`${pageInfo.route}.title`));
      await expect(page.locator('.info-lead')).toHaveText(english(`${pageInfo.route}.intro`));
      const html = await response!.text();
      expect(html).not.toMatch(/github\.com|github\.io|GitHub Pages|Source code|Contributing/i);
      await expect(page.locator('footer.site-footer')).toBeVisible();
      await expect(page.locator('.desktop-nav')).toBeVisible();
      await expectNoHorizontalOverflow(page);
      const rel = await request.get('/robots.txt');
      expect(rel.status()).toBe(200);
    });
  }

  test('About explains the product, links to Contact and uses the placeholder Donate destination safely', async ({
    page,
  }) => {
    await page.goto('/about/');
    await expect(page.locator('main h1')).toHaveText('Simple tools. Private by default.');
    await expect(page.locator('.info-document')).toContainText('Why EpixTools exists');
    await expect(page.locator('.info-document')).toContainText('Local processing first');
    await expect(page.locator('.info-document')).toContainText('Clear about limits');
    await expect(page.locator('.info-document')).toContainText('Useful in your language');
    await expect(page.locator('.info-document')).not.toContainText('Phạm Văn Định');
    await expect(page.locator('.info-document')).not.toContainText(/YouTube|Vietnam/i);
    await expect(page.locator('.about-principle')).toHaveCount(3);
    const donate = page.locator('.info-side-card').filter({ hasText: 'Support EpixTools' }).locator('a.btn');
    await expect(donate).toHaveAttribute('href', DONATE_URL);
    await expect(donate).toHaveAttribute('target', '_blank');
    await expect(donate).toHaveAttribute('rel', /noopener/);
    await expect(donate).toHaveAttribute('rel', /noreferrer/);
    await expect(page.locator('.info-side-card').filter({ hasText: 'Get in touch' }).locator('a.btn')).toHaveAttribute(
      'href',
      '/contact/',
    );
  });

  test('Privacy Policy covers generic local processing, storage keys, always-on analytics, third-party requests, rights and contact', async ({
    page,
  }) => {
    await page.goto('/privacy/');
    const document = page.locator('.info-legal');
    await expect(document.locator('.info-date')).toHaveText('Last updated: December 31, 2026');
    await expect(document.locator('.info-section')).toHaveCount(9);
    for (const heading of [
      'Scope and local processing',
      'What is stored in your browser',
      'Network requests and third-party content',
      'Google Analytics',
      'Donations and external links',
      'Your privacy rights',
      'Children’s privacy',
      'Changes to this policy',
      'Privacy questions',
    ]) {
      await expect(document.locator('h2')).toContainText([heading]);
    }
    await expect(document).toContainText('epixtools-theme');
    await expect(document).toContainText('epixtools-analytics-notice');
    await expect(document).toContainText('acknowledged');
    await expect(document).not.toContainText('epixtools-analytics-consent');
    await expect(document).toContainText('Google Tag Manager');
    await expect(document).toContainText('Google Analytics');
    await expect(document).toContainText('always on');
    await expect(document).toContainText('There is no opt-out control');
    await expect(document).not.toContainText('Essential only');
    await expect(document).not.toContainText('Privacy settings');
    await expect(document).toContainText('_ga and _ga_*');
    await expect(document).not.toContainText('granted or denied');
    await expect(document).toContainText('If you do not agree to this use, please do not use EpixTools');
    await expect(document).toContainText('United States and other countries');
    await expect(document).toContainText('GDPR');
    await expect(document).not.toContainText('no analytics or tracking scripts');
    await expect(document).toContainText('third-party service');
    await expect(document).not.toContainText(/YouTube|i\.ytimg\.com|Buy Me a Coffee|Patreon|Vietnam/i);
    await expect(document).not.toContainText('Phạm Văn Định');
    await expect(document).toContainText(CONTACT_EMAIL);
    await expect(document.locator(`a[href="mailto:${CONTACT_EMAIL}"]`)).toBeVisible();
    await expect(document.locator('a[href="/contact/"]')).toBeVisible();
  });

  test('Terms of Use covers acceptable use, rights, third parties, disclaimer, liability, donations and generic governing law', async ({
    page,
  }) => {
    await page.goto('/terms/');
    const document = page.locator('.info-legal');
    await expect(document.locator('.info-date')).toHaveText('Last updated: December 31, 2026');
    await expect(document.locator('.info-section')).toHaveCount(10);
    await expect(document).toContainText('Acceptable use');
    await expect(document).toContainText('Your content and our site');
    await expect(document).toContainText(
      'EpixTools uses Google Tag Manager and Google Analytics, which load automatically',
    );
    await expect(document).toContainText('PolyForm Noncommercial License 1.0.0');
    await expect(document).toContainText('No warranty');
    await expect(document).toContainText('Limitation of liability');
    await expect(document).toContainText('voluntary');
    await expect(document).toContainText('jurisdiction where the EpixTools operator is established');
    await expect(document).toContainText('United States');
    await expect(document).toContainText('European Economic Area');
    await expect(document).not.toContainText(/laws of Vietnam|YouTube|i\.ytimg\.com|Buy Me a Coffee|Patreon/i);
    await expect(document).not.toContainText('Phạm Văn Định');
    await expect(document).toContainText(CONTACT_EMAIL);
    await expect(document.locator(`a[href="mailto:${CONTACT_EMAIL}"]`)).toBeVisible();
  });

  test('Contact provides a working mailto card and privacy guidance', async ({ page }) => {
    await page.goto('/contact/');
    const document = page.locator('.info-document');
    await expect(page.locator('main h1')).toHaveText('Questions, feedback, or a broken tool?');
    await expect(document).toContainText('Email');
    await expect(document).toContainText('What to expect');
    await expect(document).not.toContainText('Phạm Văn Định');
    const card = page.locator('.contact-email-card');
    await expect(card).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
    await expect(card).toHaveAccessibleName(`Send email to ${CONTACT_EMAIL}`);
    await expect(page.locator('.info-side-card')).toContainText('Do not include passwords, private keys, or sensitive personal data.');
    await expect(page.locator('.info-side-card a.btn')).toHaveAttribute('href', '/privacy/');
  });

  test('Donate placeholder is centrally used in header, footer and About with safe external attributes', async ({
    page,
  }) => {
    expect(DONATE_URL).toBe('https://www.buymeacoffee.com/');
    await page.goto('/');
    for (const selector of ['.header-donate', '.footer-donate-link']) {
      const link = page.locator(selector);
      await expect(link).toHaveAttribute('href', DONATE_URL);
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toContainText('Donate');
    }
    await page.goto('/about/');
    const aboutDonate = page.locator('.info-side-card a.btn').filter({ hasText: 'Donate' });
    await expect(aboutDonate).toHaveAttribute('href', DONATE_URL);
    await expect(aboutDonate).toHaveAttribute('rel', 'noopener noreferrer');
  });

  test('localized legal pages keep localized titles and RTL direction', async ({ page }) => {
    await page.goto('/vi/about/');
    await expect(page).toHaveTitle(vi['about.metaTitle']);
    await expect(page.locator('main h1')).toHaveText(vi['about.title']);
    await expect(page.locator('.info-side-card').filter({ hasText: vi['about.donateTitle'] }).locator('a.btn')).toHaveAttribute(
      'href',
      DONATE_URL,
    );
    await page.goto('/vi/privacy/');
    await expect(page).toHaveTitle(vi['privacy.metaTitle']);
    await expect(page.locator('main h1')).toHaveText(vi['privacy.title']);
    await expect(page.locator('.info-legal')).toContainText(vi['privacy.localTitle']);
    await page.goto('/vi/terms/');
    await expect(page).toHaveTitle(vi['terms.metaTitle']);
    await expect(page.locator('.info-legal')).toContainText(vi['terms.lawTitle']);
    await page.goto('/vi/contact/');
    await expect(page).toHaveTitle(vi['contact.metaTitle']);
    await expect(page.locator('.contact-email-card')).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);

    await page.goto('/ar/privacy/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page).toHaveTitle(ar['privacy.metaTitle']);
    await expect(page.locator('main h1')).toHaveText(ar['privacy.title']);
    await expectNoHorizontalOverflow(page);
  });

  test('shared breadcrumbs align the home icon and label on tools, directory and info pages', async ({
    page,
  }) => {
    const routes = [
      {
        path: '/tools/',
        homeHref: '/',
        navLabel: en['nav.breadcrumb'],
        homeLabel: en['nav.home'],
        dir: 'ltr',
      },
      {
        path: '/tools/compress-image/',
        homeHref: '/',
        navLabel: en['nav.breadcrumb'],
        homeLabel: en['nav.home'],
        dir: 'ltr',
      },
      {
        path: '/about/',
        homeHref: '/',
        navLabel: en['nav.breadcrumb'],
        homeLabel: en['nav.home'],
        dir: 'ltr',
      },
      {
        path: '/vi/privacy/',
        homeHref: '/vi/',
        navLabel: vi['nav.breadcrumb'],
        homeLabel: vi['nav.home'],
        dir: 'ltr',
      },
      {
        path: '/ar/tools/qr-code/',
        homeHref: '/ar/',
        navLabel: ar['nav.breadcrumb'],
        homeLabel: ar['nav.home'],
        dir: 'rtl',
      },
    ] as const;

    for (const route of routes) {
      await page.goto(route.path);
      const nav = page.locator('main').getByRole('navigation', { name: route.navLabel, exact: true });
      await expect(nav).toBeVisible();
      const home = nav.getByRole('link', { name: route.homeLabel, exact: true });
      await expect(home).toHaveAttribute('href', route.homeHref);
      await expect(nav.locator('.crumb-current')).toHaveAttribute('aria-current', 'page');
      await expect(nav.locator('.crumb-current')).not.toBeEmpty();
      await expect(nav.locator('.crumb-sep')).toHaveAttribute('aria-hidden', 'true');

      const geometry = await nav.evaluate((element) => {
        const link = element.querySelector<HTMLElement>('.crumb-home')!;
        const icon = link.querySelector('svg')!;
        const label = link.querySelector<HTMLElement>('.crumb-label')!;
        const rect = (node: Element) => {
          const box = node.getBoundingClientRect();
          return { left: box.left, right: box.right, top: box.top, bottom: box.bottom, width: box.width, height: box.height };
        };
        return {
          link: rect(link),
          icon: rect(icon),
          label: rect(label),
          display: getComputedStyle(link).display,
          alignItems: getComputedStyle(link).alignItems,
          direction: getComputedStyle(element).direction,
        };
      });
      const where = route.path;
      expect(geometry.direction, where).toBe(route.dir);
      expect(['flex', 'inline-flex'], where).toContain(geometry.display);
      expect(geometry.alignItems, where).toBe('center');
      expect(geometry.icon.width, where).toBeGreaterThan(0);
      expect(geometry.icon.height, where).toBeGreaterThan(0);
      expect(geometry.label.width, where).toBeGreaterThan(0);
      // The icon and label share one horizontal center line and never overlap.
      const iconCenter = (geometry.icon.top + geometry.icon.bottom) / 2;
      const labelCenter = (geometry.label.top + geometry.label.bottom) / 2;
      expect(Math.abs(iconCenter - labelCenter), `${where} vertical alignment`).toBeLessThanOrEqual(1);
      const gap =
        geometry.direction === 'rtl'
          ? geometry.icon.left - geometry.label.right
          : geometry.label.left - geometry.icon.right;
      expect(gap, `${where} icon-to-label gap`).toBeGreaterThan(0);
      expect(gap, `${where} icon-to-label gap`).toBeLessThan(16);
      for (const part of [geometry.icon, geometry.label]) {
        expect(part.left, where).toBeGreaterThanOrEqual(geometry.link.left - 0.5);
        expect(part.right, where).toBeLessThanOrEqual(geometry.link.right + 0.5);
        expect(part.top, where).toBeGreaterThanOrEqual(geometry.link.top - 0.5);
        expect(part.bottom, where).toBeLessThanOrEqual(geometry.link.bottom + 0.5);
      }
    }
  });

  test('every English page, link and structured data blob is free of GitHub or Pages mentions', async ({
    request,
  }) => {
    for (const path of ALL_ENGLISH_PATHS) {
      const response = await request.get(path);
      expect(response.status(), path).toBe(200);
      const html = await response.text();
      expect(html, path).not.toMatch(/github\.com|github\.io|GitHub Pages|github\//i);
      for (const match of html.matchAll(/href="([^"]+)"/g)) {
        expect(match[1], `${path} external href`).not.toMatch(/github/i);
      }
    }
  });
});
