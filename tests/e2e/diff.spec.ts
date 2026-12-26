import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clickAndDownload, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Text Diff Checker' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/text-diff/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.diff-studio');
  return studio;
}

test.describe('Text Diff Checker', () => {
  test('starts empty with line mode and visible local-processing notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#diff-before')).toHaveValue('');
    await expect(studio.locator('#diff-after')).toHaveValue('');
    const modes = studio.getByRole('group', { name: 'Compare by' });
    await expect(modes.getByRole('button', { name: 'Lines', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(modes.getByRole('button', { name: 'Words', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(studio.locator('.kit-empty-title')).toHaveText('Your comparison will appear here');
    await expect(studio.getByRole('button', { name: 'Compare texts', exact: true })).toBeEnabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'Both texts are compared entirely in your browser.',
    );
  });

  test('compares lines, renders semantic additions/deletions, downloads a real report, and detects identical text', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const before = studio.locator('#diff-before');
    const after = studio.locator('#diff-after');
    const compare = studio.getByRole('button', { name: 'Compare texts', exact: true });
    await before.fill('alpha\nbeta\ngamma');
    await after.fill('alpha\nBETA\ngamma\ndelta');
    await compare.click();
    await expect(studio.locator('.diff-stat.is-added')).toHaveText('+ 2 added');
    await expect(studio.locator('.diff-stat.is-removed')).toHaveText('− 1 removed');
    await expect(studio.locator('.diff-stat.is-unchanged')).toHaveText('= 2 unchanged');
    await expect(studio.locator('.diff-line.is-equal')).toHaveCount(2);
    await expect(studio.locator('.diff-line.is-delete')).toContainText('beta');
    await expect(studio.locator('.diff-line.is-insert')).toHaveCount(2);
    await expect(studio.locator('.diff-line.is-insert').nth(0)).toContainText('BETA');
    await expect(studio.locator('.diff-line.is-insert').nth(1)).toContainText('delta');
    await expect(studio.locator('.diff-line.is-delete del')).toHaveText('beta');
    await expect(studio.locator('.diff-line.is-insert ins').first()).toHaveText('BETA');
    await expect(studio.locator('.diff-legend')).toContainText('Added');
    await expect(studio.locator('.diff-legend')).toContainText('Removed');

    const report = '  alpha\n- beta\n+ BETA\n  gamma\n+ delta';
    const downloaded = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download report', exact: true }).click(),
    );
    expect(downloaded.filename).toBe('diff-report.txt');
    expect(downloaded.bytes.toString('utf8')).toBe(`${report}\n`);

    await after.fill('alpha\nbeta\ngamma');
    await expect(studio.locator('.diff-line')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await compare.click();
    await expect(studio.locator('.kit-valid-title')).toHaveText('No differences found');
    await expect(studio.locator('.diff-lines')).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Download report', exact: true })).toHaveCount(0);
  });

  test('highlights word changes, swaps texts, clears both, and reports diff limits', async ({ page }) => {
    const studio = await openStudio(page);
    const before = studio.locator('#diff-before');
    const after = studio.locator('#diff-after');
    const modes = studio.getByRole('group', { name: 'Compare by' });
    const compare = studio.getByRole('button', { name: 'Compare texts', exact: true });
    await modes.getByRole('button', { name: 'Words', exact: true }).click();
    await before.fill('The cat sat.');
    await after.fill('The dog sat.');
    await compare.click();
    await expect(studio.locator('.diff-inline del')).toHaveText('cat');
    await expect(studio.locator('.diff-inline ins')).toHaveText('dog');
    await expect(studio.locator('.diff-stat.is-added')).toHaveText('+ 1 added');
    await expect(studio.locator('.diff-stat.is-removed')).toHaveText('− 1 removed');
    await expect(studio.locator('.diff-stat.is-unchanged')).toHaveText('= 5 unchanged');
    await expect(studio.locator('.diff-inline')).toContainText('The ');
    await expect(studio.locator('.diff-inline')).toContainText(' sat.');

    await studio.getByRole('button', { name: 'Swap texts', exact: true }).click();
    await expect(before).toHaveValue('The dog sat.');
    await expect(after).toHaveValue('The cat sat.');
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await studio.getByRole('button', { name: 'Clear both', exact: true }).click();
    await expect(before).toHaveValue('');
    await expect(after).toHaveValue('');

    await modes.getByRole('button', { name: 'Lines', exact: true }).click();
    const tooManyLines = Array.from({ length: 2001 }, (_, index) => `line ${index}`).join('\n');
    await before.fill(tooManyLines);
    await after.fill('short');
    await compare.click();
    await expect(studio.getByRole('alert')).toContainText('more than 2,000 units');
    await expect(studio.locator('.diff-lines')).toHaveCount(0);

    await before.fill('a'.repeat(200_001));
    await after.fill('a');
    await compare.click();
    await expect(studio.getByRole('alert')).toContainText('larger than 200,000 characters');
  });
});

test.describe('Diff copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the plain-text report exactly', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#diff-before').fill('old');
    await studio.locator('#diff-after').fill('new');
    await studio.getByRole('button', { name: 'Compare texts', exact: true }).click();
    await studio.getByRole('button', { name: 'Copy report', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Report copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Report copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('- old\n+ new');
  });
});
