import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Unit Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/unit-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.unit-studio #unit-value');
  return studio;
}

async function chooseOption(
  page: Page,
  studio: Locator,
  combobox: 'Category' | 'From' | 'To',
  option: string,
): Promise<void> {
  await studio.getByRole('combobox', { name: combobox, exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

function combobox(studio: Locator, name: 'Category' | 'From' | 'To'): Locator {
  return studio.getByRole('combobox', { name, exact: true });
}

test.describe('Unit Converter', () => {
  test('starts empty with length defaults, custom comboboxes, and visible notice', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#unit-value')).toHaveValue('');
    await expect(studio.locator('#unit-value')).toHaveAttribute('placeholder', '1');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted value will appear here',
    );
    await expect(studio.locator('.unit-result-value')).toHaveCount(0);

    await expect(combobox(studio, 'Category')).toHaveText('Length');
    await expect(combobox(studio, 'From')).toHaveText('m');
    await expect(combobox(studio, 'To')).toHaveText('ft');
    await expect(studio.getByRole('button', { name: 'Swap units', exact: true })).toBeVisible();
    await expect(studio.locator('.unit-formula-note')).toContainText('powers of 1024');
    await expect(studio.locator('select')).toHaveCount(0);
    await expect(studio.locator('input[type="color"], input[type="date"]')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Conversions happen instantly in your browser.',
    );
  });

  test('converts length, temperature, and data live, swaps units, and resets on category change', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#unit-value');
    const result = studio.locator('.unit-result-value');
    const swap = studio.getByRole('button', { name: 'Swap units', exact: true });

    await input.fill('1');
    await expect(result).toHaveText('3.28083989501 ft');
    await expect(studio.locator('.unit-result-equation')).toContainText('1 m');
    await expect(studio.locator('.unit-result-equation')).toContainText('3.28083989501 ft');

    await swap.click();
    await expect(combobox(studio, 'From')).toHaveText('ft');
    await expect(combobox(studio, 'To')).toHaveText('m');
    await expect(result).toHaveText('0.3048 m');

    await chooseOption(page, studio, 'Category', 'Temperature');
    await expect(combobox(studio, 'Category')).toHaveText('Temperature');
    await expect(combobox(studio, 'From')).toHaveText('°C');
    await expect(combobox(studio, 'To')).toHaveText('°F');
    await expect(result).toHaveText('33.8 °F');

    await input.fill('0');
    await expect(result).toHaveText('32 °F');
    await input.fill('-40');
    await expect(result).toHaveText('-40 °F');

    await chooseOption(page, studio, 'Category', 'Data');
    await expect(combobox(studio, 'From')).toHaveText('MB');
    await expect(combobox(studio, 'To')).toHaveText('MiB');
    await input.fill('1');
    await expect(result).toHaveText('0.953674316406 MiB');

    await chooseOption(page, studio, 'From', 'GB');
    await expect(result).toHaveText('953.674316406 MiB');
    await chooseOption(page, studio, 'To', 'GiB');
    await expect(result).toHaveText('0.931322574615 GiB');

    await chooseOption(page, studio, 'From', 'GiB');
    await chooseOption(page, studio, 'To', 'MB');
    await expect(result).toHaveText('1,073.741824 MB');
  });

  test('shows an invalid-value alert for unparseable or non-finite values and recovers', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#unit-value');

    await input.fill('abc');
    await expect(studio.getByRole('alert')).toHaveText(
      'Enter a valid finite number to convert.',
    );
    await expect(studio.locator('.unit-result-value')).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('Infinity');
    await expect(studio.getByRole('alert')).toHaveText(
      'Enter a valid finite number to convert.',
    );
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('   ');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted value will appear here',
    );
    await expect(input).toHaveAttribute('aria-invalid', 'false');

    await input.fill('2');
    await expect(studio.locator('.unit-result-value')).toHaveText('6.56167979003 ft');
    await expect(studio.getByRole('alert')).toHaveCount(0);
  });
});

test.describe('Unit copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the formatted result with its symbol and resets feedback on edits', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#unit-value');

    await input.fill('1');
    await expect(studio.locator('.unit-result-value')).toHaveText('3.28083989501 ft');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('3.28083989501 ft');

    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(studio.getByRole('status')).toHaveText('');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await input.fill('2');
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('');
    await expect(studio.locator('.unit-result-value')).toHaveText('6.56167979003 ft');
  });

  test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#unit-value').fill('1');
    await expect(studio.locator('.unit-result-value')).toHaveText('3.28083989501 ft');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
      Document.prototype.execCommand = () => false;
    });
    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t copy automatically. Select the value and copy it manually.',
    );
    await expect(studio.locator('.unit-result-value')).toHaveText('3.28083989501 ft');
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  });
});
