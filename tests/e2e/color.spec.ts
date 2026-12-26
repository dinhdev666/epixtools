import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Color Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/color-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.color-studio .kit-output-row button');
  return studio;
}

function outputValue(studio: Locator, label: 'HEX' | 'RGB' | 'HSL'): Locator {
  return studio.locator('.kit-output-row').filter({ hasText: label }).locator('.kit-format-value');
}

async function triggerSwatchColor(studio: Locator): Promise<string> {
  return studio
    .locator('#color-picker .picker-swatch')
    .evaluate((element) => getComputedStyle(element).backgroundColor);
}

test.describe('Color Converter', () => {
  test('starts with the coral sample, live swatch, custom picker, and accessible outputs', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#color-input')).toHaveValue('#E76F51');
    await expect(outputValue(studio, 'HEX')).toHaveText('#E76F51');
    await expect(outputValue(studio, 'RGB')).toHaveText('rgb(231, 111, 81)');
    await expect(outputValue(studio, 'HSL')).toHaveText('hsl(12, 76%, 61%)');
    const swatch = studio.getByRole('img', { name: 'Color preview: #E76F51' });
    await expect(swatch).toBeVisible();
    expect(
      await swatch.evaluate((element) => getComputedStyle(element).backgroundColor),
    ).toBe('rgb(231, 111, 81)');
    const trigger = studio.locator('#color-picker');
    await expect(trigger).toHaveAccessibleName('Pick a color visually');
    await expect(trigger).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect.poll(() => triggerSwatchColor(studio)).toBe('rgb(231, 111, 81)');
    await expect(studio.locator('input[type="color"]')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Color conversion happens entirely in this browser.',
    );
  });

  test('converts HEX, rgb(), hsl(), and picker input live across all output formats', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#color-input');

    await input.fill('rgb(0, 128, 255)');
    await expect(outputValue(studio, 'HEX')).toHaveText('#0080FF');
    await expect(outputValue(studio, 'RGB')).toHaveText('rgb(0, 128, 255)');
    await expect(outputValue(studio, 'HSL')).toHaveText('hsl(210, 100%, 50%)');
    await expect.poll(() => triggerSwatchColor(studio)).toBe('rgb(0, 128, 255)');

    await input.fill('hsl(120 100% 25%)');
    await expect(outputValue(studio, 'HEX')).toHaveText('#008000');
    await expect(outputValue(studio, 'RGB')).toHaveText('rgb(0, 128, 0)');
    await expect(outputValue(studio, 'HSL')).toHaveText('hsl(120, 100%, 25%)');

    await input.fill('#0f8');
    await expect(outputValue(studio, 'RGB')).toHaveText('rgb(0, 255, 136)');
    await expect(outputValue(studio, 'HEX')).toHaveText('#00FF88');
    await expect.poll(() => triggerSwatchColor(studio)).toBe('rgb(0, 255, 136)');

    await studio.locator('#color-picker').click();
    await expect(studio.locator('#color-picker')).toHaveAttribute('aria-expanded', 'true');
    const dialog = page.getByRole('dialog', { name: 'Choose a color' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Hex color').fill('#00FF00');
    await expect(input).toHaveValue('#00FF00');
    await expect(outputValue(studio, 'RGB')).toHaveText('rgb(0, 255, 0)');
    await expect(outputValue(studio, 'HSL')).toHaveText('hsl(120, 100%, 50%)');
    await expect(studio.getByRole('img', { name: 'Color preview: #00FF00' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(studio.locator('#color-picker')).toHaveAttribute('aria-expanded', 'false');
    await expect(studio.locator('#color-picker')).toBeFocused();
  });

  test('rejects alpha syntaxes, malformed values, and out-of-range channels', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#color-input');
    await input.fill('rgba(0, 0, 0, 0.5)');
    await expect(studio.getByRole('alert')).toContainText(
      'Transparency is not supported. Enter a solid HEX, rgb(), or hsl() color without alpha.',
    );
    await expect(studio.locator('.kit-output-row')).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    for (const alpha of [
      '#1234',
      '#11223380',
      'hsla(120, 50%, 50%, 0.5)',
      'rgb(255 0 0 / 50%)',
      'rgb(255, 0, 0, 0.5)',
      'hsl(120 100% 50% / .5)',
      'hsl(120, 100%, 50%, 0.5)',
    ]) {
      await input.fill(alpha);
      await expect(studio.getByRole('alert')).toContainText('Transparency is not supported.');
    }

    for (const invalid of ['nope', 'rgb(300, 0, 0)', 'hsl(20, 101%, 50%)']) {
      await input.fill(invalid);
      await expect(studio.getByRole('alert')).toContainText(
        'Enter a HEX, rgb(), or hsl() color.',
      );
      await expect(studio.locator('.kit-output-row')).toHaveCount(0);
    }

    await input.fill('#E76F51');
    await expect(studio.locator('.kit-output-row')).toHaveCount(3);
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-invalid', 'false');
  });
});

test.describe('Color copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies each format with feedback and resets after the timeout', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Copy RGB', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('rgb(231, 111, 81)');
    await expect(studio.getByRole('button', { name: 'Copy RGB', exact: true })).toBeVisible({
      timeout: 5000,
    });
    await studio.getByRole('button', { name: 'Copy HEX', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('#E76F51');
  });

  test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
    const studio = await openStudio(page);
    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
      Document.prototype.execCommand = () => false;
    });
    await studio.getByRole('button', { name: 'Copy HSL', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t copy automatically. Select the value and copy it manually.',
    );
    await expect(outputValue(studio, 'HSL')).toHaveText('hsl(12, 76%, 61%)');
    await expect(studio.getByRole('button', { name: 'Copy HSL', exact: true })).toBeVisible();
  });
});
