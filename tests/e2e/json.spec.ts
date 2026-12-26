import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clickAndDownload, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'JSON Formatter & Validator' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/json-formatter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.json-studio .kit-action');
  return studio;
}

const SOURCE = '{"b":1,"a":[true,null]}';
const PRETTY = '{\n  "b": 1,\n  "a": [\n    true,\n    null\n  ]\n}';

test.describe('JSON Formatter & Validator', () => {
  test('starts empty with format controls and an honest local-processing notice', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#json-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toHaveAccessibleName('JSON input');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your JSON result will appear here',
    );
    const modes = studio.getByRole('group', { name: 'Action' });
    await expect(modes.getByRole('button', { name: 'Format', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#json-indent')).toHaveText('2 spaces');
    await expect(studio.getByRole('button', { name: 'Format JSON', exact: true })).toBeEnabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'Formatting and validation happen entirely in your browser.',
    );
  });

  test('formats with 2/4 spaces, minifies, and downloads real JSON bytes', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#json-input');
    const modes = studio.getByRole('group', { name: 'Action' });
    await input.fill(SOURCE);
    await studio.getByRole('button', { name: 'Format JSON', exact: true }).click();
    const output = studio.locator('#json-output');
    await expect(output).toHaveValue(PRETTY);
    await expect(studio.locator('.kit-result-meta')).toContainText('7 lines');
    await expect(studio.getByRole('status')).toContainText('7 lines');
    const formatted = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .json', exact: true }).click(),
    );
    expect(formatted.filename).toBe('formatted.json');
    expect(formatted.bytes.toString('utf8')).toBe(PRETTY);
    expect(JSON.parse(formatted.bytes.toString('utf8'))).toEqual(JSON.parse(SOURCE));

    await modes.getByRole('button', { name: 'Minify', exact: true }).click();
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(input).toHaveValue(SOURCE);
    await studio.getByRole('button', { name: 'Minify JSON', exact: true }).click();
    await expect(output).toHaveValue(SOURCE);
    await expect(studio.locator('.kit-result-meta')).toContainText('1 lines');
    const minified = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .json', exact: true }).click(),
    );
    expect(minified.filename).toBe('minified.json');
    expect(minified.bytes.toString('utf8')).toBe(SOURCE);

    await modes.getByRole('button', { name: 'Format', exact: true }).click();
    await expect(output).toHaveCount(0);
    await studio.locator('#json-indent').click();
    await studio.getByRole('option', { name: '4 spaces', exact: true }).click();
    await studio.getByRole('button', { name: 'Format JSON', exact: true }).click();
    await expect(output).toHaveValue(
      '{\n    "b": 1,\n    "a": [\n        true,\n        null\n    ]\n}',
    );
  });

  test('validates valid JSON and reports empty, deep, and precise syntax errors', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#json-input');
    const modes = studio.getByRole('group', { name: 'Action' });
    await modes.getByRole('button', { name: 'Validate', exact: true }).click();
    await expect(studio.locator('#json-indent')).toHaveCount(0);
    await input.fill('{"ok": [1, true, null]}');
    await studio.getByRole('button', { name: 'Validate JSON', exact: true }).click();
    await expect(studio.locator('.kit-valid-title')).toHaveText('Valid JSON');
    await expect(studio.locator('.kit-valid-body')).toContainText(
      'No syntax errors found. 1 lines · 23 characters.',
    );
    await expect(studio.locator('#json-output')).toHaveCount(0);
    await expect(studio.getByRole('status')).toHaveText('Valid JSON');

    await input.fill('{\n  "a": 1,\n}');
    await studio.getByRole('button', { name: 'Validate JSON', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Invalid JSON at line 3, column 1.',
    );
    await expect(studio.getByRole('alert')).toContainText(
      'Check for missing commas, quotes, brackets, or an extra trailing comma near that position.',
    );
    await expect(studio.locator('.kit-valid-card')).toHaveCount(0);

    await input.fill('{"a": tru}');
    await studio.getByRole('button', { name: 'Validate JSON', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Invalid JSON at line 1, column 7.',
    );

    await input.fill(' \n\t ');
    await studio.getByRole('button', { name: 'Validate JSON', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText('Paste some JSON first.');

    await input.fill(`${'['.repeat(513)}0${']'.repeat(513)}`);
    await studio.getByRole('button', { name: 'Validate JSON', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'This JSON is nested too deeply. The maximum supported depth is 512 levels.',
    );

    await modes.getByRole('button', { name: 'Format', exact: true }).click();
    const deepWide = `${'['.repeat(512)}${Array.from({ length: 4000 }, () => '0').join(',')}${']'.repeat(512)}`;
    await input.fill(deepWide);
    await studio.getByRole('button', { name: 'Format JSON', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText(
      'The formatted output would be too large to display safely. Use Minify or try a smaller document.',
    );
    await expect(studio.locator('#json-output')).toHaveCount(0);
    await modes.getByRole('button', { name: 'Minify', exact: true }).click();
    await studio.getByRole('button', { name: 'Minify JSON', exact: true }).click();
    await expect(studio.locator('#json-output')).toHaveValue(deepWide);
  });
});

test.describe('JSON copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies formatted output exactly with feedback', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#json-input').fill(SOURCE);
    await studio.getByRole('button', { name: 'Format JSON', exact: true }).click();
    await studio.getByRole('button', { name: 'Copy output', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Output copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Output copied');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(PRETTY);
  });
});
