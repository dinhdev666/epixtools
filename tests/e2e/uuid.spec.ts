import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clickAndDownload, setNativeInputValue, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'UUID Generator' });
const V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const V7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/uuid-generator/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.uuid-studio .kit-action');
  return studio;
}

async function lines(studio: Locator): Promise<string[]> {
  return (await studio.locator('#uuid-output').inputValue()).split('\n');
}

test.describe('UUID Generator', () => {
  test('starts empty with v4 defaults, count, case control, and notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText('Your UUIDs will appear here');
    const versions = studio.getByRole('group', { name: 'UUID version' });
    await expect(versions.getByRole('button', { name: 'UUID v4 (random)', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#uuid-count')).toHaveValue('10');
    await expect(studio.locator('.kit-range-value')).toHaveText('10 UUIDs');
    await expect(studio.getByRole('checkbox', { name: 'Use uppercase letters', exact: true })).not.toBeChecked();
    await expect(studio.getByRole('button', { name: 'Generate UUIDs', exact: true })).toBeEnabled();
    await expect(studio.locator('.kit-notice')).toContainText('UUIDs are identifiers, not secrets.');
  });

  test('generates v4 batches, respects count/uppercase, downloads real text, and switches to v7', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Generate UUIDs', exact: true }).click();
    const initial = await lines(studio);
    expect(initial).toHaveLength(10);
    for (const uuid of initial) expect(uuid).toMatch(V4_RE);
    await expect(studio.locator('.kit-result-meta')).toHaveText('10 × UUID v4');
    await expect(studio.getByRole('status')).toHaveText('10 × UUID v4');

    const downloaded = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .txt', exact: true }).click(),
    );
    expect(downloaded.filename).toBe('uuid-v4.txt');
    expect(downloaded.bytes.toString('utf8')).toBe(`${initial.join('\n')}\n`);

    await studio.getByRole('checkbox', { name: 'Use uppercase letters', exact: true }).check();
    await expect(studio.locator('#uuid-output')).toHaveCount(0);
    await setNativeInputValue(studio.locator('#uuid-count'), 25);
    await expect(studio.locator('.kit-range-value')).toHaveText('25 UUIDs');
    await studio.getByRole('button', { name: 'Generate UUIDs', exact: true }).click();
    const upper = await lines(studio);
    expect(upper).toHaveLength(25);
    expect(new Set(upper).size).toBe(25);
    for (const uuid of upper) {
      expect(uuid).toMatch(/^[0-9A-F]{8}-[0-9A-F]{4}-4[0-9A-F]{3}-[89AB][0-9A-F]{3}-[0-9A-F]{12}$/);
    }
    await expect(studio.getByRole('button', { name: 'Generate new', exact: true })).toBeVisible();

    const versions = studio.getByRole('group', { name: 'UUID version' });
    await versions.getByRole('button', { name: 'UUID v7 (time-ordered)', exact: true }).click();
    await expect(studio.locator('#uuid-output')).toHaveCount(0);
    await studio.getByRole('checkbox', { name: 'Use uppercase letters', exact: true }).uncheck();
    const before = Date.now();
    await studio.getByRole('button', { name: 'Generate UUIDs', exact: true }).click();
    const v7 = await lines(studio);
    expect(v7).toHaveLength(25);
    const after = Date.now();
    for (const uuid of v7) {
      expect(uuid).toMatch(V7_RE);
      const timestamp = Number.parseInt(`${uuid.slice(0, 8)}${uuid.slice(9, 13)}`, 16);
      expect(timestamp).toBeGreaterThanOrEqual(before);
      expect(timestamp).toBeLessThanOrEqual(after);
    }
    await expect(studio.locator('.kit-result-meta')).toHaveText('25 × UUID v7');
  });
});

test.describe('UUID copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the whole list and clears copy feedback when options change', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Generate UUIDs', exact: true }).click();
    const value = await studio.locator('#uuid-output').inputValue();
    await studio.getByRole('button', { name: 'Copy all', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'UUIDs copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('UUIDs copied');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(value);

    await studio.getByRole('checkbox', { name: 'Use uppercase letters', exact: true }).check();
    await expect(studio.locator('#uuid-output')).toHaveCount(0);
    await expect(studio.getByRole('status')).toHaveText('');
  });
});
