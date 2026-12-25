import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { strFromU8, unzipSync } from 'fflate';
import { PNG } from 'pngjs';
import { clickAndDownload, expectLayoutFits, fixture, inspectImage } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Favicon Generator' });

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

const PNG_NAMES = [
  'favicon-16x16.png',
  'favicon-32x32.png',
  'favicon-48x48.png',
  'apple-touch-icon.png',
  'icon-192.png',
  'icon-512.png',
] as const;
const PNG_SIZES = [16, 32, 48, 180, 192, 512] as const;
const ALL_NAMES = [...PNG_NAMES, 'favicon.ico', 'snippet.txt'].sort();
const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

const COPY_ERROR = 'Couldn’t copy automatically. Select the code and copy it manually.';
const DECODE_ERROR = 'Couldn’t read that image. Try another JPG, PNG, or WebP file.';

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/favicon-generator/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  // Wait for the client:load island to hydrate so file input events are not lost.
  await page.waitForFunction(() => {
    const island = Array.from(document.querySelectorAll('astro-island')).find((node) =>
      node.querySelector('.favicon-studio'),
    );
    return Boolean(island) && !island?.hasAttribute('ssr');
  });
  return studio;
}

async function selectFile(
  studio: Locator,
  file: Parameters<Locator['setInputFiles']>[0],
): Promise<void> {
  await studio.locator('#favicon-file').setInputFiles(file);
}

async function generate(studio: Locator): Promise<void> {
  const action = studio.locator('.favicon-generate');
  await expect(action).toBeEnabled();
  await action.click();
  await expect(studio.locator('.favicon-result')).toBeVisible({ timeout: 20_000 });
  await expect(action).toHaveText('Generate favicon pack', { timeout: 20_000 });
  await expect(action).toBeEnabled();
}

interface IcoEntry {
  width: number;
  height: number;
  colorCount: number;
  reserved: number;
  planes: number;
  bitCount: number;
  bytesInRes: number;
  imageOffset: number;
}

interface ParsedIco {
  reserved: number;
  type: number;
  count: number;
  entries: IcoEntry[];
}

function parseIco(bytes: Buffer): ParsedIco {
  const reserved = bytes.readUInt16LE(0);
  const type = bytes.readUInt16LE(2);
  const count = bytes.readUInt16LE(4);
  const entries: IcoEntry[] = [];
  for (let index = 0; index < count; index += 1) {
    const at = 6 + index * 16;
    entries.push({
      width: bytes[at]!,
      height: bytes[at + 1]!,
      colorCount: bytes[at + 2]!,
      reserved: bytes[at + 3]!,
      planes: bytes.readUInt16LE(at + 4),
      bitCount: bytes.readUInt16LE(at + 6),
      bytesInRes: bytes.readUInt32LE(at + 8),
      imageOffset: bytes.readUInt32LE(at + 12),
    });
  }
  return { reserved, type, count, entries };
}

function alphaAt(bytes: Buffer, x: number, y: number): number {
  const png = PNG.sync.read(bytes);
  return png.data[(png.width * y + x) * 4 + 3] ?? -1;
}

async function downloadZip(page: Page, studio: Locator) {
  const download = await clickAndDownload(page, () => studio.locator('.favicon-download').click());
  expect(download.filename).toBe('epixtools-favicons.zip');
  expect(download.bytes.subarray(0, 4).toString('latin1')).toBe('PK\x03\x04');
  return { ...download, entries: unzipSync(new Uint8Array(download.bytes)) };
}

test.describe('Favicon Generator', () => {
  test('starts empty with fit choices, a disabled generate button, and the notice', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await expect(studio).toHaveClass(/\bglass-strong\b/);
    await expect(studio).toHaveClass(/\bfavicon-studio\b/);

    const input = studio.locator('#favicon-file');
    await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(input).toHaveAttribute('type', 'file');

    await expect(studio.getByRole('button', { name: /Drop an image to build icons/ })).toBeVisible();
    await expect(studio.getByText('Drop an image to build icons', { exact: true })).toBeVisible();
    await expect(studio.getByText('Choose an image', { exact: true })).toBeVisible();
    await expect(
      studio.getByText('JPG, PNG, or WebP · up to 25 MB · processed on your device', {
        exact: true,
      }),
    ).toBeVisible();

    const fitGroup = studio.getByRole('group', {
      name: 'How should a non-square image fit?',
    });
    await expect(fitGroup).toBeVisible();
    const contain = fitGroup.getByRole('button', { name: 'Fit entire image' });
    const cover = fitGroup.getByRole('button', { name: 'Fill square (crop edges)' });
    await expect(contain).toHaveAttribute('aria-pressed', 'true');
    await expect(cover).toHaveAttribute('aria-pressed', 'false');
    await expect(studio.locator('.favicon-fit-hint')).toHaveText(
      'Keeps the whole image and pads the shorter side with transparency.',
    );

    await cover.click();
    await expect(contain).toHaveAttribute('aria-pressed', 'false');
    await expect(cover).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.favicon-fit-hint')).toHaveText(
      'Fills the square and crops overflowing edges from the center.',
    );
    await contain.click();
    await expect(contain).toHaveAttribute('aria-pressed', 'true');

    const action = studio.locator('.favicon-generate');
    await expect(action).toBeVisible();
    await expect(action).toBeDisabled();
    await expect(action).toHaveText('Generate favicon pack');

    await expect(studio.locator('.favicon-empty-title')).toHaveText(
      'Your icon previews will appear here',
    );
    await expect(studio.locator('.favicon-empty-body')).toHaveText(
      'Choose an image, then generate PNG icons, favicon.ico, and a copyable HTML snippet.',
    );
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
    await expect(studio.locator('.favicon-download')).toHaveCount(0);
    await expect(studio.locator('.favicon-source')).toHaveCount(0);

    const notice = studio.locator('.favicon-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText(
      'Review generated icons on both light and dark browser tabs. Very small details may disappear at 16 px.',
    );
  });

  test('builds a contain pack with six PNGs, a real ICO, snippet, and transparent padding', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('photo.jpg'));

    await expect(studio.locator('.favicon-source')).toBeVisible();
    await expect(studio.locator('.favicon-source-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.favicon-source-thumb img')).toHaveAttribute('src', /^blob:/);
    await expect(studio.getByRole('button', { name: /Drop an image to build icons/ })).toHaveCount(0);
    const action = studio.locator('.favicon-generate');
    await expect(action).toBeEnabled();
    await expect(studio.locator('.favicon-result')).toHaveCount(0);

    await action.click();
    await expect(studio.locator('.favicon-result')).toBeVisible({ timeout: 20_000 });
    await expect(action).toHaveText('Generate favicon pack', { timeout: 20_000 });
    await expect(action).toBeEnabled();

    const result = studio.locator('.favicon-result');
    await expect(result.locator('.favicon-result-title')).toHaveText(
      'Your favicon pack is ready',
    );
    await expect(result.locator('.favicon-result-summary')).toHaveText(
      /^8 files · [\d.,]+ (KB|MB) ZIP$/,
    );
    await expect(result.locator('.favicon-result-summary')).toHaveAttribute('role', 'status');

    const previewItems = result.locator('.favicon-preview-item');
    await expect(previewItems).toHaveCount(6);
    await expect(result.locator('.favicon-preview-item figcaption')).toHaveText(
      PNG_SIZES.map((size) => `${size} × ${size} px`),
    );
    for (let index = 0; index < PNG_NAMES.length; index += 1) {
      await expect(previewItems.nth(index).locator('img')).toHaveAttribute('src', /^blob:/);
      await expect(previewItems.nth(index).locator('img')).toHaveAttribute('alt', PNG_NAMES[index]!);
    }

    const names = result.locator('.favicon-files .favicon-file-name');
    await expect(names).toHaveText(['favicon.ico', ...PNG_NAMES]);
    const details = result.locator('.favicon-files .favicon-file-detail');
    await expect(details).toHaveText([
      'Multi-size icon for browsers and Windows shortcuts',
      ...PNG_SIZES.map((size) => `PNG icon · ${size} × ${size} px`),
    ]);
    await expect(result.locator('.favicon-files li')).toHaveCount(7);

    const code = result.locator('.favicon-snippet code');
    await expect(code).toHaveAttribute('dir', 'ltr');
    const snippet = (await code.textContent()) ?? '';
    expect(snippet).toContain('<link rel="icon" href="/favicon.ico" sizes="any" />');
    expect(snippet).toContain(
      '<link rel="icon" type="image/png" sizes="16x16" href="/favicon-16x16.png" />',
    );
    expect(snippet).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
    expect(snippet).toContain('href="/icon-512.png"');
    expect(snippet).not.toContain('<script');

    const zip = await downloadZip(page, studio);
    expect(Object.keys(zip.entries).sort()).toEqual(ALL_NAMES);
    for (const name of ALL_NAMES) expect(zip.entries[name], name).toBeDefined();
    expect(strFromU8(zip.entries['snippet.txt']!)).toBe(snippet);

    for (let index = 0; index < PNG_SIZES.length; index += 1) {
      const size = PNG_SIZES[index]!;
      const bytes = Buffer.from(zip.entries[PNG_NAMES[index]!]!);
      expect(bytes.subarray(0, 8), `${size} PNG signature`).toEqual(PNG_SIGNATURE);
      const image = await inspectImage(page, bytes, 'image/png');
      expect(image.width, `${size} width`).toBe(size);
      expect(image.height, `${size} height`).toBe(size);
      // contain pads the top and bottom of the landscape photo with transparency.
      expect(image.alpha, `${size} top-left alpha`).toBe(0);
    }
    const contain512 = Buffer.from(zip.entries['icon-512.png']!);
    expect(alphaAt(contain512, 0, 0)).toBe(0);
    expect(alphaAt(contain512, 511, 0)).toBe(0);
    expect(alphaAt(contain512, 256, 0)).toBe(0);
    expect(alphaAt(contain512, 256, 256)).toBe(255);
    expect(alphaAt(contain512, 256, 511)).toBe(0);

    const icoBytes = Buffer.from(zip.entries['favicon.ico']!);
    const ico = parseIco(icoBytes);
    expect(ico.reserved).toBe(0);
    expect(ico.type).toBe(1);
    expect(ico.count).toBe(3);
    const expectedIcoSizes = [16, 32, 48] as const;
    let expectedOffset = 6 + 3 * 16;
    for (let index = 0; index < 3; index += 1) {
      const entry = ico.entries[index]!;
      const size = expectedIcoSizes[index]!;
      const pngName = PNG_NAMES[index]!;
      const pngBytes = Buffer.from(zip.entries[pngName]!);
      expect(entry.width).toBe(size);
      expect(entry.height).toBe(size);
      expect(entry.colorCount).toBe(0);
      expect(entry.reserved).toBe(0);
      expect(entry.planes).toBe(1);
      expect(entry.bitCount).toBe(32);
      expect(entry.bytesInRes).toBe(pngBytes.length);
      expect(entry.imageOffset).toBe(expectedOffset);
      const payload = icoBytes.subarray(entry.imageOffset, entry.imageOffset + entry.bytesInRes);
      expect(payload.subarray(0, 8)).toEqual(PNG_SIGNATURE);
      expect(payload.equals(pngBytes)).toBe(true);
      expectedOffset += pngBytes.length;
    }
    expect(icoBytes.length).toBe(expectedOffset);
  });

  test('fills the square for cover, clears stale results on fit/source changes, and handles WebP', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('photo.jpg'));
    const cover = studio.locator('.favicon-fit-cover');
    await cover.click();
    await expect(cover).toHaveAttribute('aria-pressed', 'true');
    await generate(studio);

    const coverZip = await downloadZip(page, studio);
    const cover512 = Buffer.from(coverZip.entries['icon-512.png']!);
    const sample = await inspectImage(page, cover512, 'image/png');
    expect(sample.width).toBe(512);
    expect(sample.height).toBe(512);
    expect(sample.alpha).toBe(255);
    expect(alphaAt(cover512, 511, 0)).toBe(255);
    expect(alphaAt(cover512, 0, 511)).toBe(255);
    expect(alphaAt(cover512, 511, 511)).toBe(255);

    for (const name of PNG_NAMES) {
      const bytes = Buffer.from(coverZip.entries[name]!);
      const index = PNG_NAMES.indexOf(name);
      expect(bytes.subarray(0, 8)).toEqual(PNG_SIGNATURE);
      const image = await inspectImage(page, bytes, 'image/png');
      expect(image.width).toBe(PNG_SIZES[index]);
      expect(image.height).toBe(PNG_SIZES[index]);
    }

    // Changing fit drops the old result and copy controls until a new pack succeeds.
    await studio.locator('.favicon-fit-contain').click();
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
    await expect(studio.locator('.favicon-empty')).toBeVisible();
    await expect(studio.locator('.favicon-download')).toHaveCount(0);
    await expect(studio.locator('.favicon-snippet')).toHaveCount(0);

    await generate(studio);
    const containZip = await downloadZip(page, studio);
    const contain512 = Buffer.from(containZip.entries['icon-512.png']!);
    expect(alphaAt(contain512, 0, 0)).toBe(0);
    expect(alphaAt(contain512, 256, 0)).toBe(0);
    expect(alphaAt(contain512, 256, 256)).toBe(255);

    // A new source replaces the old one and clears the old result.
    await selectFile(studio, fixture('transparent.png'));
    await expect(studio.locator('.favicon-source-name')).toHaveText('transparent.png');
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
    await expect(studio.locator('.favicon-empty')).toBeVisible();

    await selectFile(studio, fixture('wide.webp'));
    await expect(studio.locator('.favicon-source-name')).toHaveText('wide.webp');
    await generate(studio);
    await expect(studio.locator('.favicon-result-summary')).toHaveText(
      /^8 files · [\d.,]+ (KB|MB) ZIP$/,
    );
    const webpZip = await downloadZip(page, studio);
    expect(Object.keys(webpZip.entries).sort()).toEqual(ALL_NAMES);
    const webp512 = Buffer.from(webpZip.entries['icon-512.png']!);
    expect(webp512.subarray(0, 8)).toEqual(PNG_SIGNATURE);
    const webpImage = await inspectImage(page, webp512, 'image/png');
    expect(webpImage.width).toBe(512);
    expect(webpImage.height).toBe(512);
    // wide.webp (1800×1000) fits as 512×284 with transparent bands above and below.
    expect(alphaAt(webp512, 256, 0)).toBe(0);
    expect(alphaAt(webp512, 256, 100)).toBe(0);
    expect(alphaAt(webp512, 256, 256)).toBe(255);
    expect(alphaAt(webp512, 256, 511)).toBe(0);
    const webpIco = parseIco(Buffer.from(webpZip.entries['favicon.ico']!));
    expect(webpIco.count).toBe(3);
    expect(webpIco.entries.map((entry) => entry.width)).toEqual([16, 32, 48]);
  });

  test('rejects wrong types, oversized files, and corrupt images with specific errors', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const generateButton = studio.locator('.favicon-generate');
    const fileAlert = studio.locator('.favicon-alert');
    const actionError = studio.locator('.favicon-action-error');

    await selectFile(studio, fixture('animated.gif'));
    await expect(fileAlert).toBeVisible();
    await expect(fileAlert).toHaveAttribute('role', 'alert');
    await expect(fileAlert).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.favicon-source')).toHaveCount(0);
    await expect(generateButton).toBeDisabled();
    await expect(studio.locator('.favicon-result')).toHaveCount(0);

    await selectFile(studio, {
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await expect(fileAlert).toHaveText('That image is larger than 25 MB.');
    await expect(studio.locator('.favicon-source')).toHaveCount(0);
    await expect(generateButton).toBeDisabled();

    await selectFile(studio, fixture('corrupt.jpg'));
    await expect(fileAlert).toHaveCount(0);
    await expect(studio.locator('.favicon-source-name')).toHaveText('corrupt.jpg');
    await expect(generateButton).toBeEnabled();
    await generateButton.click();
    await expect(actionError).toBeVisible({ timeout: 20_000 });
    await expect(actionError).toHaveAttribute('role', 'alert');
    await expect(actionError).toHaveText(DECODE_ERROR);
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
    await expect(studio.locator('.favicon-empty')).toBeVisible();
    await expect(generateButton).toHaveText('Generate favicon pack', { timeout: 20_000 });
    await expect(generateButton).toBeEnabled();

    // A valid generation clears earlier errors and produces a result.
    await selectFile(studio, fixture('photo.jpg'));
    await expect(studio.locator('.favicon-source-name')).toHaveText('photo.jpg');
    await expect(actionError).toHaveCount(0);
    await generate(studio);
    const previousResult = await studio.locator('.favicon-result-summary').textContent();

    // Invalid selections keep the loaded valid source and its result.
    await selectFile(studio, fixture('notes.txt'));
    await expect(fileAlert).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.favicon-source-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.favicon-result-summary')).toHaveText(previousResult ?? '');
    await expect(generateButton).toBeEnabled();

    await selectFile(studio, {
      name: 'over.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await expect(fileAlert).toHaveText('That image is larger than 25 MB.');
    await expect(studio.locator('.favicon-source-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.favicon-result')).toBeVisible();

    // A corrupt file with a valid type is accepted as a source, then fails generation cleanly.
    await selectFile(studio, fixture('corrupt.jpg'));
    await expect(fileAlert).toHaveCount(0);
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
    await generateButton.click();
    await expect(actionError).toHaveText(DECODE_ERROR, { timeout: 20_000 });
    await expect(studio.locator('.favicon-result')).toHaveCount(0);
  });

  test.describe('snippet copy', () => {
    test('copies the snippet with the Clipboard API and announces success', async ({
      page,
      context,
    }) => {
      await context.grantPermissions(['clipboard-read', 'clipboard-write']);
      const studio = await openStudio(page);
      await selectFile(studio, fixture('photo.jpg'));
      await generate(studio);

      const snippet = (await studio.locator('.favicon-snippet code').textContent()) ?? '';
      expect(snippet.length).toBeGreaterThan(0);
      const copy = studio.locator('.favicon-copy');
      await expect(copy).toHaveText('Copy HTML');
      await copy.click();
      await expect(studio.locator('.favicon-copy-status')).toHaveText('HTML copied');
      await expect(studio.locator('.favicon-copy-status')).toHaveAttribute('role', 'status');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(snippet);
      await expect(studio.locator('.favicon-copy-error')).toHaveCount(0);

      // A new generation clears the old copy feedback.
      await studio.locator('.favicon-fit-cover').click();
      await expect(studio.locator('.favicon-result')).toHaveCount(0);
      await generate(studio);
      await expect(studio.locator('.favicon-copy-status')).toHaveText('');
    });

    test('falls back to a legacy copy command when the Clipboard API is missing', async ({
      page,
    }) => {
      const studio = await openStudio(page);
      await selectFile(studio, fixture('photo.jpg'));
      await generate(studio);
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          get: () => undefined,
        });
        document.execCommand = () => true;
      });
      await studio.locator('.favicon-copy').click();
      await expect(studio.locator('.favicon-copy-status')).toHaveText('HTML copied');
      await expect(studio.locator('.favicon-copy-error')).toHaveCount(0);
    });

    test('announces a copy error when both clipboard paths fail', async ({ page }) => {
      const studio = await openStudio(page);
      await selectFile(studio, fixture('photo.jpg'));
      await generate(studio);
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          get: () => undefined,
        });
        document.execCommand = () => false;
      });
      await studio.locator('.favicon-copy').click();
      const error = studio.locator('.favicon-copy-error');
      await expect(error).toBeVisible();
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(error).toHaveText(COPY_ERROR);
      await expect(studio.locator('.favicon-copy-status')).toHaveText('');
    });
  });

  test('fits the loaded and generated states at 390 px and 320 px without overflow', async ({
    page,
  }) => {
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 780 });
      const studio = await openStudio(page);
      await expectLayoutFits(page);

      await selectFile(studio, fixture('photo.jpg'));
      await expect(studio.locator('.favicon-generate')).toBeEnabled();
      await expectLayoutFits(page);

      await generate(studio);
      await expect(studio.locator('.favicon-download')).toBeEnabled();
      await expect(studio.locator('.favicon-copy')).toBeEnabled();
      await expectLayoutFits(page);
    }
  });

  test('a corrupt source shows a neutral thumbnail fallback while a valid image restores the preview', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('corrupt.jpg'));

    const thumb = studio.locator('.favicon-source-thumb');
    const fallback = thumb.locator('.favicon-source-fallback');
    await expect(fallback).toBeVisible();
    await expect(thumb.locator('img')).toHaveCount(0);
    expect(await fallback.evaluate((element) => element.tagName.toLowerCase())).toBe('svg');
    await expect(fallback).toHaveAttribute('aria-hidden', 'true');
    const box = await thumb.boundingBox();
    expect(box?.width).toBeGreaterThan(70);
    expect(box?.height).toBeGreaterThan(50);
    expect(
      await thumb.evaluate((element) => element.scrollWidth <= element.clientWidth + 1),
    ).toBe(true);

    await studio.locator('.favicon-generate').click();
    await expect(studio.locator('.favicon-action-error')).toHaveText(DECODE_ERROR, {
      timeout: 20_000,
    });
    await expect(fallback).toBeVisible();
    await expect(thumb.locator('img')).toHaveCount(0);

    await selectFile(studio, fixture('photo.jpg'));
    await expect(thumb.locator('img')).toHaveCount(1);
    await expect(fallback).toHaveCount(0);
    await expect
      .poll(() => thumb.locator('img').evaluate((image: HTMLImageElement) => image.naturalWidth))
      .toBeGreaterThan(0);
  });
});
