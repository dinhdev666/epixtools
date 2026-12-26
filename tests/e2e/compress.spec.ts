import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { unzipSync } from 'fflate';
import { clickAndDownload, fixture, inspectImage, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Image Compressor' });

async function addFiles(page: Page, files: Parameters<Locator['setInputFiles']>[0]): Promise<void> {
  await studioFor(page).locator('input[type="file"]').setInputFiles(files);
}

test.describe('Image Compressor', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/compress-image/');
    await expect(studioFor(page)).toBeVisible();
    await waitForIslandHydration(page, '.compressor-studio');
  });

  test('starts with an empty dropzone and skips bad files without blocking good ones', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await expect(studio.getByText('Drop images here')).toBeVisible();
    await expect(
      studio.getByText('JPG, PNG, or WebP · up to 20 images · 25 MB each'),
    ).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Compress images', exact: true })).toHaveCount(0);

    await addFiles(page, [
      { name: 'notes.txt', mimeType: 'text/plain', buffer: readFileSync(fixture('notes.txt')) },
      { name: 'animated.gif', mimeType: 'image/gif', buffer: readFileSync(fixture('animated.gif')) },
      { name: 'huge.png', mimeType: 'image/png', buffer: Buffer.alloc(25 * 1024 * 1024 + 1) },
    ]);

    const notices = studio.locator('.compress-notices');
    await expect(notices).toBeVisible();
    await expect(notices).toContainText(
      'Skipped notes.txt: only JPG, PNG, and WebP images are supported.',
    );
    await expect(notices).toContainText(
      'Skipped animated.gif: only JPG, PNG, and WebP images are supported.',
    );
    await expect(notices).toContainText('Skipped huge.png: the file is larger than 25 MB.');
    await expect(studio.locator('.file-row')).toHaveCount(0);
    await expect(studio.locator('.compress-settings')).toHaveCount(0);

    await addFiles(page, fixture('photo.jpg'));
    await expect(notices).toHaveCount(0);
    await expect(studio.locator('.file-row')).toHaveCount(1);
    await expect(studio.locator('.file-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.file-meta')).toContainText('Ready to compress');
    await expect(studio.getByText('Add more')).toBeVisible();

    const quality = studio.locator('#compress-quality');
    await expect(quality).toHaveValue('82');
    await expect(studio.locator('.setting-value')).toHaveText('82%');
    await expect(
      studio.locator('.compress-settings .segmented-option[aria-pressed="true"]'),
    ).toHaveText('WebP');

    await studio.getByRole('button', { name: 'Remove photo.jpg', exact: true }).click();
    await expect(studio.locator('.file-row')).toHaveCount(0);
    await expect(studio.getByText('Drop images here')).toBeVisible();
  });

  test('compresses a photo to WebP and a transparent PNG keeps its alpha channel', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, [fixture('photo.jpg'), fixture('transparent.png')]);
    await expect(studio.locator('.file-row')).toHaveCount(2);

    const action = studio.getByRole('button', { name: 'Compress images', exact: true });
    await action.click();
    await expect(studio.getByRole('button', { name: 'All done', exact: true })).toBeDisabled({
      timeout: 20_000,
    });
    await expect(studio.locator('.meta-working')).toHaveCount(0);
    await expect(studio.locator('.meta-failed')).toHaveCount(0);

    const summary = studio.locator('.result-head');
    await expect(summary.locator('.summary-title')).toHaveText(/^Saved \d+%$/);
    await expect(summary.locator('.summary-detail')).toContainText('smaller · 2 of 2 images');
    await expect(summary.getByRole('button', { name: 'Download all (.zip)', exact: true })).toBeEnabled();

    const photoDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download photo.webp', exact: true }).click(),
    );
    expect(photoDownload.filename).toBe('photo.webp');
    expect(photoDownload.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(photoDownload.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const photo = await inspectImage(page, photoDownload.bytes, 'image/webp');
    expect(photo.width).toBe(1600);
    expect(photo.height).toBe(1100);
    expect(photo.alpha).toBe(255);
    expect(photoDownload.bytes.length).toBeLessThan(readFileSync(fixture('photo.jpg')).length);

    const transparentDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download transparent.webp', exact: true }).click(),
    );
    expect(transparentDownload.filename).toBe('transparent.webp');
    const transparent = await inspectImage(page, transparentDownload.bytes, 'image/webp');
    expect(transparent.width).toBe(640);
    expect(transparent.height).toBe(480);
    expect(transparent.alpha).toBeLessThan(16);
  });

  test('quality and width controls reshape the output; JPEG fills alpha with white', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    const quality = studio.locator('#compress-quality');
    await quality.fill('50');
    await expect(studio.locator('.setting-value')).toHaveText('50%');
    await studio.locator('#compress-width').click();
    await studio.getByRole('option', { name: '640 px', exact: true }).click();
    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'All done', exact: true })).toBeDisabled({
      timeout: 20_000,
    });

    const resized = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download photo.webp', exact: true }).click(),
    );
    const resizedImage = await inspectImage(page, resized.bytes, 'image/webp');
    expect(resizedImage.width).toBe(640);
    expect(resizedImage.height).toBe(440);
    expect(resized.bytes.length).toBeLessThan(readFileSync(fixture('photo.jpg')).length);
    await expect(studio.locator('.file-row').filter({ hasText: 'photo.jpg' }).locator('.meta-dims')).toHaveText('640 × 440');

    await studio.getByRole('button', { name: 'JPEG', exact: true }).click();
    await expect(studio.locator('.result-head')).toHaveCount(0);
    await expect(studio.locator('.file-row')).toHaveCount(1);
    await expect(studio.locator('.file-meta')).toContainText('Ready to compress');
    await expect(studio.locator('.file-meta')).not.toContainText('Compressed');

    await addFiles(page, fixture('transparent.png'));
    await expect(studio.locator('.file-row')).toHaveCount(2);
    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'All done', exact: true })).toBeDisabled({
      timeout: 20_000,
    });

    const jpeg = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download transparent.jpg', exact: true }).click(),
    );
    expect(jpeg.filename).toBe('transparent.jpg');
    expect(jpeg.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const jpegImage = await inspectImage(page, jpeg.bytes, 'image/jpeg');
    expect(jpegImage.width).toBe(640);
    expect(jpegImage.height).toBe(480);
    expect(jpegImage.alpha).toBe(255);
    expect(jpegImage.pixel[0]).toBeGreaterThan(245);
    expect(jpegImage.pixel[1]).toBeGreaterThan(245);
    expect(jpegImage.pixel[2]).toBeGreaterThan(245);
    expect(jpegImage.pixel[3]).toBe(255);
  });

  test('PNG disables quality, preserves alpha, and honestly keeps already-compact originals', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, [fixture('logo.png'), fixture('transparent.png')]);
    await studio.getByRole('button', { name: 'PNG', exact: true }).click();

    const quality = studio.locator('#compress-quality');
    await expect(quality).toBeDisabled();
    await expect(
      studio.locator('.setting-hint', {
        hasText: 'Lossless, best for graphics. The quality slider has no effect.',
      }).first(),
    ).toBeVisible();
    await expect(
      studio.locator('.compress-settings .segmented-option[aria-pressed="true"]'),
    ).toHaveText('PNG');

    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'All done', exact: true })).toBeDisabled({
      timeout: 20_000,
    });

    const logoRow = studio.locator('.file-row').filter({ hasText: 'logo.png' });
    await expect(logoRow.locator('.meta-note')).toContainText('Original kept');
    await expect(logoRow.locator('.file-saving')).toHaveCount(0);
    const logoDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download logo.png', exact: true }).click(),
    );
    expect(logoDownload.bytes.equals(readFileSync(fixture('logo.png')))).toBe(true);

    const pngDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download transparent.png', exact: true }).click(),
    );
    const pngImage = await inspectImage(page, pngDownload.bytes, 'image/png');
    expect(pngImage.width).toBe(640);
    expect(pngImage.height).toBe(480);
    expect(pngImage.alpha).toBeLessThan(16);
  });

  test('batch ZIP contains every finished WebP and deduplicates filenames', async ({ page }) => {
    const studio = studioFor(page);
    const photo = readFileSync(fixture('photo.jpg'));
    const duplicate = { name: 'dupe.jpg', mimeType: 'image/jpeg', buffer: photo };
    await addFiles(page, [duplicate, duplicate]);
    await expect(studio.locator('.file-row')).toHaveCount(2);

    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'All done', exact: true })).toBeDisabled({
      timeout: 20_000,
    });
    await expect(studio.getByRole('button', { name: 'Download dupe.webp', exact: true })).toBeEnabled();
    await expect(studio.getByRole('button', { name: 'Download dupe-2.webp', exact: true })).toBeEnabled();
    await expect(studio.locator('.summary-detail')).toContainText('2 of 2 images');

    const second = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download dupe-2.webp', exact: true }).click(),
    );
    expect(second.filename).toBe('dupe-2.webp');

    const zipDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download all (.zip)', exact: true }).click(),
    );
    expect(zipDownload.filename).toBe('epixtools-compressed-images.zip');
    expect(zipDownload.bytes.subarray(0, 2).toString('ascii')).toBe('PK');
    const archive = unzipSync(new Uint8Array(zipDownload.bytes));
    expect(Object.keys(archive).sort()).toEqual(['dupe-2.webp', 'dupe.webp']);
    for (const bytes of Object.values(archive)) {
      expect(bytes.byteLength).toBeGreaterThan(1000);
      expect(Buffer.from(bytes.subarray(0, 4)).toString('ascii')).toBe('RIFF');
      expect(Buffer.from(bytes.subarray(8, 12)).toString('ascii')).toBe('WEBP');
    }
  });

  test('a corrupt image fails alone while a valid file in the same batch succeeds', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, [fixture('corrupt.jpg'), fixture('landscape.png')]);
    await expect(studio.locator('.file-row')).toHaveCount(2);
    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();

    const failedRow = studio.locator('.file-row').filter({ hasText: 'corrupt.jpg' });
    await expect(failedRow.locator('.meta-failed')).toContainText(
      'Couldn’t read this image. It may be damaged or in an unsupported format.',
      { timeout: 20_000 },
    );
    await expect(failedRow.getByRole('button', { name: 'Download corrupt.webp' })).toHaveCount(0);
    const goodRow = studio.locator('.file-row').filter({ hasText: 'landscape.png' });
    await expect(goodRow.locator('.size-after')).toBeVisible();
    await expect(goodRow.locator('.meta-note')).toContainText('Compressed');
    await expect(studio.locator('.summary-detail')).toContainText('1 of 2 images');
    await expect(studio.getByRole('button', { name: 'Compress images', exact: true })).toBeEnabled();
  });

  test('a corrupt file uses a neutral fallback tile instead of a broken image', async ({ page }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('corrupt.jpg'));

    const row = studio.locator('.file-row').first();
    const fallback = row.locator('.file-thumb-fallback');
    await expect(fallback).toBeVisible();
    await expect(row.locator('img.file-thumb')).toHaveCount(0);
    await expect(fallback.locator('svg')).toBeVisible();
    const fallbackBox = await fallback.boundingBox();
    expect(fallbackBox?.width).toBeGreaterThan(50);
    expect(fallbackBox?.height).toBeGreaterThan(50);

    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(row.locator('.meta-failed')).toContainText('Couldn’t read this image', {
      timeout: 20_000,
    });
    await expect(fallback).toBeVisible();
    await expect(row.locator('img.file-thumb')).toHaveCount(0);
  });

  test('compression metadata wraps as meaningful units without orphaned separators', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 820 });
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    await studio.getByRole('button', { name: 'Compress images', exact: true }).click();
    await expect(studio.locator('.file-row .size-after')).toBeVisible({ timeout: 20_000 });

    const meta = studio.locator('.file-row .file-meta');
    await expect(meta.locator('.meta-savings')).toBeVisible();
    await expect(meta.locator('.meta-detail')).toBeVisible();
    const standaloneDots = await meta.evaluate((element) =>
      [...element.querySelectorAll('*')].filter(
        (child) => child.children.length === 0 && child.textContent?.trim() === '·',
      ).length,
    );
    expect(standaloneDots).toBe(0);
    const geometry = await studio.evaluate(() => {
      const rect = (selector: string) => {
        const box = document.querySelector<HTMLElement>(selector)!.getBoundingClientRect();
        return { left: box.left, right: box.right, width: box.width };
      };
      return {
        row: rect('.file-row'),
        savings: rect('.file-meta .meta-savings'),
        detail: rect('.file-meta .meta-detail'),
        note: rect('.file-meta .meta-note'),
      };
    });
    for (const [name, part] of [
      ['savings', geometry.savings],
      ['detail', geometry.detail],
      ['note', geometry.note],
    ] as const) {
      expect(part.left, `${name} left edge`).toBeGreaterThanOrEqual(geometry.row.left);
      expect(part.right, `${name} right edge`).toBeLessThanOrEqual(geometry.row.right + 1);
    }
  });

  test('German loaded controls and result rows stay inside the studio at 320px', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto('/de/tools/compress-image/');
    const studio = page.locator('.compressor-studio');
    await expect(studio).toBeVisible();
    await waitForIslandHydration(page, '.compressor-studio');
    await studio.locator('input[type="file"]').setInputFiles(fixture('photo.jpg'));
    await expect(studio.locator('.file-row')).toHaveCount(1);

    const geometry = await studio.evaluate((root) => {
      const box = (element: Element) => {
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width };
      };
      const studioBox = box(root);
      const settings = root.querySelector<HTMLElement>('.compress-settings')!;
      const results = root.querySelector<HTMLElement>('.compress-results')!;
      const layout = root.querySelector<HTMLElement>('.compress-layout')!;
      return {
        studio: studioBox,
        layout: { ...box(layout), scrollWidth: layout.scrollWidth, clientWidth: layout.clientWidth },
        settings: { ...box(settings), scrollWidth: settings.scrollWidth, clientWidth: settings.clientWidth },
        results: box(results),
        row: box(root.querySelector<HTMLElement>('.file-row')!),
        segments: [...root.querySelectorAll<HTMLElement>('.compress-settings .segmented-option')].map(box),
      };
    });
    expect(geometry.settings.right).toBeLessThanOrEqual(geometry.studio.right + 0.5);
    expect(geometry.results.right).toBeLessThanOrEqual(geometry.studio.right + 0.5);
    expect(geometry.row.right).toBeLessThanOrEqual(geometry.studio.right + 0.5);
    expect(geometry.settings.left).toBeGreaterThanOrEqual(geometry.studio.left - 0.5);
    expect(geometry.results.left).toBeGreaterThanOrEqual(geometry.studio.left - 0.5);
    expect(geometry.settings.scrollWidth).toBeLessThanOrEqual(geometry.settings.clientWidth + 1);
    expect(geometry.layout.scrollWidth).toBeLessThanOrEqual(geometry.layout.clientWidth + 1);
    expect(geometry.segments).toHaveLength(3);
    for (const segment of geometry.segments) {
      expect(segment.left).toBeGreaterThanOrEqual(geometry.settings.left);
      expect(segment.right).toBeLessThanOrEqual(geometry.settings.right + 0.5);
    }
    // The three output formats should still read as one balanced row, not one orphaned pill.
    const optionTops = await studio.evaluate((root) =>
      [...root.querySelectorAll<HTMLElement>('.compress-settings .segmented-option')].map((el) => {
        const rect = el.getBoundingClientRect();
        return Math.round(rect.top);
      }),
    );
    expect(new Set(optionTops).size).toBe(1);
  });
});
