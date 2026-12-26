import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

async function openColor(page: Page): Promise<Locator> {
  await page.goto('/tools/color-converter/');
  const studio = page.getByRole('region', { name: 'Color Converter' });
  await waitForIslandHydration(page, '.color-studio .kit-output-row button');
  return studio;
}

async function openColorDialog(page: Page): Promise<Locator> {
  await page.locator('#color-picker').click();
  const dialog = page.getByRole('dialog', { name: 'Choose a color' });
  await expect(dialog).toBeVisible();
  return dialog;
}

test.describe('Custom ColorPicker', () => {
  test('supports pointer and keyboard SV/hue controls, presets, hex validation, focus trap, and dismissal', async ({
    page,
  }) => {
    const studio = await openColor(page);
    const input = studio.locator('#color-input');
    const trigger = studio.locator('#color-picker');
    await expect(studio.locator('input[type="color"]')).toHaveCount(0);
    const dialog = await openColorDialog(page);
    await expect(dialog).toBeFocused();
    await expect(dialog.locator('.picker-swatch')).toHaveCount(0);
    await expect(dialog.getByRole('button', { name: 'Close', exact: true })).toBeVisible();

    const sv = dialog.getByRole('slider', { name: 'Saturation and brightness' });
    const hue = dialog.getByRole('slider', { name: 'Hue' });
    await expect(sv).toHaveAttribute('aria-valuetext', 'Saturation 65%, brightness 91%');
    await expect(hue).toHaveAttribute('aria-valuetext', '12 degrees');

    await sv.focus();
    await expect(sv).toBeFocused();
    const initial = await input.inputValue();
    await page.keyboard.press('ArrowLeft');
    await expect(input).not.toHaveValue(initial);
    const afterKey = await input.inputValue();
    const box = (await sv.boundingBox())!;
    await sv.click({ position: { x: Math.round(box.width * 0.9), y: Math.round(box.height * 0.08) } });
    await expect(input).not.toHaveValue(afterKey);
    const afterPointer = await input.inputValue();
    expect(afterPointer).toMatch(/^#[0-9A-F]{6}$/);

    await hue.focus();
    await page.keyboard.press('ArrowRight');
    await expect(input).not.toHaveValue(afterPointer);
    const hueBox = (await hue.boundingBox())!;
    await hue.click({ position: { x: Math.round(hueBox.width * 0.34), y: Math.round(hueBox.height / 2) } });
    const greenish = await input.inputValue();
    const [r, g, b] = [1, 3, 5].map((index) => Number.parseInt(greenish.slice(index, index + 2), 16));
    expect(g!).toBeGreaterThan(r!);
    expect(g!).toBeGreaterThan(b!);

    await dialog.getByRole('button', { name: '#0B6B58', exact: true }).click();
    await expect(input).toHaveValue('#0B6B58');
    await expect(studio.locator('.kit-output-row').filter({ hasText: 'RGB' }).locator('.kit-format-value')).toHaveText(
      'rgb(11, 107, 88)',
    );

    const hexInput = dialog.getByLabel('Hex color', { exact: true });
    await hexInput.fill('not-a-color');
    await expect(dialog.getByRole('alert')).toHaveText('Enter a 3- or 6-digit hex color.');
    await hexInput.blur();
    await expect(dialog.getByRole('alert')).toHaveCount(0);
    await expect(hexInput).toHaveValue('#0B6B58');
    await hexInput.fill('abc');
    await expect(input).toHaveValue('#AABBCC');
    await hexInput.blur();
    await expect(hexInput).toHaveValue('#AABBCC');

    // Focus trap keeps Tab inside the modal.
    await page.keyboard.press('Tab');
    const focusInside = await dialog.evaluate((element) => element.contains(document.activeElement));
    expect(focusInside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('.picker-overlay')).toHaveCount(0);

    const reopened = await openColorDialog(page);
    await page.locator('.picker-overlay').click({ position: { x: 4, y: 4 } });
    await expect(reopened).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('renders a warm-glass dialog with no native color control on QR foreground/background', async ({
    page,
  }) => {
    await page.goto('/tools/qr-code/');
    const studio = page.getByRole('region', { name: 'QR code builder' });
    await waitForIslandHydration(page, '.qr-studio');
    await expect(studio.locator('input[type="color"]')).toHaveCount(0);
    await studio.locator('#qr-color-background').click();
    const dialog = page.getByRole('dialog', { name: 'Choose a color' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.color-sv')).toBeVisible();
    await expect(dialog.locator('.color-hue')).toBeVisible();
    await expect(dialog.locator('.color-preset')).toHaveCount(12);
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});

test.describe('Custom SelectControl', () => {
  test('supports keyboard selection, Escape, outside click, and styled options without a native select', async ({
    page,
  }) => {
    await page.goto('/tools/password-generator/');
    const studio = page.getByRole('region', { name: 'Password Generator' });
    await waitForIslandHydration(page, '.password-studio .kit-action');
    await studio
      .getByRole('group', { name: 'What do you want to generate?' })
      .getByRole('button', { name: 'Passphrase', exact: true })
      .click();
    await expect(studio.locator('select')).toHaveCount(0);
    const trigger = studio.locator('#password-separator');
    await expect(trigger).toHaveRole('combobox');
    await expect(trigger).toHaveText('Hyphen (-)');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    const secret = await studio.locator('.kit-secret-value').innerText();
    await trigger.click();
    await studio.getByRole('option', { name: 'Hyphen (-)', exact: true }).click();
    await expect(studio.locator('.kit-secret-value')).toHaveText(secret);
    await expect(trigger).toBeFocused();

    await trigger.focus();
    await page.keyboard.press('ArrowDown');
    const listbox = studio.getByRole('listbox');
    await expect(listbox).toBeVisible();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect(listbox.getByRole('option')).toHaveCount(4);
    await page.keyboard.press('ArrowDown');
    const activeOption = studio.locator('.select-option.is-active');
    await expect(activeOption).toContainText('Dot (.)');
    const activeId = await trigger.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    await expect(studio.locator(`[id="${activeId}"]`)).toContainText('Dot (.)');
    await page.keyboard.press('Enter');
    await expect(trigger).toHaveText('Dot (.)');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();
    await expect(listbox).toHaveCount(0);

    await trigger.click();
    await studio.getByRole('option', { name: 'Space', exact: true }).click();
    await expect(trigger).toHaveText('Space');
    await trigger.click();
    await page.keyboard.press('Escape');
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(studio.getByRole('listbox')).toBeVisible();
    await studio.getByRole('heading', { name: 'Generated passphrase' }).click();
    await expect(studio.getByRole('listbox')).toHaveCount(0);
  });

  test('all tool pages expose zero native color/date/time/select popup controls', async ({ page }) => {
    for (const path of [
      '/tools/qr-code/',
      '/tools/compress-image/',
      '/tools/color-converter/',
      '/tools/password-generator/',
      '/tools/json-formatter/',
      '/tools/unix-timestamp-converter/',
    ]) {
      await page.goto(path);
      await expect(page.locator('main')).toBeVisible();
      await expect(
        page.locator(
          'input[type="color"], input[type="date"], input[type="time"], input[type="datetime-local"], input[type="month"], input[type="week"], select',
        ),
        path,
      ).toHaveCount(0);
    }
  });
});
