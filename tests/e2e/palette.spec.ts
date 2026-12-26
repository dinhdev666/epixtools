import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { PNG } from 'pngjs';
import {
  expectLayoutFits,
  fixture,
  setNativeInputValue,
  waitForIslandHydration,
} from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Image Color Palette Extractor' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/image-palette/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.palette-studio .kit-action');
  return studio;
}

async function selectFile(
  studio: Locator,
  file: Parameters<Locator['setInputFiles']>[0],
): Promise<void> {
  await studio.locator('input[type="file"]').setInputFiles(file);
}

/** Eight-by-eight PNG whose pixels are all fully transparent. */
function blankPng(): Buffer {
  const png = new PNG({ width: 8, height: 8 });
  png.data.fill(0);
  return PNG.sync.write(png);
}

function blankUpload() {
  return { name: 'blank.png', mimeType: 'image/png', buffer: blankPng() };
}

test.describe('Image Color Palette Extractor', () => {
  test('starts empty with palette-size controls and a disabled extract action', async ({
    page,
  }) => {
    const studio = await openStudio(page);

    await expect(studio.locator('.kit-dropzone')).toBeVisible();
    await expect(studio.locator('.kit-dropzone-title')).toHaveText(
      'Drop an image to extract its palette',
    );
    await expect(studio.locator('.kit-dropzone')).toContainText(
      'JPG, PNG, or WebP · up to 25 MB · processed on your device',
    );
    await expect(studio.locator('.kit-dropzone')).toContainText('Choose an image');
    const input = studio.locator('input[type="file"]');
    await expect(input).toHaveAttribute('accept', 'image/jpeg,image/png,image/webp');
    await expect(input).toHaveAttribute('type', 'file');

    const count = studio.locator('#palette-count');
    await expect(studio.locator('label[for="palette-count"]')).toHaveText('Number of colors');
    await expect(count).toHaveValue('5');
    await expect(count).toHaveAttribute('min', '2');
    await expect(count).toHaveAttribute('max', '8');
    await expect(count).toHaveAttribute('step', '1');
    await expect(studio.locator('.palette-count-value')).toHaveText('5 colors');

    const action = studio.locator('.palette-action');
    await expect(action).toBeDisabled();
    await expect(action).toHaveText('Extract palette');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your color palette will appear here',
    );
    await expect(studio.locator('.kit-empty-body')).toHaveText(
      'Choose an image, set how many colors you want, then extract its dominant colors.',
    );
    await expect(studio.locator('.palette-card')).toHaveCount(0);
    await expect(studio.locator('.palette-copy-css')).toHaveCount(0);
    await expect(studio.locator('.palette-copied')).toHaveText('');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'The image is decoded and sampled locally, then discarded.',
    );
  });

  test('extracts five dominant colors by default, honors the count slider, and builds CSS variables', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('landscape.png'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await expect(studio.locator('.kit-thumb')).toHaveAttribute('src', /^blob:/);
    await expect(studio.locator('.kit-file-name')).toHaveText('landscape.png');
    await expect(studio.locator('.kit-file-size')).toContainText(
      'Source: PNG · 900 × 900 px',
    );

    const count = studio.locator('#palette-count');
    const action = studio.locator('.palette-action');
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Extract palette');
    await expect(count).toBeEnabled();

    await action.click();
    const cards = studio.locator('.palette-card');
    await expect(cards).toHaveCount(5, { timeout: 20_000 });
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Extract palette');
    await expect(studio.locator('.kit-result-meta')).toHaveText(
      '5 colors from 900 × 900 px',
    );
    await expect(studio.locator('.kit-preview')).toHaveCount(0);
    await expect(studio.locator('.kit-empty')).toHaveCount(0);

    for (let index = 0; index < 5; index += 1) {
      const card = cards.nth(index);
      const hex = (await card.locator('.palette-hex').textContent()) ?? '';
      expect(hex).toMatch(/^#[0-9A-F]{6}$/);
      await expect(card.locator('.palette-swatch')).toHaveAttribute('role', 'img');
      await expect(card.locator('.palette-swatch')).toHaveAttribute('aria-label', hex);
      await expect(card.locator('.palette-hex')).toHaveText(hex);
      await expect(card.locator('.palette-rgb')).toHaveText(
        /^rgb\(\d{1,3}, \d{1,3}, \d{1,3}\)$/,
      );
      await expect(card.locator('.palette-hsl')).toHaveText(
        /^hsl\(\d{1,3}, \d{1,3}%, \d{1,3}%\)$/,
      );
      await expect(card.locator('.palette-share')).toHaveText(
        /^\d+(?:\.\d)?% of sampled pixels$/,
      );
      await expect(card.locator('.palette-copy')).toHaveText('Copy HEX');
    }

    const css = studio.locator('.palette-css');
    await expect(css).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('#palette-css-title')).toHaveText('CSS variables');
    const cssText = (await css.textContent()) ?? '';
    const hexes = await studio.locator('.palette-hex').allTextContents();
    expect(cssText.startsWith(':root {')).toBe(true);
    expect(cssText.trimEnd().endsWith('}')).toBe(true);
    hexes.forEach((hex, index) => {
      expect(cssText).toContain(`--color-${index + 1}: ${hex};`);
    });
    expect(cssText).not.toContain('--color-6');

    await setNativeInputValue(count, 3);
    await expect(count).toHaveValue('3');
    await expect(studio.locator('.palette-count-value')).toHaveText('3 colors');
    await expect(cards).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);

    await action.click();
    await expect(cards).toHaveCount(3, { timeout: 20_000 });
    await expect(action).toBeEnabled();
    await expect(action).toHaveText('Extract palette');
    await expect(studio.locator('.kit-result-meta')).toHaveText(
      '3 colors from 900 × 900 px',
    );
    await expect(css).toContainText('--color-3:');
    await expect(css).not.toContainText('--color-4:');
    await expect(cards.first().locator('.palette-copy')).toHaveText('Copy HEX');

    await page.setViewportSize({ width: 320, height: 800 });
    await expectLayoutFits(page);
  });

  test('reports invalid replacements without losing the previous source, and surfaces empty transparent images', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await selectFile(studio, fixture('landscape.png'));
    await expect(studio.locator('.kit-file-card')).toBeVisible();
    await studio.locator('.palette-action').click();
    const cards = studio.locator('.palette-card');
    await expect(cards).toHaveCount(5, { timeout: 20_000 });
    await expect(studio.locator('.palette-action')).toBeEnabled();

    await selectFile(studio, fixture('notes.txt'));
    const fileAlert = studio.locator('.palette-file-error');
    await expect(fileAlert).toHaveAttribute('role', 'alert');
    await expect(fileAlert).toHaveText('Choose a JPG, PNG, or WebP image.');
    await expect(studio.locator('.kit-file-name')).toHaveText('landscape.png');
    await expect(cards).toHaveCount(5);
    await expect(studio.locator('.kit-result-meta')).toHaveText(
      '5 colors from 900 × 900 px',
    );

    await selectFile(studio, fixture('corrupt.jpg'));
    await expect(studio.locator('.palette-file-error')).toContainText(
      'Couldn’t read that image. It may be damaged or in an unsupported format.',
    );
    await expect(studio.locator('.kit-file-name')).toHaveText('landscape.png');
    await expect(cards).toHaveCount(5);
    await expect(studio.locator('.palette-action')).toBeEnabled();

    // A valid but fully transparent image replaces the source and clears the old palette.
    await selectFile(studio, blankUpload());
    await expect(studio.locator('.kit-file-name')).toHaveText('blank.png');
    await expect(studio.locator('.kit-file-size')).toContainText(
      'Source: PNG · 8 × 8 px',
    );
    await expect(cards).toHaveCount(0);
    await expect(studio.locator('.palette-file-error')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await studio.locator('.palette-action').click();
    const actionAlert = studio.locator('.palette-action-error');
    await expect(actionAlert).toHaveAttribute('role', 'alert');
    await expect(actionAlert).toHaveText(
      'This image has no opaque pixels to sample. Try an image with visible color.',
    );
    await expect(cards).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveCount(0);
    await expect(studio.locator('.palette-action')).toBeEnabled();
    await expect(studio.locator('.palette-action')).toHaveText('Extract palette');

    await setNativeInputValue(studio.locator('#palette-count'), 4);
    await expect(studio.locator('.palette-count-value')).toHaveText('4 colors');
    await expect(studio.locator('.palette-action-error')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies a swatch HEX and all CSS variables with announced feedback', async ({
      page,
    }) => {
      const studio = await openStudio(page);
      await selectFile(studio, fixture('landscape.png'));
      await studio.locator('.palette-action').click();
      const cards = studio.locator('.palette-card');
      await expect(cards).toHaveCount(5, { timeout: 20_000 });
      await expect(studio.locator('.palette-action')).toBeEnabled();

      const firstCard = cards.first();
      const firstHex = (await firstCard.locator('.palette-hex').textContent()) ?? '';
      const copyHex = firstCard.locator('.palette-copy');
      await expect(copyHex).toHaveText('Copy HEX');
      await copyHex.click();
      await expect(copyHex).toHaveText('Copied');
      await expect(copyHex).toHaveClass(/\bis-copied\b/);
      const status = studio.locator('.palette-copied');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveAttribute('aria-live', 'polite');
      await expect(status).toHaveText('Copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(firstHex);

      const cssText = (await studio.locator('.palette-css').textContent()) ?? '';
      const copyCss = studio.locator('.palette-copy-css');
      await expect(copyCss).toHaveText('Copy CSS variables');
      await copyCss.click();
      await expect(copyCss).toHaveText('CSS variables copied');
      await expect(copyCss).toHaveClass(/\bis-copied\b/);
      await expect(status).toHaveText('CSS variables copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(cssText);
      await expect(copyHex).toHaveText('Copy HEX');
      await expect(studio.getByRole('alert')).toHaveCount(0);

      await setNativeInputValue(studio.locator('#palette-count'), 4);
      await expect(copyCss).toHaveCount(0);
      await expect(status).toHaveText('');
      await expect(cards).toHaveCount(0);
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          configurable: true,
          get: () => undefined,
        });
        Document.prototype.execCommand = () => false;
      });
      const studio = await openStudio(page);
      await selectFile(studio, fixture('landscape.png'));
      await studio.locator('.palette-action').click();
      const cards = studio.locator('.palette-card');
      await expect(cards).toHaveCount(5, { timeout: 20_000 });
      await expect(studio.locator('.palette-action')).toBeEnabled();

      await cards.first().locator('.palette-copy').click();
      const alert = studio.locator('.palette-copy-error');
      await expect(alert).toBeVisible();
      await expect(alert).toHaveAttribute('role', 'alert');
      await expect(alert).toContainText(
        'Couldn’t copy automatically. Select the value and copy it manually.',
      );
      await expect(cards.first().locator('.palette-copy')).toHaveText('Copy HEX');
      await expect(studio.locator('.palette-copied')).toHaveText('');
      await expect(cards).toHaveCount(5);
    });
  });
});
