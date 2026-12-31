import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import en from '../../src/i18n/en';
import { waitForIslandHydration } from './support';

const MESSAGES = en as Record<string, string>;

const NEW_TOOLS = [
  ['regex', 'regex-tester'],
  ['urlparse', 'url-parser'],
  ['slug', 'slug-generator'],
  ['lines', 'line-tools'],
  ['entity', 'html-entity-encoder'],
  ['base', 'number-base-converter'],
  ['cron', 'cron-expression-explainer'],
  ['hmac', 'hmac-generator'],
  ['shadow', 'css-box-shadow-generator'],
  ['radius', 'css-border-radius-generator'],
  ['scheme', 'color-scheme-generator'],
  ['colorblind', 'color-blindness-simulator'],
  ['watermark', 'image-watermark'],
  ['blur', 'blur-pixelate-image'],
  ['collage', 'image-collage'],
  ['imgpdf', 'image-to-pdf'],
  ['barcode', 'barcode-generator'],
  ['svgpng', 'svg-to-png'],
  ['datediff', 'date-difference-calculator'],
  ['loan', 'loan-calculator'],
] as const;

async function openStudio(page: Page, slug: string): Promise<void> {
  await page.goto('/tools/' + slug + '/');
  await expect(page.locator('.studio')).toBeVisible();
  await waitForIslandHydration(page, '.studio');
}

function pngBytes(path: string | null): Buffer {
  expect(path).toBeTruthy();
  return readFileSync(path!);
}

test.describe('New tool set', () => {
  test('all twenty new tool pages render their studio and metadata', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    for (const [route, slug] of NEW_TOOLS) {
      await page.goto('/tools/' + slug + '/');
      await expect(page.getByRole('heading', { level: 1, name: MESSAGES['tool.' + route + '.name'] })).toBeVisible();
      await expect(page.locator('.studio')).toHaveCount(1);
      await expect(page.locator('.tool-info')).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('regex tester finds matches and capture groups locally', async ({ page }) => {
    await openStudio(page, 'regex-tester');
    await page.locator('#regex-pattern').fill('(\\w+)');
    await page.locator('#regex-text').fill('hello world');
    await expect(page.locator('.regex-match')).toHaveCount(2);
    await expect(page.locator('.regex-highlight mark')).toHaveCount(2);
    await expect(page.locator('.regex-highlight')).toContainText('hello world');
    await expect(page.locator('.regex-groups')).toHaveCount(2);

    await page.locator('#regex-pattern').fill('([');
    await expect(page.locator('.kit-error-box')).toBeVisible();
  });

  test('regex tester replaces matches, counts them and copies/downloads real output', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await openStudio(page, 'regex-tester');
    await page.locator('#regex-pattern').fill('(\\w+)');
    await page.locator('#regex-text').fill('hello world');
    await page.locator('#regex-replace').fill('[$1]');
    await expect(page.locator('#regex-output')).toHaveText('[hello] [world]');
    await expect(page.locator('.regex-replace-count')).toHaveAttribute('data-count', '2');

    await page.locator('#regex-copy-output').click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('[hello] [world]');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#regex-download-output').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/\.txt$/);
    expect(readFileSync((await download.path())!).toString('utf8')).toBe('[hello] [world]');
  });

  test('regex tester terminates catastrophic patterns and recovers', async ({ page }) => {
    await openStudio(page, 'regex-tester');
    await page.locator('#regex-pattern').fill('(a+)+$');
    await page.locator('#regex-text').fill('a'.repeat(49_999) + '!');
    await expect(page.locator('.kit-error-box')).toBeVisible({ timeout: 10_000 });

    await page.locator('#regex-pattern').fill('(\\w+)');
    await page.locator('#regex-text').fill('hi');
    await expect(page.locator('.regex-match')).toHaveCount(1);
  });

  test('regex tester bounds replacement and output size', async ({ page }) => {
    await openStudio(page, 'regex-tester');
    await page.locator('#regex-pattern').fill('a');
    await page.locator('#regex-text').fill('abc');
    await page.locator('#regex-replace').fill('x'.repeat(10_001));
    await expect(page.locator('.kit-error-box')).toBeVisible();
    await expect(page.locator('#regex-output')).toHaveCount(0);

    await page.locator('#regex-replace').fill('x'.repeat(100));
    await page.locator('#regex-text').fill('a'.repeat(3_000));
    await expect(page.locator('.kit-error-box')).toBeVisible();
    await expect(page.locator('#regex-output')).toHaveCount(0);
  });

  test('slug, entity, base and line tools compute deterministic results', async ({ page }) => {
    await openStudio(page, 'slug-generator');
    await page.locator('#slug-input').fill('Xin chào Việt Nam!');
    await expect(page.locator('#slug-output')).toHaveValue('xin-chao-viet-nam');

    await openStudio(page, 'html-entity-encoder');
    await page.locator('#entity-input').fill('<a & "b">');
    await expect(page.locator('#entity-output')).toHaveValue('&lt;a &amp; &quot;b&quot;&gt;');

    await openStudio(page, 'number-base-converter');
    await page.locator('#base-input').fill('255');
    await expect(page.locator('.base-output-value').nth(0)).toHaveText('11111111');
    await expect(page.locator('.base-output-value').nth(2)).toHaveText('255');
    await expect(page.locator('.base-output-value').nth(3)).toHaveText('ff');

    await openStudio(page, 'line-tools');
    await page.locator('#lines-input').fill('b\na\nb\n');
    await expect(page.locator('#lines-output')).toHaveValue('b\na\nb');
  });

  test('HMAC, cron, date difference and loan calculators compute locally', async ({ page }) => {
    await openStudio(page, 'hmac-generator');
    await page.locator('#hmac-secret').fill('key');
    await page.locator('#hmac-message').fill('The quick brown fox jumps over the lazy dog');
    await page.getByRole('button', { name: MESSAGES['hmac.action'], exact: true }).click();
    await expect(page.locator('.hmac-output').first()).toHaveValue(
      'f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8',
    );

    await openStudio(page, 'cron-expression-explainer');
    await page.locator('#cron-input').fill('*/15 9-17 * * 1-5');
    await expect(page.locator('#cron-normalized-heading')).toBeVisible();
    await expect(page.locator('.cron-runs li')).toHaveCount(5);

    await openStudio(page, 'date-difference-calculator');
    await page.locator('#datediff-start').fill('2024-01-01');
    await page.locator('#datediff-end').fill('2024-01-11');
    await page.getByRole('button', { name: MESSAGES['datediff.calculate'], exact: true }).click();
    await expect(page.locator('.datediff-result-value')).toContainText('10');

    await openStudio(page, 'loan-calculator');
    await page.locator('#loan-principal').fill('10000');
    await page.locator('#loan-rate').fill('6');
    await page.locator('#loan-term-years').fill('1');
    await page.locator('#loan-term-months').fill('0');
    await page.getByRole('button', { name: MESSAGES['loan.calculate'], exact: true }).click();
    await expect(page.locator('.loan-result-value')).toContainText('$860.66');
  });

  test('barcode generator produces real SVG and PNG downloads', async ({ page }) => {
    await openStudio(page, 'barcode-generator');
    await page.locator('#barcode-data').fill('HELLO-128');
    await expect(page.locator('.barcode-output svg')).toBeVisible();
    const svgDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: MESSAGES['barcode.downloadSvg'], exact: true }).click();
    const svg = await svgDownload;
    expect(svg.suggestedFilename()).toMatch(/\.svg$/);
    expect(readFileSync((await svg.path())!).toString('utf8')).toContain('<svg');

    const pngDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: MESSAGES['barcode.downloadPng'], exact: true }).click();
    const png = await pngDownload;
    const bytes = pngBytes(await png.path());
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  test('SVG to PNG sanitizes, rasterizes and downloads a real PNG', async ({ page }) => {
    await openStudio(page, 'svg-to-png');
    await page.locator('#svgpng-source').fill(
      '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="12"><script>alert(1)</script><rect width="24" height="12" fill="#ff5500"/></svg>',
    );
    await page.getByRole('button', { name: MESSAGES['svgpng.convert'], exact: true }).click();
    await expect(page.locator('.svgpng-result-panel img')).toBeVisible();
    await expect(page.locator('.svgpng-preview').first()).not.toContainText('alert');
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: MESSAGES['svgpng.download'], exact: true }).click();
    const download = await downloadPromise;
    const bytes = pngBytes(await download.path());
    expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  });

  test('image watermark and image-to-PDF produce real downloadable files', async ({ page }) => {
    await openStudio(page, 'image-watermark');
    await page.locator('input[type="file"]').first().setInputFiles('tests/fixtures/photo.jpg');
    await page.locator('#watermark-text').fill('LOCAL');
    await page.getByRole('button', { name: MESSAGES['watermark.action'], exact: true }).click();
    const wmDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: MESSAGES['watermark.download'], exact: true }).click();
    const wm = await wmDownload;
    expect(pngBytes(await wm.path()).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');

    await openStudio(page, 'image-to-pdf');
    await page.locator('input[type="file"]').first().setInputFiles([
      'tests/fixtures/photo.jpg',
      'tests/fixtures/landscape.png',
    ]);
    await page.getByRole('button', { name: MESSAGES['imgpdf.action'], exact: true }).click();
    const pdfDownload = page.waitForEvent('download');
    await page.getByRole('button', { name: MESSAGES['imgpdf.download'], exact: true }).click();
    const pdf = await pdfDownload;
    expect(pdf.suggestedFilename()).toMatch(/\.pdf$/);
    const pdfBytes = readFileSync((await pdf.path())!);
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');
    expect(pdfBytes.toString('latin1')).toContain('/Count 2');
  });
});
