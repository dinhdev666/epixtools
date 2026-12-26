import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  clickAndDownload,
  fixture,
  inspectImage,
  setNativeInputValue,
  waitForIslandHydration,
} from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Image Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/image-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.convert-studio .kit-action');
  return studio;
}

test.describe('Image Converter', () => {
  test('starts empty with disabled targets until a raster is loaded', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted image will appear here',
    );
    await expect(studio.locator('.kit-dropzone-title')).toHaveText('Drop an image to convert');
    const targets = studio.getByRole('group', { name: 'Convert to' });
    for (const name of ['WebP', 'JPEG', 'PNG']) {
      await expect(targets.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await expect(targets.getByRole('button', { name: 'WebP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#convert-quality')).toBeDisabled();
    await expect(studio.getByRole('button', { name: 'Convert image', exact: true })).toBeDisabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'Conversion re-encodes the whole image on this device.',
    );
  });

  test('converts transparent PNG to WebP and JPEG with real bytes, alpha rules, and quality', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.locator('input[type="file"]').setInputFiles(fixture('transparent.png'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-file-size')).toContainText(
      'Source: PNG · 640 × 480 px',
    );

    const targets = studio.getByRole('group', { name: 'Convert to' });
    await expect(targets.getByRole('button', { name: 'PNG', exact: true })).toBeDisabled();
    await expect(targets.getByRole('button', { name: 'WebP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#convert-quality')).toBeEnabled();

    await studio.getByRole('button', { name: 'Convert image', exact: true }).click();
    const webp = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download converted image', exact: true }).click(),
    );
    expect(webp.filename).toBe('transparent-converted.webp');
    expect(webp.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const webpImage = await inspectImage(page, webp.bytes, 'image/webp');
    expect(webpImage.width).toBe(640);
    expect(webpImage.height).toBe(480);
    expect(webpImage.alpha).toBeLessThan(32);
    await expect(studio.locator('.kit-result-meta')).toContainText('WebP · 640 × 480 px');
    await expect(studio.locator('.kit-size-compare')).toContainText('→');

    await targets.getByRole('button', { name: 'JPEG', exact: true }).click();
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
    await setNativeInputValue(studio.locator('#convert-quality'), 80);
    await expect(studio.locator('.kit-range-value')).toHaveText('80%');
    await studio.getByRole('button', { name: 'Convert image', exact: true }).click();
    const jpeg = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download converted image', exact: true }).click(),
    );
    expect(jpeg.filename).toBe('transparent-converted.jpg');
    expect(jpeg.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const jpegImage = await inspectImage(page, jpeg.bytes, 'image/jpeg');
    expect(jpegImage.width).toBe(640);
    expect(jpegImage.height).toBe(480);
    expect(jpegImage.alpha).toBe(255);
    expect(jpegImage.pixel[0]).toBeGreaterThan(245);
    expect(jpegImage.pixel[1]).toBeGreaterThan(245);
    expect(jpegImage.pixel[2]).toBeGreaterThan(245);
    expect(jpegImage.pixel[3]).toBe(255);
    await expect(studio.locator('.kit-result-meta')).toContainText('JPEG · 640 × 480 px');
  });

  test('defaults WebP sources to PNG, hides quality for PNG, and reports invalid files', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.locator('input[type="file"]').setInputFiles(fixture('wide.webp'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    const targets = studio.getByRole('group', { name: 'Convert to' });
    await expect(targets.getByRole('button', { name: 'PNG', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(targets.getByRole('button', { name: 'WebP', exact: true })).toBeDisabled();
    await expect(studio.locator('#convert-quality')).toHaveCount(0);

    await studio.locator('input[type="file"]').setInputFiles(fixture('notes.txt'));
    await expect(studio.getByRole('alert')).toHaveText('Choose a JPG, PNG, or WebP image.');
    // The previous valid source stays loaded after an invalid replacement.
    await expect(studio.locator('.kit-file-name')).toHaveText('wide.webp');

    await studio.locator('input[type="file"]').setInputFiles(fixture('corrupt.jpg'));
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
    );
    await expect(studio.locator('.kit-file-name')).toHaveText('wide.webp');
  });
});
