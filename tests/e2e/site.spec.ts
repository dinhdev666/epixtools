import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import { LOCALE_CODES, getLocale } from '../../src/i18n/config';
import { catalogs } from '../../src/i18n/index';

const TOOLS = [
  { slug: 'qr-code', key: 'qr' },
  { slug: 'compress-image', key: 'compress' },
  { slug: 'youtube-thumbnail', key: 'youtube' },
  { slug: 'md5-hash', key: 'md5' },
  { slug: 'crop-image', key: 'crop' },
  { slug: 'resize-image', key: 'resize' },
  { slug: 'screen-dpi', key: 'dpi' },
  { slug: 'qr-code-scanner', key: 'qrscan' },
  { slug: 'favicon-generator', key: 'favicon' },
  { slug: 'base64-encoder', key: 'base64' },
  { slug: 'image-converter', key: 'convert' },
  { slug: 'password-generator', key: 'password' },
  { slug: 'json-formatter', key: 'json' },
  { slug: 'exif-viewer', key: 'exif' },
  { slug: 'color-converter', key: 'color' },
  { slug: 'color-contrast-checker', key: 'contrast' },
  { slug: 'uuid-generator', key: 'uuid' },
  { slug: 'unix-timestamp-converter', key: 'timestamp' },
  { slug: 'sha-hash-generator', key: 'sha' },
  { slug: 'text-diff', key: 'diff' },
  { slug: 'url-encoder', key: 'url' },
  { slug: 'text-case-converter', key: 'case' },
  { slug: 'word-counter', key: 'counter' },
  { slug: 'age-calculator', key: 'age' },
  { slug: 'unit-converter', key: 'unit' },
  { slug: 'jwt-decoder', key: 'jwt' },
  { slug: 'csv-json-converter', key: 'csv' },
  { slug: 'rotate-image', key: 'rotate' },
  { slug: 'image-palette', key: 'palette' },
  { slug: 'css-gradient-generator', key: 'gradient' },
  { slug: 'regex-tester', key: 'regex' },
  { slug: 'url-parser', key: 'urlparse' },
  { slug: 'slug-generator', key: 'slug' },
  { slug: 'line-tools', key: 'lines' },
  { slug: 'html-entity-encoder', key: 'entity' },
  { slug: 'number-base-converter', key: 'base' },
  { slug: 'cron-expression-explainer', key: 'cron' },
  { slug: 'hmac-generator', key: 'hmac' },
  { slug: 'css-box-shadow-generator', key: 'shadow' },
  { slug: 'css-border-radius-generator', key: 'radius' },
  { slug: 'color-scheme-generator', key: 'scheme' },
  { slug: 'color-blindness-simulator', key: 'colorblind' },
  { slug: 'image-watermark', key: 'watermark' },
  { slug: 'blur-pixelate-image', key: 'blur' },
  { slug: 'image-collage', key: 'collage' },
  { slug: 'image-to-pdf', key: 'imgpdf' },
  { slug: 'barcode-generator', key: 'barcode' },
  { slug: 'svg-to-png', key: 'svgpng' },
  { slug: 'date-difference-calculator', key: 'datediff' },
  { slug: 'loan-calculator', key: 'loan' },
] as const;

const ROUTES = [
  { suffix: '', titleKey: 'home.metaTitle', descriptionKey: 'home.metaDescription' },
  { suffix: 'tools/', titleKey: 'tools.metaTitle', descriptionKey: 'tools.metaDescription' },
  ...TOOLS.map((tool) => ({
    suffix: `tools/${tool.slug}/`,
    titleKey: `${tool.key}.metaTitle` as const,
    descriptionKey: `${tool.key}.metaDescription` as const,
  })),
  { suffix: 'about/', titleKey: 'about.metaTitle', descriptionKey: 'about.metaDescription' },
  { suffix: 'privacy/', titleKey: 'privacy.metaTitle', descriptionKey: 'privacy.metaDescription' },
  { suffix: 'terms/', titleKey: 'terms.metaTitle', descriptionKey: 'terms.metaDescription' },
  { suffix: 'contact/', titleKey: 'contact.metaTitle', descriptionKey: 'contact.metaDescription' },
] as const;

function pathFor(locale: string, suffix: string): string {
  return locale === 'en' ? `/${suffix}` : `/${locale}/${suffix}`;
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: '\u00a0',
  };
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity: string) => {
    if (entity.startsWith('#x') || entity.startsWith('#X')) {
      return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    }
    if (entity.startsWith('#')) return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
    return named[entity.toLowerCase()] ?? match;
  });
}

test.describe('Static delivery', () => {
  test('all 1680 localized pages return correct language, direction, metadata and alternates', async ({
    request,
  }) => {
    test.setTimeout(480_000);
    let checked = 0;
    for (const locale of LOCALE_CODES) {
      const messages = catalogs[locale];
      const definition = getLocale(locale);
      for (const route of ROUTES) {
        const routePath = pathFor(locale, route.suffix);
        const response = await request.get(routePath);
        expect(response.status(), routePath).toBe(200);
        expect(response.headers()['content-type'], routePath).toContain('text/html');
        const body = await response.text();
        expect(body, routePath).toContain('<html lang="' + locale + '" dir="' + definition.dir + '"');
        expect(body, routePath).toContain(`<meta name="color-scheme" content="light dark">`);
        expect(body, routePath).toContain('<link rel="icon" type="image/svg+xml" href="/favicon.svg">');
        const title = decodeEntities(/<title>([\s\S]*?)<\/title>/.exec(body)?.[1] ?? '');
        expect(title, routePath).toBe(messages[route.titleKey]);
        const description = decodeEntities(
          /<meta name="description" content="([^"]*)"/.exec(body)?.[1] ?? '',
        );
        expect(description, routePath).toBe(messages[route.descriptionKey]);
        expect(body, routePath).toContain(
          `<link rel="canonical" href="https://epixtools.com${routePath}">`,
        );
        expect(body, routePath).toContain(
          `<meta property="og:locale" content="${definition.ogLocale}">`,
        );
        expect(body, routePath).toContain(
          `<meta property="og:image" content="https://epixtools.com/og-image.png">`,
        );
        const alternates = body.match(/<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g) ?? [];
        expect(alternates, routePath).toHaveLength(LOCALE_CODES.length + 1);
        expect(alternates).toContain(
          `<link rel="alternate" hreflang="x-default" href="https://epixtools.com/${route.suffix}">`,
        );
        expect(body, routePath).toContain(
          `<link rel="alternate" hreflang="${locale}" href="https://epixtools.com${routePath}">`,
        );
        expect(body, `${routePath} inline theme boot`).toContain("localStorage.getItem('epixtools-theme')");
        checked += 1;
      }
    }
    expect(LOCALE_CODES).toHaveLength(30);
    expect(ROUTES).toHaveLength(56);
    expect(checked).toBe(1680);
  });

  test('sitemap lists every canonical URL and robots points at it', async ({ request }) => {
    const index = await request.get('/sitemap-index.xml');
    expect(index.status()).toBe(200);
    const indexBody = await index.text();
    expect(indexBody).toContain('<loc>https://epixtools.com/sitemap-0.xml</loc>');

    const sitemap = await request.get('/sitemap-0.xml');
    expect(sitemap.status()).toBe(200);
    const urls = [...(await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
    expect(urls).toHaveLength(1680);
    expect(new Set(urls).size).toBe(1680);
    expect(urls.some((url) => url?.includes('/tool-index/') ?? false)).toBe(false);
    for (const locale of LOCALE_CODES) {
      for (const route of ROUTES) {
        expect(urls).toContain(`https://epixtools.com${pathFor(locale, route.suffix)}`);
      }
    }

    const robots = await request.get('/robots.txt');
    expect(robots.status()).toBe(200);
    const robotsBody = await robots.text();
    expect(robotsBody).toContain('User-agent: *');
    expect(robotsBody).toContain('Allow: /');
    expect(robotsBody).toContain('Sitemap: https://epixtools.com/sitemap-index.xml');
  });

  test('favicon, app icons, Open Graph image, manifest and domain file ship correctly', async ({
    request,
  }) => {
    const assets: Array<[string, string]> = [
      ['/favicon.svg', 'image/svg+xml'],
      ['/apple-touch-icon.png', 'image/png'],
      ['/icon-192.png', 'image/png'],
      ['/icon-512.png', 'image/png'],
      ['/og-image.png', 'image/png'],
    ];
    for (const [asset, type] of assets) {
      const response = await request.get(asset);
      expect(response.status(), asset).toBe(200);
      expect(response.headers()['content-type'], asset).toContain(type);
      expect((await response.body()).byteLength, asset).toBeGreaterThan(300);
    }
    const favicon = await (await request.get('/favicon.svg')).text();
    expect(favicon).toContain('<svg xmlns="http://www.w3.org/2000/svg"');
    expect(favicon).toContain('#ff936a');

    const manifestResponse = await request.get('/site.webmanifest');
    expect(manifestResponse.status()).toBe(200);
    interface ManifestShape {
      name: string;
      start_url: string;
      display: string;
      icons: Array<{ src: string; sizes: string; purpose: string }>;
      shortcuts: Array<{ url: string }>;
    }
    const manifest = JSON.parse(await manifestResponse.text()) as ManifestShape;
    expect(manifest.name).toContain('EpixTools');
    expect(manifest.start_url).toBe('/');
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(['192x192', '512x512', '512x512']);
    for (const icon of manifest.icons) {
      expect((await request.get(icon.src)).status(), icon.src).toBe(200);
    }
    expect(manifest.shortcuts.map((shortcut) => shortcut.url)).toEqual([
      '/tools/',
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
      '/tools/regex-tester/',
      '/tools/url-parser/',
      '/tools/slug-generator/',
      '/tools/line-tools/',
      '/tools/html-entity-encoder/',
      '/tools/number-base-converter/',
      '/tools/cron-expression-explainer/',
      '/tools/hmac-generator/',
      '/tools/css-box-shadow-generator/',
      '/tools/css-border-radius-generator/',
      '/tools/color-scheme-generator/',
      '/tools/color-blindness-simulator/',
      '/tools/image-watermark/',
      '/tools/blur-pixelate-image/',
      '/tools/image-collage/',
      '/tools/image-to-pdf/',
      '/tools/barcode-generator/',
      '/tools/svg-to-png/',
      '/tools/date-difference-calculator/',
      '/tools/loan-calculator/',
    ]);
    for (const shortcut of manifest.shortcuts) {
      expect((await request.get(shortcut.url)).status(), shortcut.url).toBe(200);
    }

    // GitHub Pages reads CNAME from the deployed artifact root and does not need it to be fetchable.
    expect(readFileSync('dist/CNAME', 'utf8').trim()).toBe('epixtools.com');
  });

  test('every emitted script, stylesheet, and font referenced by the English pages resolves', async ({
    request,
  }) => {
    const seen = new Set<string>();
    for (const route of ROUTES) {
      const routePath = pathFor('en', route.suffix);
      const body = await (await request.get(routePath)).text();
      for (const match of body.matchAll(/\/_astro\/[A-Za-z0-9._-]+\.(?:js|css|woff2|png|svg|jpg|webp)/g)) {
        seen.add(match[0]);
      }
    }
    expect(seen.size).toBeGreaterThan(5);
    const cssAssets = [...seen].filter((asset) => asset.endsWith('.css'));
    expect(cssAssets.length).toBeGreaterThan(0);
    for (const stylesheet of cssAssets) {
      const cssResponse = await request.get(stylesheet);
      expect(cssResponse.status(), stylesheet).toBe(200);
      for (const match of (await cssResponse.text()).matchAll(/url\((\/_astro\/[^)]+)\)/g)) {
        seen.add(match[1]!);
      }
    }
    expect([...seen].some((asset) => asset.endsWith('.woff2'))).toBe(true);
    for (const asset of seen) {
      const response = await request.get(asset);
      expect(response.status(), asset).toBe(200);
    }
  });
});
