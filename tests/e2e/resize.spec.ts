import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  clickAndDownload,
  expectLayoutFits,
  fixture,
  inspectImage,
  waitForIslandHydration,
} from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Image Resizer' });

const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on('pageerror', (error) => errors.push(error.message));
});

test.afterEach(async ({ page }) => {
  expect(pageErrors.get(page) ?? []).toEqual([]);
});

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/resize-image/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.resize-studio');
  return studio;
}

async function loadFile(
  studio: Locator,
  file: Parameters<Locator['setInputFiles']>[0],
): Promise<void> {
  await studio.locator('input[type="file"]').setInputFiles(file);
}

test.describe('Image Resizer', () => {
  test('starts empty and loads a photo with its original dimensions', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio).toHaveClass(/\bglass-strong\b/);
    await expect(studio).toHaveClass(/\bresize-studio\b/);

    await expect(studio.locator('input[type="file"]')).toHaveAttribute(
      'aria-label',
      'Add an image to resize',
    );
    await expect(studio.getByRole('button', { name: /Drop an image to resize/ })).toBeVisible();
    await expect(studio.getByText('Drop an image to resize', { exact: true })).toBeVisible();
    await expect(studio.getByText('or', { exact: true })).toBeVisible();
    await expect(studio.getByText('Choose an image', { exact: true })).toBeVisible();
    await expect(studio.getByText('JPG, PNG, or WebP · up to 25 MB', { exact: true })).toBeVisible();
    await expect(studio.locator('#resize-width')).toHaveCount(0);
    await expect(studio.locator('.resize-result')).toHaveCount(0);

    await loadFile(studio, fixture('photo.jpg'));

    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    await expect(width).toHaveValue('1600');
    await expect(height).toHaveValue('1100');
    await expect(studio.getByText('Drop an image to resize', { exact: true })).toHaveCount(0);
    await expect(studio.locator('.resize-original')).toHaveText(
      /^Original: 1,600 × 1,100 px · .+ KB$/,
    );
    await expect(studio.getByRole('button', { name: 'Choose another image' })).toBeVisible();
    await expect(studio.locator('.resize-thumb img')).toHaveAttribute('src', /^blob:/);
    await expect(studio.locator('.resize-target')).toHaveText('New size: 1,600 × 1,100 px');
    await expect(studio.locator('.resize-warning')).toHaveCount(0);
    await expect(studio.locator('#resize-lock')).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.resize-format-option[aria-pressed="true"]')).toHaveText('WebP');
    await expect(studio.locator('#resize-quality')).toHaveValue('90');
    await expect(studio.locator('.resize-empty-title')).toHaveText(
      'Your resized image will appear here',
    );
    await expect(studio.locator('.resize-empty-body')).toHaveText(
      'Choose an image, set the new dimensions, then resize it.',
    );
    await expect(studio.locator('.resize-error')).toHaveCount(0);
    await expect(studio.locator('.resize-action')).toBeEnabled();
  });

  test('scales a photo by 50 percent and downloads a real 800×550 WebP', async ({ page }) => {
    const studio = await openStudio(page);
    await loadFile(studio, fixture('photo.jpg'));

    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    const action = studio.locator('.resize-action');
    const fifty = studio.locator('.resize-percent').filter({ hasText: '50%' });
    await expect(fifty).toHaveAttribute('aria-label', '50%');
    await expect(studio.locator('.resize-percent')).toHaveCount(4);
    await fifty.click();

    await expect(width).toHaveValue('800');
    await expect(height).toHaveValue('550');
    await expect(studio.locator('.resize-target')).toHaveText('New size: 800 × 550 px');
    await expect(studio.locator('.resize-warning')).toHaveCount(0);
    await expect(action).toHaveText('Resize image');
    await action.click();

    const meta = studio.locator('.resize-result-meta');
    await expect(meta).toBeVisible({ timeout: 20_000 });
    await expect(meta).toHaveText(/^800 × 550 px · .+$/);
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-800x550.webp');
    await expect(studio.locator('.resize-result img')).toBeVisible();
    await expect(studio.locator('.resize-empty')).toHaveCount(0);
    await expect(action).toHaveText('Resize image', { timeout: 20_000 });
    await expect(action).toBeEnabled();
    await expect(studio.locator('.resize-download')).toHaveText('Download resized image');

    const download = await clickAndDownload(page, () =>
      studio.locator('.resize-download').click(),
    );
    expect(download.filename).toBe('photo-800x550.webp');
    expect(download.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(download.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const image = await inspectImage(page, download.bytes, 'image/webp');
    expect(image.width).toBe(800);
    expect(image.height).toBe(550);
    // Any control change drops the previous result and its object URL.
    await studio.locator('.resize-percent').filter({ hasText: '75%' }).click();
    await expect(width).toHaveValue('1200');
    await expect(height).toHaveValue('825');
    await expect(studio.locator('.resize-result.is-empty')).toBeVisible();
    await expect(studio.locator('.resize-result img')).toHaveCount(0);
    await expect(studio.locator('.resize-result-meta')).toHaveCount(0);
    await expect(studio.locator('.resize-download')).toHaveCount(0);
  });

  test('converts a transparent PNG to JPEG with an opaque white background', async ({ page }) => {
    const studio = await openStudio(page);
    await loadFile(studio, fixture('transparent.png'));
    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    await expect(width).toHaveValue('640');
    await expect(height).toHaveValue('480');

    const jpeg = studio.locator('.resize-format-option').filter({ hasText: 'JPEG' });
    await jpeg.click();
    await expect(jpeg).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.resize-format-option[aria-pressed="true"]')).toHaveCount(1);
    await expect(studio.locator('#resize-quality')).toBeEnabled();

    await width.fill('320');
    await expect(height).toHaveValue('240');
    await width.fill('640');
    await expect(height).toHaveValue('480');
    await expect(studio.locator('.resize-target')).toHaveText('New size: 640 × 480 px');

    await studio.locator('.resize-action').click();
    const meta = studio.locator('.resize-result-meta');
    await expect(meta).toBeVisible({ timeout: 20_000 });
    await expect(meta).toHaveText(/^640 × 480 px · .+$/);
    await expect(studio.locator('.resize-result-name')).toHaveText('transparent-640x480.jpg');

    const download = await clickAndDownload(page, () =>
      studio.locator('.resize-download').click(),
    );
    expect(download.filename).toBe('transparent-640x480.jpg');
    expect(download.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const image = await inspectImage(page, download.bytes, 'image/jpeg');
    expect(image.width).toBe(640);
    expect(image.height).toBe(480);
    expect(image.alpha).toBe(255);
    expect(image.pixel[0]).toBeGreaterThan(245);
    expect(image.pixel[1]).toBeGreaterThan(245);
    expect(image.pixel[2]).toBeGreaterThan(245);
    expect(image.pixel[3]).toBe(255);
  });

  test('links width from height while locked, then unlocks for exact dimensions', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await loadFile(studio, fixture('photo.jpg'));
    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    const lock = studio.locator('#resize-lock');
    const action = studio.locator('.resize-action');

    await expect(lock).toHaveAttribute('aria-pressed', 'true');
    await expect(lock).toHaveText('Lock aspect ratio');
    await height.fill('550');
    await expect(width).toHaveValue('800');
    await expect(height).toHaveValue('550');
    await expect(studio.locator('.resize-target')).toHaveText('New size: 800 × 550 px');

    await lock.click();
    await expect(lock).toHaveAttribute('aria-pressed', 'false');
    await expect(lock).toHaveText('Lock aspect ratio');
    await expect(studio.locator('.resize-result.is-empty')).toBeVisible();

    await width.fill('400');
    await expect(height).toHaveValue('550');
    await height.fill('300');
    await expect(width).toHaveValue('400');
    await expect(studio.locator('.resize-target')).toHaveText('New size: 400 × 300 px');

    await action.click();
    const meta = studio.locator('.resize-result-meta');
    await expect(meta).toBeVisible({ timeout: 20_000 });
    await expect(meta).toHaveText(/^400 × 300 px · .+$/);
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-400x300.webp');

    const download = await clickAndDownload(page, () =>
      studio.locator('.resize-download').click(),
    );
    expect(download.filename).toBe('photo-400x300.webp');
    const image = await inspectImage(page, download.bytes, 'image/webp');
    expect(image.width).toBe(400);
    expect(image.height).toBe(300);
  });

  test('blocks unsafe sizes with range and pixel errors, then allows a warned upscale', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await loadFile(studio, fixture('photo.jpg'));
    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    const action = studio.locator('.resize-action');
    const error = studio.locator('.resize-error');

    await width.fill('20000');
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toHaveText('Use a width and height between 1 and 16384 pixels.');
    await expect(studio.locator('#resize-width')).toHaveValue('20000');
    await expect(studio.locator('#resize-width')).toHaveAttribute('aria-invalid', 'true');
    await expect(studio.locator('.resize-target')).toHaveCount(0);
    await expect(studio.locator('.resize-warning')).toHaveCount(0);
    await expect(action).toBeDisabled();

    await studio.locator('#resize-lock').click();
    await expect(studio.locator('#resize-lock')).toHaveAttribute('aria-pressed', 'false');
    await height.fill('10000');
    await expect(error).toHaveText('Use a width and height between 1 and 16384 pixels.');
    await expect(action).toBeDisabled();

    await width.fill('10000');
    await expect(error).toHaveText(
      'That output would be too large to process safely in your browser. Choose smaller dimensions.',
    );
    await expect(action).toBeDisabled();

    await width.fill('800');
    await expect(error).toHaveCount(0);
    await expect(width).toHaveAttribute('aria-invalid', 'false');
    await expect(studio.locator('.resize-warning')).toBeVisible();
    await expect(studio.locator('.resize-warning')).toHaveText(
      'This is larger than the original image. Enlarging can make the result look soft or blurry.',
    );
    await expect(studio.locator('.resize-target')).toHaveText('New size: 800 × 10,000 px');
    await expect(action).toBeEnabled();

    await height.fill('1100');
    await expect(studio.locator('.resize-warning')).toHaveCount(0);
    await expect(studio.locator('.resize-target')).toHaveText('New size: 800 × 1,100 px');
    await expect(action).toBeEnabled();
  });

  test('rejects bad and oversized files without losing the loaded image or result', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await loadFile(studio, fixture('photo.jpg'));
    const width = studio.locator('#resize-width');
    const height = studio.locator('#resize-height');
    await expect(width).toHaveValue('1600');
    await expect(height).toHaveValue('1100');

    await studio.locator('.resize-action').click();
    const meta = studio.locator('.resize-result-meta');
    await expect(meta).toBeVisible({ timeout: 20_000 });
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-1600x1100.webp');
    const previewSrc = await studio.locator('.resize-thumb img').getAttribute('src');
    expect(previewSrc).toMatch(/^blob:/);

    const alert = studio.locator('.resize-alert');
    await loadFile(studio, fixture('notes.txt'));
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(width).toHaveValue('1600');
    await expect(height).toHaveValue('1100');
    await expect(studio.locator('.resize-thumb img')).toHaveAttribute('src', previewSrc ?? '');
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-1600x1100.webp');
    await expect(studio.locator('.resize-result img')).toBeVisible();

    await loadFile(studio, {
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await expect(alert).toHaveText('That image is larger than 25 MB.');
    await expect(width).toHaveValue('1600');
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-1600x1100.webp');

    await loadFile(studio, fixture('corrupt.jpg'));
    await expect(alert).toHaveText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
      { timeout: 20_000 },
    );
    await expect(width).toHaveValue('1600');
    await expect(height).toHaveValue('1100');
    await expect(studio.locator('.resize-thumb img')).toHaveAttribute('src', previewSrc ?? '');
    await expect(studio.locator('.resize-result-name')).toHaveText('photo-1600x1100.webp');

    await loadFile(studio, fixture('transparent.png'));
    await expect(alert).toHaveCount(0);
    await expect(width).toHaveValue('640');
    await expect(height).toHaveValue('480');
    await expect(studio.locator('.resize-original')).toHaveText(
      /^Original: 640 × 480 px · .+ KB$/,
    );
    await expect(studio.locator('.resize-result.is-empty')).toBeVisible();
    await expect(studio.locator('.resize-result-name')).toHaveCount(0);
    await expect(studio.locator('#resize-lock')).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.resize-action')).toBeEnabled();
  });

  test('renders the loaded result at 320px without horizontal overflow', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 720 });
    const studio = await openStudio(page);
    await expectLayoutFits(page);
    await loadFile(studio, fixture('photo.jpg'));
    await expect(studio.locator('#resize-width')).toHaveValue('1600');
    await expectLayoutFits(page);
    await studio.locator('.resize-percent').filter({ hasText: '50%' }).click();
    await studio.locator('.resize-action').click();
    await expect(studio.locator('.resize-result-meta')).toBeVisible({ timeout: 20_000 });
    await expect(studio.locator('.resize-download')).toBeEnabled();
    await expectLayoutFits(page);
  });
});
