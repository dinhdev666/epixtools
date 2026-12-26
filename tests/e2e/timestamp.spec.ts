import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Unix Timestamp Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/unix-timestamp-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.timestamp-studio');
  return studio;
}

function resultRow(studio: Locator, label: string): Locator {
  return studio.locator('.timestamp-row').filter({ hasText: label }).locator('dd');
}

test.describe('Unix Timestamp Converter', () => {
  test.use({ timezoneId: 'Asia/Ho_Chi_Minh' });

  test('starts empty with Auto units, custom picker only, and visible notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted date will appear here',
    );
    await expect(studio.locator('#timestamp-input')).toHaveValue('');
    const units = studio.getByRole('group', { name: 'Timestamp unit' });
    for (const name of ['Auto', 'Seconds', 'Milliseconds']) {
      await expect(units.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(units.getByRole('button', { name: 'Auto', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.getByRole('button', { name: 'Pick date & time', exact: true })).toBeVisible();
    await expect(studio.locator('input[type="datetime-local"], input[type="date"], input[type="time"]')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText('Timestamps are converted on this device');
  });

  test('converts seconds, milliseconds, decimals, negatives, and reports specific errors', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#timestamp-input');
    const units = studio.getByRole('group', { name: 'Timestamp unit' });
    const convert = studio.getByRole('button', { name: 'Convert timestamp', exact: true });

    await input.fill('1700000000');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('2023-11-14T22:13:20.000Z');
    await expect(resultRow(studio, 'UTC date and time')).toHaveText('2023-11-14 22:13:20');
    await expect(resultRow(studio, 'Local date and time')).toHaveText('2023-11-15 05:13:20');
    await expect(resultRow(studio, 'Day of week')).toHaveText('Wednesday');
    await expect(resultRow(studio, 'Unix seconds')).toHaveText('1700000000');
    await expect(resultRow(studio, 'Unix milliseconds')).toHaveText('1700000000000');

    await input.fill('1700000000.125');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('2023-11-14T22:13:20.125Z');
    await expect(resultRow(studio, 'Unix milliseconds')).toHaveText('1700000000125');

    await input.fill('1700000000123');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('2023-11-14T22:13:20.123Z');

    await input.fill('-1');
    await units.getByRole('button', { name: 'Seconds', exact: true }).click();
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('1969-12-31T23:59:59.000Z');
    await expect(resultRow(studio, 'Unix seconds')).toHaveText('-1');
    await expect(resultRow(studio, 'Unix milliseconds')).toHaveText('-1000');

    await input.fill('');
    await convert.click();
    await expect(studio.getByRole('alert')).toHaveText('Enter a Unix timestamp first.');
    await expect(studio.locator('.timestamp-row')).toHaveCount(0);

    await input.fill('abc');
    await convert.click();
    await expect(studio.getByRole('alert')).toContainText('Enter a valid number');

    await input.fill('8640000000001');
    await convert.click();
    await expect(studio.getByRole('alert')).toHaveText(
      'That timestamp is outside the supported date range.',
    );
  });

  test('uses current time and keeps the picker value in sync', async ({ page }) => {
    const studio = await openStudio(page);
    const before = Date.now();
    await studio.getByRole('button', { name: 'Use current time', exact: true }).click();
    const after = Date.now();
    const ms = Number(await resultRow(studio, 'Unix milliseconds').innerText());
    expect(ms).toBeGreaterThanOrEqual(before);
    expect(ms).toBeLessThanOrEqual(after);
    await expect(studio.locator('#timestamp-input')).toHaveValue(String(ms));
    await expect(studio.getByRole('button', { name: /Pick date & time/ })).toBeVisible();
  });

  test('selects date and time in a custom calendar dialog in local and UTC modes', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#timestamp-input').fill('1700000000');
    await studio.getByRole('button', { name: 'Convert timestamp', exact: true }).click();
    await expect(resultRow(studio, 'Local date and time')).toHaveText('2023-11-15 05:13:20');

    await studio.getByRole('button', { name: 'Pick date & time', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose date and time' });
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('.calendar-month')).toHaveText('November 2023');
    await expect(dialog.locator('.calendar-day.is-selected')).toHaveText('15');
    await expect(dialog.locator('.calendar-day.is-selected')).toHaveAttribute('aria-pressed', 'true');

    await dialog.getByRole('button', { name: 'Next month', exact: true }).click();
    await expect(dialog.locator('.calendar-month')).toHaveText('December 2023');
    await dialog.getByRole('button', { name: 'Previous month', exact: true }).click();
    await expect(dialog.locator('.calendar-month')).toHaveText('November 2023');
    await dialog.getByRole('button', { name: 'Previous year', exact: true }).click();
    await expect(dialog.locator('.calendar-month')).toHaveText('November 2022');
    await dialog.getByRole('button', { name: 'Next year', exact: true }).click();
    await expect(dialog.locator('.calendar-month')).toHaveText('November 2023');

    await dialog.getByRole('button', { name: 'Monday, November 20, 2023', exact: true }).click();
    await dialog.getByLabel('Hour', { exact: true }).fill('09');
    await dialog.getByLabel('Minute', { exact: true }).fill('30');
    await dialog.getByLabel('Second', { exact: true }).fill('45');
    const localExpected = Date.UTC(2023, 10, 20, 2, 30, 45);
    await expect(studio.locator('#timestamp-input')).toHaveValue(String(localExpected));
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('2023-11-20T02:30:45.000Z');
    await expect(resultRow(studio, 'Local date and time')).toHaveText('2023-11-20 09:30:45');
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Pick date & time', exact: true })).toBeFocused();

    await studio.getByRole('button', { name: 'UTC date and time', exact: true }).click();
    await studio.getByRole('button', { name: /Pick date & time/ }).click();
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel('Hour', { exact: true })).toHaveValue('02');
    await dialog.getByRole('button', { name: 'Tuesday, November 21, 2023', exact: true }).click();
    await dialog.getByLabel('Hour', { exact: true }).fill('00');
    await dialog.getByLabel('Minute', { exact: true }).fill('00');
    await dialog.getByLabel('Second', { exact: true }).fill('00');
    const utcExpected = Date.UTC(2023, 10, 21, 0, 0, 0);
    await expect(studio.locator('#timestamp-input')).toHaveValue(String(utcExpected));
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('2023-11-21T00:00:00.000Z');
    await expect(resultRow(studio, 'Local date and time')).toHaveText('2023-11-21 07:00:00');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('handles BCE, minimum, and maximum dates without crashing the custom picker', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#timestamp-input');
    const units = studio.getByRole('group', { name: 'Timestamp unit' });
    const convert = studio.getByRole('button', { name: 'Convert timestamp', exact: true });
    await units.getByRole('button', { name: 'Seconds', exact: true }).click();

    await input.fill('-62167219200');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('0000-01-01T00:00:00.000Z');
    await expect(resultRow(studio, 'UTC date and time')).toHaveText('0000-01-01 00:00:00');
    await studio.getByRole('button', { name: 'UTC date and time', exact: true }).click();
    await studio.getByRole('button', { name: 'Pick date & time', exact: true }).click();
    let dialog = page.getByRole('dialog', { name: 'Choose date and time' });
    await expect(dialog.locator('.calendar-month')).toHaveText('January 1 BC');
    await expect(dialog.locator('.calendar-day.is-selected')).toHaveText('1');
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);

    await input.fill('-8640000000000');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('-271821-04-20T00:00:00.000Z');
    await expect(resultRow(studio, 'UTC date and time')).toHaveText('-271821-04-20 00:00:00');
    await studio.getByRole('button', { name: 'Pick date & time', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Choose date and time' });
    await expect(dialog.locator('.calendar-month')).toHaveText('April 271822 BC');
    await expect(dialog.getByRole('button', { name: 'Previous month', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Previous year', exact: true })).toBeDisabled();
    await expect(dialog.locator('.calendar-day[aria-label="-271821-04-19"]')).toBeDisabled();
    await expect(dialog.locator('.calendar-day.is-selected')).toHaveText('20');
    await page.keyboard.press('Escape');

    await input.fill('8640000000000');
    await convert.click();
    await expect(resultRow(studio, 'ISO 8601 (UTC)')).toHaveText('+275760-09-13T00:00:00.000Z');
    await expect(resultRow(studio, 'UTC date and time')).toHaveText('275760-09-13 00:00:00');
    await studio.getByRole('button', { name: 'Pick date & time', exact: true }).click();
    dialog = page.getByRole('dialog', { name: 'Choose date and time' });
    await expect(dialog.locator('.calendar-month')).toHaveText('September 275760');
    await expect(dialog.getByRole('button', { name: 'Next month', exact: true })).toBeDisabled();
    await expect(dialog.getByRole('button', { name: 'Next year', exact: true })).toBeDisabled();
    await expect(dialog.locator('.calendar-day.is-selected')).toHaveText('13');
    await expect(dialog.locator('.calendar-day[aria-label="275760-09-14"]')).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });
});

test.describe('Timestamp copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies each converted value with feedback', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#timestamp-input').fill('1700000000');
    await studio.getByRole('button', { name: 'Convert timestamp', exact: true }).click();
    await studio.getByRole('button', { name: 'Copy ISO 8601 (UTC)', exact: true }).click();
    await expect(studio.getByRole('status')).toHaveText('Value copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('2023-11-14T22:13:20.000Z');
    await studio.getByRole('button', { name: 'Copy Unix milliseconds', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('1700000000000');
  });
});
