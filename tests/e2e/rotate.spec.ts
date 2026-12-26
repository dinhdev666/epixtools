import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PNG } from 'pngjs';
import {
  clickAndDownload,
  expectLayoutFits,
  fixture,
  inspectImage,
  setNativeInputValue,
  waitForIslandHydration,
} from './support';

type Rgba = [number, number, number, number];

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Rotate & Flip Image' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/rotate-image/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.rotate-studio .kit-action');
  return studio;
}

async function selectFile(
  studio: Locator,
  file: Parameters<Locator['setInputFiles']>[0],
): Promise<void> {
  await studio.locator('input[type="file"]').setInputFiles(file);
}

function paintPixel(png: PNG, x: number, y: number, color: Rgba): void {
  const offset = (png.width * y + x) * 4;
  png.data[offset] = color[0];
  png.data[offset + 1] = color[1];
  png.data[offset + 2] = color[2];
  png.data[offset + 3] = color[3];
}

/** Six-by-four opaque white image with four distinct colored corners. */
function orientationPng(): Buffer {
  const png = new PNG({ width: 6, height: 4 });
  for (let offset = 0; offset < png.data.length; offset += 4) {
    png.data[offset] = 255;
    png.data[offset + 1] = 255;
    png.data[offset + 2] = 255;
    png.data[offset + 3] = 255;
  }
  paintPixel(png, 0, 0, [255, 0, 0, 255]);
  paintPixel(png, 5, 0, [0, 255, 0, 255]);
  paintPixel(png, 0, 3, [0, 0, 255, 255]);
  paintPixel(png, 5, 3, [255, 255, 0, 255]);
  return PNG.sync.write(png);
}

function orientationUpload() {
  return { name: 'orientation.png', mimeType: 'image/png', buffer: orientationPng() };
}

function sample(png: PNG, x: number, y: number): Rgba {
  const offset = (png.width * y + x) * 4;
  return [
    png.data[offset]!,
    png.data[offset + 1]!,
    png.data[offset + 2]!,
    png.data[offset + 3]!,
  ];
}

function expectColor(actual: Rgba, expected: Rgba): void {
  expect(Math.abs(actual[0] - expected[0]), 'red channel').toBeLessThanOrEqual(3);
  expect(Math.abs(actual[1] - expected[1]), 'green channel').toBeLessThanOrEqual(3);
  expect(Math.abs(actual[2] - expected[2]), 'blue channel').toBeLessThanOrEqual(3);
  expect(actual[3], 'alpha channel').toBe(expected[3]);
}

test.describe('Rotate & Flip Image', () => {
  test('starts empty with disabled controls and the re-encode notice', async ({ page }) => {
    const studio = await openStudio(page);

    await expect(studio.locator('.kit-dropzone')).toBeVisible();
    await expect(studio.locator('.kit-dropzone-title')).toHaveText(
      'Drop an image to rotate or flip',
    );
    await expect(studio.locator('.kit-dropzone')).toContainText(
      'JPG, PNG, or WebP · up to 25 MB · processed on your device',
    );
    await expect(studio.locator('.kit-dropzone')).toContainText('Choose an image');
    const input = studio.locator('input[type="file"]');
    await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(input).toHaveAttribute('type', 'file');

    const rotation = studio.getByRole('group', { name: 'Rotation' });
    for (const name of ['0°', '90°', '180°', '270°']) {
      await expect(rotation.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await expect(rotation.getByRole('button', { name: '0°', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('.kit-controls')).toContainText(
      'Rotation is clockwise. 90° and 270° swap width and height.',
    );

    const flips = studio.getByRole('group', { name: 'Flip' });
    const flipHorizontal = flips.getByRole('button', {
      name: 'Flip horizontally',
      exact: true,
    });
    const flipVertical = flips.getByRole('button', { name: 'Flip vertically', exact: true });
    await expect(flipHorizontal).toBeDisabled();
    await expect(flipVertical).toBeDisabled();
    await expect(flipHorizontal).toHaveAttribute('aria-pressed', 'false');
    await expect(flipVertical).toHaveAttribute('aria-pressed', 'false');

    const formats = studio.getByRole('group', { name: 'Output format' });
    for (const name of ['PNG', 'JPEG', 'WebP']) {
      await expect(formats.getByRole('button', { name, exact: true })).toBeDisabled();
    }
    await expect(formats.getByRole('button', { name: 'PNG', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#rotate-quality')).toHaveCount(0);

    const action = studio.locator('.rotate-action');
    await expect(action).toBeDisabled();
    await expect(action).toHaveText('Apply changes');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your rotated or flipped image will appear here',
    );
    await expect(studio.locator('.kit-empty-body')).toHaveText(
      'Choose an image, pick a rotation or flip, then apply the changes.',
    );
    await expect(studio.locator('.rotate-status')).toHaveText('');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Rotation and flipping re-encode the whole image on this device.',
    );
  });

  test('rotates clockwise, swaps dimensions, keeps real pixels, and downloads a PNG', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, orientationUpload());
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-thumb')).toHaveAttribute('src', /^blob:/);
    await expect(studio.locator('.kit-file-name')).toHaveText('orientation.png');
    await expect(studio.locator('.kit-file-size')).toContainText('Source: PNG · 6 × 4 px');

    const rotation = studio.getByRole('group', { name: 'Rotation' });
    await rotation.getByRole('button', { name: '90°', exact: true }).click();
    await expect(rotation.getByRole('button', { name: '90°', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const action = studio.locator('.rotate-action');
    await expect(action).toBeEnabled();
    await action.click();
    await expect(studio.locator('.kit-result-meta')).toContainText('PNG · 4 × 6 px');
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Apply changes');
    await expect(studio.locator('.kit-empty')).toHaveCount(0);
    const preview = studio.locator('.kit-preview .kit-image-preview');
    await expect(preview).toHaveAttribute('src', /^blob:/);
    await expect(preview).toHaveAttribute('alt', 'Image preview');
    await expect(studio.locator('.rotate-download')).toBeEnabled();

    const download = await clickAndDownload(page, () =>
      studio.locator('.rotate-download').click(),
    );
    expect(download.filename).toBe('orientation-rot90.png');
    expect(download.bytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const rotated = PNG.sync.read(download.bytes);
    expect(rotated.width).toBe(4);
    expect(rotated.height).toBe(6);
    // Clockwise rotation sends the top-left corner to the top-right and the
    // other corners around the same way.
    expectColor(sample(rotated, 3, 0), [255, 0, 0, 255]);
    expectColor(sample(rotated, 3, 5), [0, 255, 0, 255]);
    expectColor(sample(rotated, 0, 0), [0, 0, 255, 255]);
    expectColor(sample(rotated, 0, 5), [255, 255, 0, 255]);

    await page.setViewportSize({ width: 320, height: 800 });
    await expectLayoutFits(page);
  });

  test('flips horizontally and vertically, combines flips with rotation, and clears stale results', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, orientationUpload());
    await expect(studio.locator('.kit-file-card')).toBeVisible();

    const rotation = studio.getByRole('group', { name: 'Rotation' });
    const flips = studio.getByRole('group', { name: 'Flip' });
    const flipHorizontal = flips.getByRole('button', {
      name: 'Flip horizontally',
      exact: true,
    });
    const flipVertical = flips.getByRole('button', { name: 'Flip vertically', exact: true });
    const action = studio.locator('.rotate-action');

    await flipHorizontal.click();
    await expect(flipHorizontal).toHaveAttribute('aria-pressed', 'true');
    await expect(flipVertical).toHaveAttribute('aria-pressed', 'false');
    await action.click();
    await expect(studio.locator('.kit-result-meta')).toContainText('PNG · 6 × 4 px');
    await expect(action).toBeEnabled();
    const horizontal = await clickAndDownload(page, () =>
      studio.locator('.rotate-download').click(),
    );
    expect(horizontal.filename).toBe('orientation-rot0-fliph.png');
    const horizontalPng = PNG.sync.read(horizontal.bytes);
    expect(horizontalPng.width).toBe(6);
    expect(horizontalPng.height).toBe(4);
    expectColor(sample(horizontalPng, 5, 0), [255, 0, 0, 255]);
    expectColor(sample(horizontalPng, 0, 0), [0, 255, 0, 255]);
    expectColor(sample(horizontalPng, 5, 3), [0, 0, 255, 255]);
    expectColor(sample(horizontalPng, 0, 3), [255, 255, 0, 255]);

    // A settings change removes the stale output before the next run.
    await rotation.getByRole('button', { name: '90°', exact: true }).click();
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(flipHorizontal).toHaveAttribute('aria-pressed', 'true');
    await action.click();
    await expect(studio.locator('.kit-result-meta')).toContainText('PNG · 4 × 6 px');
    await expect(action).toBeEnabled();
    const combined = await clickAndDownload(page, () =>
      studio.locator('.rotate-download').click(),
    );
    expect(combined.filename).toBe('orientation-rot90-fliph.png');
    const combinedPng = PNG.sync.read(combined.bytes);
    expect(combinedPng.width).toBe(4);
    expect(combinedPng.height).toBe(6);
    expectColor(sample(combinedPng, 0, 0), [255, 0, 0, 255]);
    expectColor(sample(combinedPng, 0, 5), [0, 255, 0, 255]);
    expectColor(sample(combinedPng, 3, 0), [0, 0, 255, 255]);
    expectColor(sample(combinedPng, 3, 5), [255, 255, 0, 255]);

    await flipHorizontal.click();
    await expect(flipHorizontal).toHaveAttribute('aria-pressed', 'false');
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
    await flipVertical.click();
    await expect(flipVertical).toHaveAttribute('aria-pressed', 'true');
    await rotation.getByRole('button', { name: '0°', exact: true }).click();
    await action.click();
    await expect(studio.locator('.kit-result-meta')).toContainText('PNG · 6 × 4 px');
    await expect(action).toBeEnabled();
    const vertical = await clickAndDownload(page, () =>
      studio.locator('.rotate-download').click(),
    );
    expect(vertical.filename).toBe('orientation-rot0-flipv.png');
    const verticalPng = PNG.sync.read(vertical.bytes);
    expect(verticalPng.width).toBe(6);
    expect(verticalPng.height).toBe(4);
    expectColor(sample(verticalPng, 0, 3), [255, 0, 0, 255]);
    expectColor(sample(verticalPng, 5, 3), [0, 255, 0, 255]);
    expectColor(sample(verticalPng, 0, 0), [0, 0, 255, 255]);
    expectColor(sample(verticalPng, 5, 0), [255, 255, 0, 255]);
  });

  test('shows quality only for JPEG and WebP and fills transparent pixels white in JPEG output', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('transparent.png'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-file-name')).toHaveText('transparent.png');
    await expect(studio.locator('.kit-file-size')).toContainText(
      'Source: PNG · 640 × 480 px',
    );

    const formats = studio.getByRole('group', { name: 'Output format' });
    const png = formats.getByRole('button', { name: 'PNG', exact: true });
    const jpeg = formats.getByRole('button', { name: 'JPEG', exact: true });
    const webp = formats.getByRole('button', { name: 'WebP', exact: true });
    await expect(png).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('#rotate-quality')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your rotated or flipped image will appear here',
    );

    await jpeg.click();
    await expect(jpeg).toHaveAttribute('aria-pressed', 'true');
    const quality = studio.locator('#rotate-quality');
    await expect(quality).toBeVisible();
    await expect(studio.locator('label[for="rotate-quality"]')).toHaveText('Quality');
    await expect(studio.locator('.kit-controls')).toContainText(
      'Applies to JPEG and WebP only.',
    );
    await expect(quality).toHaveAttribute('min', '40');
    await expect(quality).toHaveAttribute('max', '100');
    await expect(quality).toHaveValue('90');
    await expect(studio.locator('.kit-range-value')).toHaveText('90%');
    await setNativeInputValue(quality, 80);
    await expect(quality).toHaveValue('80');
    await expect(studio.locator('.kit-range-value')).toHaveText('80%');

    await webp.click();
    await expect(webp).toHaveAttribute('aria-pressed', 'true');
    await expect(quality).toBeVisible();
    await expect(quality).toHaveValue('80');
    await jpeg.click();
    await expect(quality).toHaveValue('80');

    const rotation = studio.getByRole('group', { name: 'Rotation' });
    await rotation.getByRole('button', { name: '90°', exact: true }).click();
    await studio.locator('.rotate-action').click();
    await expect(studio.locator('.kit-result-meta')).toContainText('JPEG · 480 × 640 px');
    const jpegDownload = await clickAndDownload(page, () =>
      studio.locator('.rotate-download').click(),
    );
    expect(jpegDownload.filename).toBe('transparent-rot90.jpg');
    expect(jpegDownload.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const jpegImage = await inspectImage(page, jpegDownload.bytes, 'image/jpeg');
    expect(jpegImage.width).toBe(480);
    expect(jpegImage.height).toBe(640);
    expect(jpegImage.alpha).toBe(255);
    expect(jpegImage.pixel[0]).toBeGreaterThan(245);
    expect(jpegImage.pixel[1]).toBeGreaterThan(245);
    expect(jpegImage.pixel[2]).toBeGreaterThan(245);
    expect(jpegImage.pixel[3]).toBe(255);

    await png.click();
    await expect(studio.locator('#rotate-quality')).toHaveCount(0);
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
  });

  test('defaults WebP sources to WebP and keeps the previous source and result after invalid files', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('wide.webp'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-file-name')).toHaveText('wide.webp');
    await expect(studio.locator('.kit-file-size')).toContainText('Source: WebP ·');
    const formats = studio.getByRole('group', { name: 'Output format' });
    await expect(formats.getByRole('button', { name: 'WebP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const quality = studio.locator('#rotate-quality');
    await expect(quality).toBeVisible();
    await expect(quality).toBeEnabled();

    await studio.locator('.rotate-action').click();
    await expect(studio.locator('.kit-result-meta')).toContainText('WebP ·');
    const webp = await clickAndDownload(page, () => studio.locator('.rotate-download').click());
    expect(webp.filename).toBe('wide-rot0.webp');
    expect(webp.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');

    await selectFile(studio, fixture('notes.txt'));
    const fileAlert = studio.locator('.rotate-file-error');
    await expect(fileAlert).toHaveAttribute('role', 'alert');
    await expect(fileAlert).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.kit-file-name')).toHaveText('wide.webp');
    await expect(studio.locator('.kit-result-meta')).toContainText('WebP ·');

    await selectFile(studio, fixture('corrupt.jpg'));
    await expect(studio.locator('.rotate-file-error')).toContainText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
    );
    await expect(studio.locator('.kit-file-name')).toHaveText('wide.webp');
    await expect(studio.locator('.kit-result-meta')).toContainText('WebP ·');
    await expect(studio.locator('.kit-file-size')).toContainText('Source: WebP ·');
    await expect(studio.locator('.rotate-action')).toBeEnabled();
  });

  test('reports a processing failure and clears it when a setting changes', async ({ page }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('landscape.png'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await page.evaluate(() => {
      HTMLCanvasElement.prototype.toBlob = function (callback: BlobCallback) {
        callback(null);
      };
    });
    const action = studio.locator('.rotate-action');
    await action.click();
    const alert = studio.locator('.rotate-action-error');
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toHaveText(
      'Couldn’t process this image. Try another image or format.',
    );
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(studio.locator('.rotate-download')).toHaveCount(0);
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Apply changes');

    await studio
      .getByRole('group', { name: 'Rotation' })
      .getByRole('button', { name: '90°', exact: true })
      .click();
    await expect(studio.locator('.rotate-action-error')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
  });
});
