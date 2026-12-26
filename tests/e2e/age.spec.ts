import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { expectNoHorizontalOverflow, waitForIslandHydration } from './support';

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/age-calculator/');
  const studio = page.getByRole('region', { name: 'Age & Date Duration Calculator' });
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '#age-birth');
  return studio;
}

test.describe('Age & Date Duration Calculator', () => {
  test('starts empty, fills today for the age-at date, and calculates exact age', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText('Your date result will appear here');
    await expect(studio.locator('#age-birth')).toHaveValue('');
    await expect(studio.locator('#age-as-of')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await expect(studio.locator('.kit-notice')).toContainText('Month ends are clamped');

    await studio.locator('#age-birth').fill('1990-05-21');
    await studio.locator('#age-as-of').fill('2026-12-26');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();

    await expect(studio.locator('.age-result-value')).toHaveText('36 years, 7 months, 5 days');
    const rows = studio.locator('.kit-meta-row');
    await expect(rows.filter({ hasText: 'Total days' })).toContainText('13,368');
    await expect(rows.filter({ hasText: 'Total weeks' })).toContainText('1,909');
    await expect(rows.filter({ hasText: 'Total months' })).toContainText('439');
    await expect(studio.locator('.kit-status')).toHaveText('');
  });

  test('rejects invalid dates and future birth dates with specific errors', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#age-birth').fill('1990-02-30');
    await studio.locator('#age-as-of').fill('2026-12-26');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'Enter all dates as valid YYYY-MM-DD values, such as 1990-05-21.',
    );

    await studio.locator('#age-birth').fill('2030-01-01');
    await studio.locator('#age-as-of').fill('2026-12-26');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'The date of birth must not be after the age-at date.',
    );

    await studio.locator('#age-birth').fill('2020-01-01');
    await expect(studio.getByRole('alert')).toHaveCount(0);
  });

  test('calculates calendar differences across leap day and enforces date order', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Date difference', exact: true }).click();
    await expect(studio.locator('#age-start')).toBeVisible();

    await studio.locator('#age-start').fill('2024-02-28');
    await studio.locator('#age-end').fill('2024-03-01');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.locator('.age-result-value')).toHaveText('0 years, 0 months, 2 days');
    await expect(studio.locator('.kit-meta-row').filter({ hasText: 'Total days' })).toContainText(
      '2',
    );

    await studio.locator('#age-start').fill('2024-03-01');
    await studio.locator('#age-end').fill('2024-02-28');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'The end date must be on or after the start date.',
    );
  });

  test('adds and subtracts with month-end clamping and validates offsets', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Add or subtract', exact: true }).click();
    await expect(studio.locator('#age-base')).toBeVisible();

    await studio.locator('#age-base').fill('2024-01-31');
    await studio.locator('#age-years').fill('0');
    await studio.locator('#age-months').fill('1');
    await studio.locator('#age-days').fill('0');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.locator('.age-result-value')).toHaveText('February 29, 2024');
    await expect(studio.locator('.kit-result-meta')).toHaveText('2024-02-29');
    await expect(studio.locator('.kit-meta-row').filter({ hasText: 'Day of week' })).toContainText(
      'Thursday',
    );

    await studio.locator('#age-base').fill('2024-01-01');
    await studio.locator('#age-months').fill('0');
    await studio.locator('#age-days').fill('1');
    await studio.getByRole('button', { name: 'Subtract', exact: true }).click();
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.locator('.age-result-value')).toHaveText('December 31, 2023');
    await expect(studio.locator('.kit-result-meta')).toHaveText('2023-12-31');

    await studio.locator('#age-days').fill('1.5');
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'Enter whole-number offsets of zero or more for years, months, and days.',
    );
  });

  test('picks dates with the custom calendar instead of a native date input', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('input[type="date"]')).toHaveCount(0);
    await expect(studio.locator('select')).toHaveCount(0);

    await studio.getByRole('button', { name: 'Pick date — Date of birth', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Choose date and time' });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('button', { name: 'Today', exact: true }).click();
    await dialog.getByRole('button', { name: 'Done', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    const picked = await studio.locator('#age-birth').inputValue();
    expect(picked).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    await studio.locator('#age-as-of').fill(picked);
    await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
    await expect(studio.locator('.age-result-value')).toContainText('0 years, 0 months, 0 days');
  });

  test.describe('clipboard', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies the calculated result and recovers from clipboard failure', async ({ page }) => {
      const studio = await openStudio(page);
      await studio.locator('#age-birth').fill('1990-05-21');
      await studio.locator('#age-as-of').fill('2026-12-26');
      await studio.getByRole('button', { name: 'Calculate', exact: true }).click();
      await studio.getByRole('button', { name: 'Copy', exact: true }).click();
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe('36 years, 7 months, 5 days');
      await expect(studio.locator('.kit-status')).toHaveText('Copied');

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await studio.getByRole('button', { name: 'Copy', exact: true }).click();
      await expect(studio.getByRole('alert')).toContainText('Couldn’t copy automatically');
    });
  });

  test('fits 320px and keeps RTL layout logical', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    const studio = await openStudio(page);
    await expectNoHorizontalOverflow(page);
    await studio.getByRole('button', { name: 'Add or subtract', exact: true }).click();
    await expectNoHorizontalOverflow(page);

    await page.goto('/ar/tools/age-calculator/');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
    await expect(page.locator('.age-studio')).toBeVisible();
    await expectNoHorizontalOverflow(page);
  });
});
