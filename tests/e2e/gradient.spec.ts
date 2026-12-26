import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  expectLayoutFits,
  setNativeInputValue,
  waitForIslandHydration,
} from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'CSS Gradient Generator' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/css-gradient-generator/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.gradient-studio .gradient-add-stop');
  return studio;
}

function kindGroup(studio: Locator): Locator {
  return studio.getByRole('group', { name: 'Gradient type' });
}

const DEFAULT_GRADIENT =
  'linear-gradient(135deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%)';
const DEFAULT_CSS = `background-image: ${DEFAULT_GRADIENT};`;

test.describe('CSS Gradient Generator', () => {
  test('starts with a live default preview, accessible stop controls, presets, and notice', async ({
    page,
  }) => {
    const studio = await openStudio(page);

    await expect(studio.getByRole('heading', { name: 'Gradient preview' })).toBeVisible();
    await expect(studio.getByRole('heading', { name: 'CSS code' })).toBeVisible();
    const preview = studio.locator('.gradient-preview');
    await expect(preview).toBeVisible();
    await expect(preview).toHaveAttribute('role', 'img');
    await expect(preview).toHaveAttribute('aria-label', 'Gradient preview');
    const background = await preview.evaluate(
      (element) => getComputedStyle(element).backgroundImage,
    );
    expect(background).toContain('linear-gradient(135deg');
    await expect(studio.locator('.gradient-css')).toHaveText(DEFAULT_CSS);

    const kinds = kindGroup(studio);
    await expect(kinds.getByRole('button', { name: 'Linear', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(kinds.getByRole('button', { name: 'Radial', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(kinds.getByRole('button', { name: 'Conic', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    const angle = studio.locator('#gradient-angle');
    await expect(angle).toHaveValue('135');
    await expect(angle).toHaveAttribute('min', '0');
    await expect(angle).toHaveAttribute('max', '359');
    await expect(angle).toHaveAttribute('aria-valuetext', '135°');
    await expect(angle).toBeEnabled();
    await expect(studio.getByRole('slider', { name: 'Angle', exact: true })).toHaveAttribute(
      'id',
      'gradient-angle',
    );

    const stops = studio.locator('.gradient-stop-row');
    await expect(stops).toHaveCount(3);
    await expect(stops.locator('.gradient-stop-name')).toHaveText(['Stop 1', 'Stop 2', 'Stop 3']);
    await expect(stops.locator('.gradient-stop-hex')).toHaveText(['#FF9A8B', '#FF6A88', '#FF99AC']);
    await expect(studio.getByRole('button', { name: 'Color — Stop 1', exact: true })).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Color — Stop 2', exact: true })).toBeVisible();
    await expect(studio.getByRole('button', { name: 'Color — Stop 3', exact: true })).toBeVisible();
    await expect(
      studio.getByRole('slider', { name: 'Position — Stop 1', exact: true }),
    ).toHaveAttribute('id', 'gradient-stop-position-0');
    await expect(studio.locator('#gradient-stop-position-0')).toHaveAttribute(
      'aria-valuetext',
      '0%',
    );
    await expect(studio.locator('#gradient-stop-position-1')).toHaveValue('50');
    await expect(studio.locator('#gradient-stop-position-1')).toHaveAttribute(
      'aria-valuetext',
      '50%',
    );
    await expect(studio.locator('#gradient-stop-position-2')).toHaveAttribute(
      'aria-valuetext',
      '100%',
    );
    await expect(studio.getByRole('button', { name: 'Remove stop 1', exact: true })).toBeEnabled();
    await expect(studio.getByRole('button', { name: 'Add color stop', exact: true })).toBeEnabled();

    const presets = studio.locator('.gradient-preset');
    await expect(presets).toHaveCount(6);
    await expect(presets).toHaveText(['Sunset', 'Ocean', 'Aurora', 'Peach', 'Midnight', 'Lime']);
    for (const preset of await presets.all()) {
      await expect(preset).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(studio.getByRole('button', { name: 'Reset', exact: true })).toBeEnabled();
    await expect(studio.locator('select, input[type="color"], input[type="date"]')).toHaveCount(0);

    const notice = studio.locator('.kit-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toHaveClass(/notice-warning/);
    await expect(notice).toContainText(
      'Gradients are built entirely in your browser. Nothing you choose is uploaded or stored.',
    );
  });

  test('switches linear, radial, and conic kinds and updates the angle', async ({ page }) => {
    const studio = await openStudio(page);
    const kinds = kindGroup(studio);
    const angle = studio.locator('#gradient-angle');
    const css = studio.locator('.gradient-css');
    const preview = studio.locator('.gradient-preview');

    await kinds.getByRole('button', { name: 'Radial', exact: true }).click();
    await expect(css).toHaveText(
      'background-image: radial-gradient(circle at center, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%);',
    );
    await expect(angle).toBeDisabled();
    await expect(angle).toHaveAttribute('aria-valuetext', '135°');
    expect(
      await preview.evaluate((element) => getComputedStyle(element).backgroundImage),
    ).toContain('radial-gradient');

    await kinds.getByRole('button', { name: 'Conic', exact: true }).click();
    await expect(angle).toBeEnabled();
    await expect(css).toHaveText(
      'background-image: conic-gradient(from 135deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%);',
    );
    expect(
      await preview.evaluate((element) => getComputedStyle(element).backgroundImage),
    ).toContain('conic-gradient(from 135deg');

    await setNativeInputValue(angle, 180);
    await expect(angle).toHaveValue('180');
    await expect(angle).toHaveAttribute('aria-valuetext', '180°');
    await expect(css).toHaveText(
      'background-image: conic-gradient(from 180deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%);',
    );

    await kinds.getByRole('button', { name: 'Linear', exact: true }).click();
    await expect(css).toHaveText(
      'background-image: linear-gradient(180deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%);',
    );
    await setNativeInputValue(angle, 0);
    await expect(angle).toHaveAttribute('aria-valuetext', '0°');
    await expect(css).toContainText('linear-gradient(0deg,');
    await setNativeInputValue(angle, 359);
    await expect(angle).toHaveAttribute('aria-valuetext', '359°');
    await expect(css).toContainText('linear-gradient(359deg,');
  });

  test('adds and removes color stops within the 2–6 limits and resets', async ({ page }) => {
    const studio = await openStudio(page);
    const add = studio.getByRole('button', { name: 'Add color stop', exact: true });
    const rows = studio.locator('.gradient-stop-row');
    const css = studio.locator('.gradient-css');

    await expect(rows).toHaveCount(3);
    await add.click();
    await expect(rows).toHaveCount(4);
    await expect(rows.nth(3).locator('.gradient-stop-name')).toHaveText('Stop 4');
    await expect(studio.locator('#gradient-stop-position-3')).toHaveValue('25');
    await expect(studio.locator('#gradient-stop-position-3')).toHaveAttribute(
      'aria-valuetext',
      '25%',
    );
    expect((await css.textContent())?.match(/#[0-9A-F]{6} \d+%/g)).toHaveLength(4);
    expect(await css.textContent()).toContain('#FF9A8B 0%');

    await add.click();
    await add.click();
    await expect(rows).toHaveCount(6);
    await expect(add).toBeDisabled();
    expect((await css.textContent())?.match(/#[0-9A-F]{6} \d+%/g)).toHaveLength(6);

    await rows.first().locator('.gradient-remove-stop').click();
    await expect(rows).toHaveCount(5);
    await expect(add).toBeEnabled();
    await expect(studio.getByRole('button', { name: 'Remove stop 1', exact: true })).toBeVisible();

    for (let remaining = 5; remaining > 2; remaining -= 1) {
      await rows.first().locator('.gradient-remove-stop').click();
      await expect(rows).toHaveCount(remaining - 1);
    }
    await expect(rows).toHaveCount(2);
    await expect(rows.locator('.gradient-remove-stop').first()).toBeDisabled();
    await expect(rows.locator('.gradient-remove-stop').last()).toBeDisabled();
    await expect(add).toBeEnabled();
    expect((await css.textContent())?.match(/#[0-9A-F]{6} \d+%/g)).toHaveLength(2);

    await studio.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(rows).toHaveCount(3);
    await expect(css).toHaveText(DEFAULT_CSS);
    await expect(add).toBeEnabled();
    await expect(rows.locator('.gradient-remove-stop').first()).toBeEnabled();
    for (const preset of await studio.locator('.gradient-preset').all()) {
      await expect(preset).toHaveAttribute('aria-pressed', 'false');
    }
  });

  test('edits stop position and color through the custom color picker', async ({ page }) => {
    const studio = await openStudio(page);
    const css = studio.locator('.gradient-css');
    const preview = studio.locator('.gradient-preview');

    const position = studio.locator('#gradient-stop-position-1');
    await setNativeInputValue(position, 70);
    await expect(position).toHaveValue('70');
    await expect(position).toHaveAttribute('aria-valuetext', '70%');
    await expect(studio.locator('.gradient-stop-row').nth(1).locator('.kit-range-value')).toHaveText(
      '70%',
    );
    await expect(css).toContainText('#FF6A88 70%');

    const trigger = studio.getByRole('button', { name: 'Color — Stop 1', exact: true });
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const dialog = page.getByRole('dialog', { name: 'Choose a color' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Hex color').fill('#3A86FF');
    await expect(studio.locator('.gradient-stop-row').nth(0).locator('.gradient-stop-hex')).toHaveText(
      '#3A86FF',
    );
    await expect(css).toContainText('#3A86FF 0%');
    expect(
      await preview.evaluate((element) => getComputedStyle(element).backgroundImage),
    ).toContain('rgb(58, 134, 255)');
    await expect
      .poll(() =>
        trigger
          .locator('.picker-swatch')
          .evaluate((element) => getComputedStyle(element).backgroundColor),
      )
      .toBe('rgb(58, 134, 255)');
    for (const preset of await studio.locator('.gradient-preset').all()) {
      await expect(preset).toHaveAttribute('aria-pressed', 'false');
    }

    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await studio.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(studio.locator('.gradient-stop-row').nth(0).locator('.gradient-stop-hex')).toHaveText(
      '#FF9A8B',
    );
    await expect(css).toHaveText(DEFAULT_CSS);
  });

  test('applies presets with their kinds, angles, and stops, then restores the default', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const kinds = kindGroup(studio);
    const css = studio.locator('.gradient-css');
    const rows = studio.locator('.gradient-stop-row');
    const preset = (name: string) =>
      studio.getByRole('button', { name, exact: true });

    await preset('Ocean').click();
    await expect(preset('Ocean')).toHaveAttribute('aria-pressed', 'true');
    await expect(preset('Sunset')).toHaveAttribute('aria-pressed', 'false');
    await expect(css).toHaveText(
      'background-image: linear-gradient(135deg, #2E3192 0%, #1BFFFF 50%, #00C9FF 100%);',
    );
    await expect(rows).toHaveCount(3);
    await expect(studio.locator('#gradient-angle')).toHaveValue('135');

    await preset('Aurora').click();
    await expect(preset('Aurora')).toHaveAttribute('aria-pressed', 'true');
    await expect(preset('Ocean')).toHaveAttribute('aria-pressed', 'false');
    await expect(css).toHaveText(
      'background-image: linear-gradient(120deg, #00C9A7 0%, #4B6CB7 35%, #845EC2 70%, #FF6F91 100%);',
    );
    await expect(rows).toHaveCount(4);
    await expect(studio.locator('#gradient-angle')).toHaveValue('120');

    // A preset also restores the preset's gradient kind and exact stop list.
    await kinds.getByRole('button', { name: 'Radial', exact: true }).click();
    await expect(css).toContainText('radial-gradient(circle at center,');
    await preset('Peach').click();
    await expect(kinds.getByRole('button', { name: 'Linear', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(css).toHaveText(
      'background-image: linear-gradient(135deg, #FFD3A5 0%, #FD6585 100%);',
    );
    await expect(rows).toHaveCount(2);
    await expect(preset('Peach')).toHaveAttribute('aria-pressed', 'true');

    await preset('Midnight').click();
    await expect(css).toHaveText(
      'background-image: linear-gradient(135deg, #0F2027 0%, #203A43 50%, #2C5364 100%);',
    );

    await preset('Lime').click();
    await expect(css).toHaveText(
      'background-image: linear-gradient(135deg, #A8E063 0%, #56AB2F 100%);',
    );

    await preset('Sunset').click();
    await expect(css).toHaveText(
      'background-image: linear-gradient(135deg, #FF7E5F 0%, #FEB47B 50%, #FFD194 100%);',
    );
    await expect(preset('Sunset')).toHaveAttribute('aria-pressed', 'true');

    await studio.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(css).toHaveText(DEFAULT_CSS);
    await expect(rows).toHaveCount(3);
    await expect(studio.locator('#gradient-angle')).toHaveValue('135');
    await expect(kinds.getByRole('button', { name: 'Linear', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    for (const button of await studio.locator('.gradient-preset').all()) {
      await expect(button).toHaveAttribute('aria-pressed', 'false');
    }
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies the full CSS declaration with feedback that resets after edits', async ({
      page,
    }) => {
      const studio = await openStudio(page);
      const status = studio.locator('.kit-status');
      const copy = studio.getByRole('button', { name: 'Copy CSS', exact: true });

      await expect(status).toHaveText('');
      await copy.click();
      await expect(studio.locator('.gradient-copy')).toHaveClass(/is-copied/);
      await expect(studio.getByRole('button', { name: 'CSS copied', exact: true })).toBeVisible();
      await expect(status).toHaveText('CSS copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(DEFAULT_CSS);

      await expect(studio.getByRole('button', { name: 'Copy CSS', exact: true })).toBeVisible({
        timeout: 6000,
      });
      await expect(status).toHaveText('');

      await copy.click();
      await expect(status).toHaveText('CSS copied');
      await setNativeInputValue(studio.locator('#gradient-angle'), 180);
      await expect(status).toHaveText('');
      await expect(studio.locator('.gradient-copy')).not.toHaveClass(/is-copied/);
      await studio.getByRole('button', { name: 'Copy CSS', exact: true }).click();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(
          'background-image: linear-gradient(180deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%);',
        );
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      const studio = await openStudio(page);
      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await studio.getByRole('button', { name: 'Copy CSS', exact: true }).click();
      await expect(studio.locator('.kit-error-box[role="alert"]')).toContainText(
        'Couldn’t copy automatically. Select the value and copy it manually.',
      );
      await expect(studio.locator('.kit-status')).toHaveText('');
      await expect(studio.getByRole('button', { name: 'Copy CSS', exact: true })).toBeVisible();
      await expect(studio.locator('.gradient-css')).toHaveText(DEFAULT_CSS);
      await expect(studio.locator('.gradient-preview')).toBeVisible();
    });
  });

  test.describe('mobile layout', () => {
    for (const width of [390, 320]) {
      test(`fits at ${width}px with six stops and code`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const studio = await openStudio(page);
        await expectLayoutFits(page);

        const add = studio.getByRole('button', { name: 'Add color stop', exact: true });
        await add.click();
        await add.click();
        await add.click();
        await expect(studio.locator('.gradient-stop-row')).toHaveCount(6);
        await expect(add).toBeDisabled();
        await expectLayoutFits(page);

        await studio.getByRole('button', { name: 'Aurora', exact: true }).click();
        await setNativeInputValue(studio.locator('#gradient-angle'), 270);
        await expect(studio.locator('.gradient-css')).toContainText('linear-gradient(270deg,');
        await expectLayoutFits(page);
      });
    }
  });
});
