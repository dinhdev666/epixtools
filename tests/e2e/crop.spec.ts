import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clickAndDownload, fixture, inspectImage } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Image Cropper' });

async function addFiles(page: Page, files: Parameters<Locator['setInputFiles']>[0]): Promise<void> {
  await studioFor(page).locator('input[type="file"]').setInputFiles(files);
}

function fixtureBytes(name: string): Buffer {
  return readFileSync(fixture(name));
}

async function samplePixel(
  page: Page,
  bytes: Buffer,
  mimeType: string,
  x: number,
  y: number,
): Promise<[number, number, number, number]> {
  return page.evaluate(
    async ({ dataUrl, px, py }) => {
      const response = await fetch(dataUrl);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas 2D unavailable');
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(px, py, 1, 1).data;
      const pixel: [number, number, number, number] = [data[0]!, data[1]!, data[2]!, data[3]!];
      bitmap.close();
      return pixel;
    },
    { dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}`, px: x, py: y },
  );
}

test.describe('Image Cropper', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/crop-image/');
    await expect(studioFor(page)).toBeVisible();
    await expect(studioFor(page)).toHaveAttribute('data-ready', 'true');
  });

  test('starts empty and rejects bad files without losing a loaded image', async ({ page }) => {
    const studio = studioFor(page);
    await expect(studio.getByText('Drop an image to crop', { exact: true })).toBeVisible();
    await expect(studio.getByText('Choose an image', { exact: true })).toBeVisible();
    await expect(studio.getByText('JPG, PNG, or WebP · up to 25 MB', { exact: true })).toBeVisible();
    await expect(studio.locator('.crop-action')).toHaveCount(0);
    await expect(studio.locator('.crop-stage')).toHaveCount(0);
    await expect(studio.locator('.crop-result')).toHaveCount(0);

    await addFiles(page, {
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: fixtureBytes('notes.txt'),
    });
    await expect(studio.getByRole('alert')).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.crop-stage')).toHaveCount(0);

    await addFiles(page, {
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await expect(studio.getByRole('alert')).toHaveText('That image is larger than 25 MB.');
    await expect(studio.locator('.crop-stage')).toHaveCount(0);

    await addFiles(page, fixture('photo.jpg'));
    await expect(studio.locator('.crop-stage')).toBeVisible();
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(studio.locator('.crop-source')).toBeVisible();
    await expect(studio.locator('.crop-frame')).toBeVisible();
    await expect(studio.locator('#crop-x')).toHaveValue('0');
    await expect(studio.locator('#crop-y')).toHaveValue('0');
    await expect(studio.locator('#crop-width')).toHaveValue('1600');
    await expect(studio.locator('#crop-height')).toHaveValue('1100');
    await expect(studio.getByText('Original: 1,600 × 1,100 px', { exact: true })).toBeVisible();
    await expect(studio.getByText('Selection: 1,600 × 1,100 px', { exact: true })).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Free', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('.crop-aspect-option[aria-pressed="true"]')).toHaveCount(1);
    await expect(studio.getByRole('button', { name: 'WebP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#crop-quality')).toBeEnabled();
    await expect(studio.locator('#crop-quality')).toHaveValue('90');
    await expect(studio.locator('.crop-quality-value')).toHaveText('90%');
    await expect(studio.locator('.crop-drop')).toContainText('Choose another image');
    await expect(studio.locator('.crop-result')).toContainText(
      'Your cropped image will appear here',
    );
    await expect(studio.locator('.crop-download')).toHaveCount(0);

    // An invalid replacement keeps the previously decoded image and its frame.
    await addFiles(page, {
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: fixtureBytes('notes.txt'),
    });
    await expect(studio.getByRole('alert')).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.crop-source')).toBeVisible();
    await expect(studio.locator('#crop-width')).toHaveValue('1600');

    await addFiles(page, {
      name: 'huge.png',
      mimeType: 'image/png',
      buffer: Buffer.alloc(25 * 1024 * 1024 + 1),
    });
    await expect(studio.getByRole('alert')).toHaveText('That image is larger than 25 MB.');
    await expect(studio.locator('.crop-frame')).toBeVisible();
    await expect(studio.locator('#crop-height')).toHaveValue('1100');

    await addFiles(page, fixture('corrupt.jpg'));
    await expect(studio.getByRole('alert')).toHaveText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
    );
    await expect(studio.locator('.crop-source')).toBeVisible();
    await expect(studio.locator('#crop-width')).toHaveValue('1600');
    await expect(studio.locator('#crop-height')).toHaveValue('1100');
    await expect(studio.locator('.crop-result')).toContainText(
      'Your cropped image will appear here',
    );
  });

  test('compact uploader labels the replace action once', async ({ page }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    await expect(studio.locator('.crop-source')).toBeVisible();

    const uploader = studio.locator('.crop-drop');
    await expect(uploader).toContainText('Choose another image');
    await expect(uploader).toContainText('JPG, PNG, or WebP · up to 25 MB');
    await expect(uploader.getByText('Choose another image', { exact: true })).toHaveCount(1);
  });

  test('compact uploader keeps its icon and label on one row at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    await expect(studio.locator('.crop-source')).toBeVisible();

    const uploader = studio.locator('.crop-drop');
    const iconBox = await uploader.locator('.crop-drop-icon').boundingBox();
    const labelBox = await uploader.locator('.crop-drop-compact-label').boundingBox();
    expect(iconBox).not.toBeNull();
    expect(labelBox).not.toBeNull();
    if (!iconBox || !labelBox) return;
    expect(labelBox.y).toBeLessThan(iconBox.y + iconBox.height);
    expect(Math.abs(labelBox.y + labelBox.height / 2 - (iconBox.y + iconBox.height / 2)))
      .toBeLessThan(2);
  });

  test('crops the centered 1:1 frame to WebP and invalidates the result on change', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    await expect(studio.locator('.crop-source')).toBeVisible();

    await studio.getByRole('button', { name: '1:1', exact: true }).click();
    await expect(studio.locator('#crop-x')).toHaveValue('250');
    await expect(studio.locator('#crop-y')).toHaveValue('0');
    await expect(studio.locator('#crop-width')).toHaveValue('1100');
    await expect(studio.locator('#crop-height')).toHaveValue('1100');
    await expect(studio.getByRole('button', { name: '1:1', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.getByRole('button', { name: 'Free', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(studio.getByText('Selection: 1,100 × 1,100 px', { exact: true })).toBeVisible();

    const action = studio.locator('.crop-action');
    await expect(action).toHaveText('Crop image');
    await action.click();
    const download = studio.locator('.crop-download');
    await expect(download).toBeVisible({ timeout: 20_000 });
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Crop image');
    await expect(studio.locator('.crop-result-image')).toBeVisible();
    await expect(studio.locator('.crop-result-meta')).toContainText('1,100 × 1,100 px ·');
    await expect(studio.locator('.crop-result')).not.toContainText(
      'Your cropped image will appear here',
    );

    const previewSize = await studio.locator('.crop-result-image').evaluate(async (element) => {
      const preview = element as HTMLImageElement;
      await preview.decode();
      return { width: preview.naturalWidth, height: preview.naturalHeight };
    });
    expect(previewSize).toEqual({ width: 1100, height: 1100 });

    const saved = await clickAndDownload(page, () => download.click());
    expect(saved.filename).toBe('photo-cropped-1100x1100.webp');
    expect(saved.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(saved.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const image = await inspectImage(page, saved.bytes, 'image/webp');
    expect(image.width).toBe(1100);
    expect(image.height).toBe(1100);
    expect(image.alpha).toBe(255);

    // A new aspect invalidates the previous preview and download.
    await studio.getByRole('button', { name: '4:3', exact: true }).click();
    await expect(studio.locator('.crop-download')).toHaveCount(0);
    await expect(studio.locator('.crop-result-image')).toHaveCount(0);
    await expect(studio.locator('.crop-result')).toContainText(
      'Your cropped image will appear here',
    );
    await expect(studio.locator('#crop-x')).toHaveValue('66');
    await expect(studio.locator('#crop-y')).toHaveValue('0');
    await expect(studio.locator('#crop-width')).toHaveValue('1467');
    await expect(studio.locator('#crop-height')).toHaveValue('1100');

    // PNG disables quality; JPEG turns it back on, and changing either invalidates the result.
    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    await studio.getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(studio.locator('.crop-download')).toHaveCount(0);
    await expect(studio.locator('#crop-quality')).toBeDisabled();
    await expect(studio.locator('.crop-quality-value')).toHaveText('90%');
    await expect(
      studio.locator('.crop-hint').filter({
        hasText: 'Lossless, best for graphics. The quality slider has no effect.',
      }),
    ).toHaveCount(2);
    await studio.getByRole('button', { name: 'JPEG', exact: true }).click();
    await expect(studio.locator('#crop-quality')).toBeEnabled();
    await studio.locator('#crop-quality').fill('55');
    await expect(studio.locator('#crop-quality')).toHaveValue('55');
    await expect(studio.locator('.crop-quality-value')).toHaveText('55%');
    await expect(studio.locator('.crop-download')).toHaveCount(0);

    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    const jpeg = await clickAndDownload(page, () => studio.locator('.crop-download').click());
    expect(jpeg.filename).toBe('photo-cropped-1467x1100.jpg');
    expect(jpeg.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const jpegImage = await inspectImage(page, jpeg.bytes, 'image/jpeg');
    expect(jpegImage.width).toBe(1467);
    expect(jpegImage.height).toBe(1100);
    expect(jpegImage.alpha).toBe(255);
  });

  test('numeric crop exports the exact 400×300 region as PNG and WebP', async ({ page }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    await expect(studio.locator('.crop-source')).toBeVisible();

    await studio.locator('#crop-x').fill('100');
    await studio.locator('#crop-y').fill('50');
    await studio.locator('#crop-width').fill('400');
    await studio.locator('#crop-height').fill('300');
    await expect(studio.locator('#crop-x')).toHaveValue('100');
    await expect(studio.locator('#crop-y')).toHaveValue('50');
    await expect(studio.locator('#crop-width')).toHaveValue('400');
    await expect(studio.locator('#crop-height')).toHaveValue('300');
    await expect(studio.getByText('Selection: 400 × 300 px', { exact: true })).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Free', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    await studio.getByRole('button', { name: 'PNG', exact: true }).click();
    await expect(studio.locator('#crop-quality')).toBeDisabled();
    await expect(studio.locator('.crop-format-option[aria-pressed="true"]')).toHaveText('PNG');
    await expect(studio.locator('#crop-quality')).toHaveValue('90');

    const action = studio.locator('.crop-action');
    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    await expect(action).toBeEnabled();
    await expect(studio.locator('.crop-result-meta')).toContainText('400 × 300 px ·');

    const png = await clickAndDownload(page, () => studio.locator('.crop-download').click());
    expect(png.filename).toBe('photo-cropped-400x300.png');
    expect(png.bytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const pngImage = await inspectImage(page, png.bytes, 'image/png');
    expect(pngImage.width).toBe(400);
    expect(pngImage.height).toBe(300);

    // The lossless PNG must hold the pixels from (100, 50), not the top-left of the original.
    const [originalR, originalG, originalB, originalA] = await samplePixel(
      page,
      fixtureBytes('photo.jpg'),
      'image/jpeg',
      100,
      50,
    );
    const [croppedR, croppedG, croppedB, croppedA] = await samplePixel(
      page,
      png.bytes,
      'image/png',
      0,
      0,
    );
    expect(Math.abs(croppedR - originalR)).toBeLessThanOrEqual(2);
    expect(Math.abs(croppedG - originalG)).toBeLessThanOrEqual(2);
    expect(Math.abs(croppedB - originalB)).toBeLessThanOrEqual(2);
    expect(Math.abs(croppedA - originalA)).toBeLessThanOrEqual(2);

    // Switching to WebP invalidates the PNG result and re-enables quality.
    await studio.getByRole('button', { name: 'WebP', exact: true }).click();
    await expect(studio.locator('.crop-download')).toHaveCount(0);
    await expect(studio.locator('#crop-quality')).toBeEnabled();
    await expect(studio.locator('#crop-quality')).toHaveValue('90');
    await expect(studio.locator('.crop-result')).toContainText(
      'Your cropped image will appear here',
    );

    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    await studio.locator('#crop-quality').fill('55');
    await expect(studio.locator('#crop-quality')).toHaveValue('55');
    await expect(studio.locator('.crop-quality-value')).toHaveText('55%');
    await expect(studio.locator('.crop-download')).toHaveCount(0);

    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    const webp = await clickAndDownload(page, () => studio.locator('.crop-download').click());
    expect(webp.filename).toBe('photo-cropped-400x300.webp');
    expect(webp.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const webpImage = await inspectImage(page, webp.bytes, 'image/webp');
    expect(webpImage.width).toBe(400);
    expect(webpImage.height).toBe(300);

    // Width edits clamp to the remaining space; reset restores the full frame at the chosen quality.
    await studio.locator('#crop-width').fill('9999');
    await expect(studio.locator('#crop-x')).toHaveValue('100');
    await expect(studio.locator('#crop-width')).toHaveValue('1500');
    await expect(studio.locator('.crop-download')).toHaveCount(0);
    await studio.getByRole('button', { name: 'Reset frame', exact: true }).click();
    await expect(studio.locator('#crop-x')).toHaveValue('0');
    await expect(studio.locator('#crop-y')).toHaveValue('0');
    await expect(studio.locator('#crop-width')).toHaveValue('1600');
    await expect(studio.locator('#crop-height')).toHaveValue('1100');
    await expect(studio.locator('#crop-quality')).toHaveValue('55');
    await expect(studio.locator('.crop-drop')).toContainText('Choose another image');
  });

  test('transparent PNG keeps its alpha as WebP and fills white as JPEG', async ({ page }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('transparent.png'));
    await expect(studio.locator('.crop-source')).toBeVisible();
    await expect(studio.locator('#crop-width')).toHaveValue('640');
    await expect(studio.locator('#crop-height')).toHaveValue('480');
    await expect(studio.getByRole('button', { name: 'WebP', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );

    const action = studio.locator('.crop-action');
    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    const webp = await clickAndDownload(page, () => studio.locator('.crop-download').click());
    expect(webp.filename).toBe('transparent-cropped-640x480.webp');
    expect(webp.bytes.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(webp.bytes.subarray(8, 12).toString('ascii')).toBe('WEBP');
    const webpImage = await inspectImage(page, webp.bytes, 'image/webp');
    expect(webpImage.width).toBe(640);
    expect(webpImage.height).toBe(480);
    expect(webpImage.alpha).toBeLessThan(16);

    await studio.getByRole('button', { name: 'JPEG', exact: true }).click();
    await expect(studio.locator('.crop-download')).toHaveCount(0);
    await action.click();
    await expect(studio.locator('.crop-download')).toBeVisible({ timeout: 20_000 });
    const jpeg = await clickAndDownload(page, () => studio.locator('.crop-download').click());
    expect(jpeg.filename).toBe('transparent-cropped-640x480.jpg');
    expect(jpeg.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    const jpegImage = await inspectImage(page, jpeg.bytes, 'image/jpeg');
    expect(jpegImage.width).toBe(640);
    expect(jpegImage.height).toBe(480);
    expect(jpegImage.alpha).toBe(255);
    expect(jpegImage.pixel[0]).toBeGreaterThan(245);
    expect(jpegImage.pixel[1]).toBeGreaterThan(245);
    expect(jpegImage.pixel[2]).toBeGreaterThan(245);
  });

  test('pointer drags resize from a corner and move the frame inside the image', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await addFiles(page, fixture('photo.jpg'));
    const handle = studio.locator('.crop-handle-se');
    await handle.scrollIntoViewIfNeeded();
    await expect(handle).toBeVisible();
    const handleBox = await handle.boundingBox();
    expect(handleBox).not.toBeNull();
    if (!handleBox) return;
    const handleX = handleBox.x + handleBox.width / 2;
    const handleY = handleBox.y + handleBox.height / 2;

    await page.mouse.move(handleX, handleY);
    await page.mouse.down();
    await page.mouse.move(handleX - 120, handleY - 90, { steps: 10 });
    await page.mouse.up();

    const width = Number(await studio.locator('#crop-width').inputValue());
    const height = Number(await studio.locator('#crop-height').inputValue());
    expect(Number.isInteger(width)).toBe(true);
    expect(Number.isInteger(height)).toBe(true);
    expect(width).toBeGreaterThanOrEqual(1);
    expect(height).toBeGreaterThanOrEqual(1);
    expect(width).toBeLessThan(1600);
    expect(height).toBeLessThan(1100);
    await expect(studio.locator('#crop-x')).toHaveValue('0');
    await expect(studio.locator('#crop-y')).toHaveValue('0');
    await expect(studio.locator('.crop-download')).toHaveCount(0);

    const frame = studio.locator('.crop-frame');
    await frame.scrollIntoViewIfNeeded();
    const frameBox = await frame.boundingBox();
    expect(frameBox).not.toBeNull();
    if (!frameBox) return;
    const frameX = frameBox.x + frameBox.width / 2;
    const frameY = frameBox.y + frameBox.height / 2;

    await page.mouse.move(frameX, frameY);
    await page.mouse.down();
    await page.mouse.move(frameX + 40, frameY + 30, { steps: 8 });
    await page.mouse.up();

    const movedX = Number(await studio.locator('#crop-x').inputValue());
    const movedY = Number(await studio.locator('#crop-y').inputValue());
    const movedWidth = Number(await studio.locator('#crop-width').inputValue());
    const movedHeight = Number(await studio.locator('#crop-height').inputValue());
    expect(movedX).toBeGreaterThan(0);
    expect(movedY).toBeGreaterThan(0);
    expect(movedWidth).toBe(width);
    expect(movedHeight).toBe(height);
    expect(movedX + movedWidth).toBeLessThanOrEqual(1600);
    expect(movedY + movedHeight).toBeLessThanOrEqual(1100);
    await expect(studio.locator('.crop-result')).toContainText(
      'Your cropped image will appear here',
    );
  });
});
