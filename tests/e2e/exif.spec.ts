import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { parseExif } from '../../src/lib/exif/exif';
import { injectExifSegment, sampleExifTiff } from '../fixtures/exif';
import { clickAndDownload, fixture, inspectImage, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'EXIF Viewer & Remover' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/exif-viewer/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.exif-studio .kit-action');
  return studio;
}

function gpsJpeg(): Buffer {
  const original = new Uint8Array(readFileSync(fixture('photo.jpg')));
  return Buffer.from(injectExifSegment(original, sampleExifTiff('II')));
}

test.describe('EXIF Viewer & Remover', () => {
  test('starts empty with a visible no-network notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your photo details will appear here',
    );
    await expect(studio.locator('.kit-dropzone-title')).toHaveText('Drop an image to inspect');
    await expect(studio.getByRole('button', { name: 'Remove metadata', exact: true })).toBeDisabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'No map or location lookup is used.',
    );
  });

  test('shows camera and GPS fields, downloads a genuinely clean JPEG, and re-upload finds no EXIF', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.locator('input[type="file"]').setInputFiles({
      name: 'gps-photo.jpg',
      mimeType: 'image/jpeg',
      buffer: gpsJpeg(),
    });
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-meta-row')).toHaveCount(9);
    const row = (label: string) => studio.locator('.kit-meta-row').filter({ hasText: label }).locator('dd');
    await expect(row('Camera')).toHaveText('Acme X100');
    await expect(row('Lens')).toHaveText('Acme 50mm f/2.8');
    await expect(row('Date taken')).toHaveText('2026-12-24 18:45:30');
    await expect(row('Exposure time')).toHaveText('1/250 s');
    await expect(row('Aperture')).toHaveText('f/2.8');
    await expect(row('ISO speed')).toHaveText('400');
    await expect(row('Focal length')).toHaveText('50 mm');
    await expect(row('Software')).toHaveText('Photo Editor 1.2');
    await expect(row('GPS location')).toHaveText('37.774983° N, 122.419400° W');
    await expect(studio.locator('.notice-warning').filter({ hasText: 'GPS coordinates' })).toContainText(
      'This image contains GPS coordinates.',
    );
    await expect(studio.locator('.kit-remove-body')).toContainText(
      'redrawn and re-encoded in its current format',
    );

    await studio.getByRole('button', { name: 'Remove metadata', exact: true }).click();
    const clean = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download clean image', exact: true }).click(),
    );
    expect(clean.filename).toBe('gps-photo-no-exif.jpg');
    expect(clean.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(clean.bytes.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false);
    expect(clean.bytes.includes(Buffer.from('Acme'))).toBe(false);
    expect(clean.bytes.includes(Buffer.from('Photo Editor'))).toBe(false);
    expect(parseExif(new Uint8Array(clean.bytes))).toEqual({ tagCount: 0 });
    const cleanedImage = await inspectImage(page, clean.bytes, 'image/jpeg');
    expect(cleanedImage.width).toBe(1600);
    expect(cleanedImage.height).toBe(1100);
    expect(cleanedImage.alpha).toBe(255);
    await expect(studio.locator('.kit-result-meta')).toContainText('JPEG · 1,600 × 1,100 px');

    await studio.locator('input[type="file"]').setInputFiles({
      name: 'clean.jpg',
      mimeType: 'image/jpeg',
      buffer: clean.bytes,
    });
    await expect(studio.locator('.kit-file-name')).toHaveText('clean.jpg');
    await expect(studio.locator('.kit-no-exif-title')).toHaveText('No readable EXIF metadata found');
    await expect(studio.locator('.kit-no-exif')).toContainText(
      'This JPEG does not contain readable EXIF fields.',
    );
    await expect(studio.locator('.kit-meta-row')).toHaveCount(0);
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
  });

  test('cleans PNG without EXIF inspection, preserving format, dimensions, and alpha', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.locator('input[type="file"]').setInputFiles(fixture('transparent.png'));
    await expect(studio.locator('.kit-no-exif')).toContainText(
      'EXIF is read from JPEG files. This PNG image can still be cleaned below.',
    );
    await expect(studio.locator('.kit-meta-row')).toHaveCount(0);
    await studio.getByRole('button', { name: 'Remove metadata', exact: true }).click();
    const clean = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download clean image', exact: true }).click(),
    );
    expect(clean.filename).toBe('transparent-no-exif.png');
    expect(clean.bytes.subarray(0, 8)).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    );
    const image = await inspectImage(page, clean.bytes, 'image/png');
    expect(image.width).toBe(640);
    expect(image.height).toBe(480);
    expect(image.alpha).toBeLessThan(16);
    expect(clean.bytes.includes(Buffer.from('Exif\0\0', 'latin1'))).toBe(false);
  });

  test('rejects wrong types and damaged images without losing a previous valid source', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.locator('input[type="file"]').setInputFiles(fixture('photo.jpg'));
    await expect(studio.locator('.kit-file-name')).toHaveText('photo.jpg');
    await studio.locator('input[type="file"]').setInputFiles(fixture('notes.txt'));
    await expect(studio.getByRole('alert')).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.kit-file-name')).toHaveText('photo.jpg');
    await studio.locator('input[type="file"]').setInputFiles(fixture('corrupt.jpg'));
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
    );
    await expect(studio.locator('.kit-file-name')).toHaveText('photo.jpg');
  });
});
