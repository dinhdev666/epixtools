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
    await expect(page.locator('.info-document')).toContainText('Why EpixTools exists');
    await expect(page.locator('.info-document')).toContainText('Local processing first');
    await expect(page.locator('.info-document')).toContainText('Clear about limits');
    await expect(page.locator('.info-document')).toContainText('Useful in your language');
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

  test('Privacy Policy covers local processing, storage keys, optional analytics, YouTube requests, donations and contact', async ({
    page,
  }) => {
    await page.goto('/privacy/');
    const document = page.locator('.info-legal');
    await expect(document.locator('.info-date')).toHaveText('Last updated: December 23, 2026');
    await expect(document.locator('.info-section')).toHaveCount(9);
    for (const heading of [
      'What stays on your device',
      'What is stored in your browser',
      'When the network is used',
      'Optional analytics',
      'Donations and external links',
      'What we do not do',
      'Children’s privacy',
      'Changes to this policy',
      'Privacy questions',
    ]) {
      await expect(document.locator('h2')).toContainText([heading]);
    }
    await expect(document).toContainText('epixtools-theme');
    await expect(document).toContainText('epixtools-analytics-consent');
    await expect(document).toContainText('Google Tag Manager');
    await expect(document).toContainText('Google Analytics');
    await expect(document).toContainText('Essential only');
    await expect(document).toContainText('Privacy settings');
    await expect(document).toContainText('_ga and _ga_*');
    await expect(document).toContainText('granted or denied');
    await expect(document).toContainText('outside Vietnam');
    await expect(document).not.toContainText('no analytics or tracking scripts');
    await expect(document).toContainText('i.ytimg.com');
    await expect(document).toContainText('Buy Me a Coffee or Patreon');
    await expect(document).toContainText(CONTACT_EMAIL);
    await expect(document.locator(`a[href="mailto:${CONTACT_EMAIL}"]`)).toBeVisible();
    await expect(document.locator('a[href="/contact/"]')).toBeVisible();
  });

  test('Terms of Use covers acceptable use, rights, third parties, warranty, liability, donations and Vietnam law', async ({
    page,
  }) => {
    await page.goto('/terms/');
    const document = page.locator('.info-legal');
    await expect(document.locator('.info-date')).toHaveText('Last updated: December 23, 2026');
    await expect(document.locator('.info-section')).toHaveCount(10);
    await expect(document).toContainText('Acceptable use');
    await expect(document).toContainText('Your content and our site');
    await expect(document).toContainText('MIT License');
    await expect(document).toContainText('No warranty');
    await expect(document).toContainText('Limitation of liability');
    await expect(document).toContainText('voluntary');
    await expect(document).toContainText('laws of Vietnam');
    await expect(document).toContainText(CONTACT_EMAIL);
    await expect(document.locator(`a[href="mailto:${CONTACT_EMAIL}"]`)).toBeVisible();
  });

  test('Contact provides a working mailto card and privacy guidance', async ({ page }) => {
    await page.goto('/contact/');
    const document = page.locator('.info-document');
    await expect(document).toContainText('Email');
    await expect(document).toContainText('What to expect');
    const card = page.locator('.contact-email-card');
    await expect(card).toHaveAttribute('href', `mailto:${CONTACT_EMAIL}`);
    await expect(card).toHaveAccessibleName(`Send email to ${CONTACT_EMAIL}`);
    await expect(page.locator('.info-side-card')).toContainText('Do not include passwords or private keys.');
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
