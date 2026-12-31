import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const PAGES = [
  { name: 'English home', path: '/', theme: 'light' },
  { name: 'English home dark', path: '/', theme: 'dark' },
  { name: 'Tools directory', path: '/tools/', theme: 'light' },
  { name: 'Tools directory dark', path: '/tools/', theme: 'dark' },
  { name: 'About', path: '/about/', theme: 'light' },
  { name: 'Privacy Policy', path: '/privacy/', theme: 'light' },
  { name: 'Terms of Use', path: '/terms/', theme: 'light' },
  { name: 'Contact', path: '/contact/', theme: 'light' },
  { name: 'Vietnamese tools directory', path: '/vi/tools/', theme: 'light' },
  { name: 'Arabic About RTL', path: '/ar/about/', theme: 'light' },
  { name: 'Arabic tools directory RTL', path: '/ar/tools/', theme: 'dark' },
  { name: 'QR generator', path: '/tools/qr-code/', theme: 'light' },
  { name: 'Image compressor', path: '/tools/compress-image/', theme: 'light' },
  { name: 'YouTube thumbnails', path: '/tools/youtube-thumbnail/', theme: 'light' },
  { name: 'MD5 hash generator', path: '/tools/md5-hash/', theme: 'light' },
  { name: 'Image cropper', path: '/tools/crop-image/', theme: 'light' },
  { name: 'Image resizer', path: '/tools/resize-image/', theme: 'light' },
  { name: 'Screen DPI checker', path: '/tools/screen-dpi/', theme: 'light' },
  { name: 'Screen DPI checker dark', path: '/tools/screen-dpi/', theme: 'dark' },
  { name: 'QR code scanner', path: '/tools/qr-code-scanner/', theme: 'light' },
  { name: 'Favicon generator', path: '/tools/favicon-generator/', theme: 'light' },
  { name: 'Favicon generator dark', path: '/tools/favicon-generator/', theme: 'dark' },
  { name: 'Base64 encoder', path: '/tools/base64-encoder/', theme: 'light' },
  { name: 'Image converter', path: '/tools/image-converter/', theme: 'light' },
  { name: 'Image converter dark', path: '/tools/image-converter/', theme: 'dark' },
  { name: 'Password generator', path: '/tools/password-generator/', theme: 'light' },
  { name: 'Password generator dark', path: '/tools/password-generator/', theme: 'dark' },
  { name: 'JSON formatter', path: '/tools/json-formatter/', theme: 'light' },
  { name: 'EXIF viewer', path: '/tools/exif-viewer/', theme: 'light' },
  { name: 'Color converter', path: '/tools/color-converter/', theme: 'light' },
  { name: 'Arabic password generator RTL', path: '/ar/tools/password-generator/', theme: 'dark' },
  { name: 'Vietnamese EXIF viewer', path: '/vi/tools/exif-viewer/', theme: 'light' },
  { name: 'Color contrast checker', path: '/tools/color-contrast-checker/', theme: 'light' },
  { name: 'Color contrast checker dark', path: '/tools/color-contrast-checker/', theme: 'dark' },
  { name: 'UUID generator', path: '/tools/uuid-generator/', theme: 'light' },
  { name: 'Unix timestamp converter', path: '/tools/unix-timestamp-converter/', theme: 'light' },
  { name: 'Unix timestamp converter dark', path: '/tools/unix-timestamp-converter/', theme: 'dark' },
  { name: 'SHA hash generator', path: '/tools/sha-hash-generator/', theme: 'light' },
  { name: 'Text diff checker', path: '/tools/text-diff/', theme: 'light' },
  { name: 'URL encoder', path: '/tools/url-encoder/', theme: 'light' },
  { name: 'Text case converter', path: '/tools/text-case-converter/', theme: 'light' },
  { name: 'Word counter', path: '/tools/word-counter/', theme: 'light' },
  { name: 'Age calculator', path: '/tools/age-calculator/', theme: 'light' },
  { name: 'Age calculator dark', path: '/tools/age-calculator/', theme: 'dark' },
  { name: 'Unit converter', path: '/tools/unit-converter/', theme: 'light' },
  { name: 'JWT decoder', path: '/tools/jwt-decoder/', theme: 'light' },
  { name: 'JWT decoder dark', path: '/tools/jwt-decoder/', theme: 'dark' },
  { name: 'CSV JSON converter', path: '/tools/csv-json-converter/', theme: 'light' },
  { name: 'Rotate image', path: '/tools/rotate-image/', theme: 'light' },
  { name: 'Image palette extractor', path: '/tools/image-palette/', theme: 'light' },
  { name: 'CSS gradient generator', path: '/tools/css-gradient-generator/', theme: 'light' },
  { name: 'CSS gradient generator dark', path: '/tools/css-gradient-generator/', theme: 'dark' },
  { name: 'Arabic URL encoder RTL', path: '/ar/tools/url-encoder/', theme: 'dark' },
  { name: 'Vietnamese JWT decoder', path: '/vi/tools/jwt-decoder/', theme: 'light' },
  { name: 'Persian CSS gradient generator RTL', path: '/fa/tools/css-gradient-generator/', theme: 'light' },
  { name: 'Regex tester', path: '/tools/regex-tester/', theme: 'light' },
  { name: 'HMAC generator', path: '/tools/hmac-generator/', theme: 'light' },
  { name: 'CSS box shadow generator dark', path: '/tools/css-box-shadow-generator/', theme: 'dark' },
  { name: 'Color blindness simulator', path: '/tools/color-blindness-simulator/', theme: 'light' },
  { name: 'Image watermark', path: '/tools/image-watermark/', theme: 'light' },
  { name: 'Image to PDF', path: '/tools/image-to-pdf/', theme: 'light' },
  { name: 'Barcode generator', path: '/tools/barcode-generator/', theme: 'light' },
  { name: 'SVG to PNG converter', path: '/tools/svg-to-png/', theme: 'light' },
  { name: 'Date difference calculator', path: '/tools/date-difference-calculator/', theme: 'light' },
  { name: 'Loan calculator dark', path: '/tools/loan-calculator/', theme: 'dark' },
  { name: 'Arabic UUID generator RTL', path: '/ar/tools/uuid-generator/', theme: 'dark' },
  { name: 'Vietnamese contrast checker', path: '/vi/tools/color-contrast-checker/', theme: 'light' },
  { name: 'Arabic QR code scanner RTL', path: '/ar/tools/qr-code-scanner/', theme: 'light' },
  { name: 'Vietnamese image cropper', path: '/vi/tools/crop-image/', theme: 'light' },
  { name: 'Arabic home RTL', path: '/ar/', theme: 'light' },
  { name: 'Arabic home RTL dark', path: '/ar/', theme: 'dark' },
  { name: 'Vietnamese image compressor', path: '/vi/tools/compress-image/', theme: 'light' },
  { name: 'Swahili home', path: '/sw/', theme: 'light' },
  { name: 'Hausa home', path: '/ha/', theme: 'light' },
  { name: 'Western Punjabi home RTL', path: '/pnb/', theme: 'light' },
  { name: 'Tagalog home', path: '/tl/', theme: 'light' },
  { name: 'Cantonese home', path: '/yue/', theme: 'light' },
  { name: 'Wu Chinese home', path: '/wuu/', theme: 'light' },
  { name: 'Korean home', path: '/ko/', theme: 'light' },
  { name: 'Persian home RTL', path: '/fa/', theme: 'light' },
  { name: 'Italian home', path: '/it/', theme: 'light' },
  { name: 'Javanese home', path: '/jv/', theme: 'light' },
] as const;

test.describe('Accessibility (axe-core WCAG 2 A/AA)', () => {
  for (const target of PAGES) {
    test(`${target.name} has no automated violations`, async ({ page }) => {
      // Reduced motion removes entry animations, so axe measures final contrast without a fixed sleep.
      await page.emulateMedia({
        colorScheme: target.theme === 'dark' ? 'dark' : 'light',
        reducedMotion: 'reduce',
      });
      await page.goto(target.path);
      await expect(page.locator('main')).toBeVisible();
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      expect(
        results.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({ target: node.target, summary: node.failureSummary })),
        })),
      ).toEqual([]);
    });
  }
});
