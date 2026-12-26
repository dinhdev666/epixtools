import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Text Case Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/text-case-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.case-studio #case-input');
  return studio;
}

const MODE_NAMES = [
  'UPPERCASE',
  'lowercase',
  'Title Case',
  'Sentence case',
  'camelCase',
  'PascalCase',
  'snake_case',
  'kebab-case',
] as const;

test.describe('Text Case Converter', () => {
  test('starts empty in UPPERCASE mode with eight modes and a visible notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#case-input')).toHaveValue('');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted text will appear here',
    );

    const modes = studio.getByRole('group', { name: 'Target case' });
    for (const name of MODE_NAMES) {
      await expect(modes.getByRole('button', { name, exact: true })).toBeVisible();
    }
    await expect(modes.getByRole('button', { name: 'UPPERCASE', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(modes.getByRole('button', { name: 'camelCase', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
    await expect(studio.locator('select')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Case conversion happens in your browser with Unicode-aware rules.',
    );
  });

  test('converts live across all eight modes, Vietnamese text, edits, and clear', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#case-input');
    const result = studio.locator('#case-result');
    const modes = studio.getByRole('group', { name: 'Target case' });
    const clear = studio.getByRole('button', { name: 'Clear', exact: true });

    await input.fill('hello world again');
    await expect(result).toHaveValue('HELLO WORLD AGAIN');

    const expectations: ReadonlyArray<readonly [string, string]> = [
      ['lowercase', 'hello world again'],
      ['Title Case', 'Hello World Again'],
      ['Sentence case', 'Hello world again'],
      ['camelCase', 'helloWorldAgain'],
      ['PascalCase', 'HelloWorldAgain'],
      ['snake_case', 'hello_world_again'],
      ['kebab-case', 'hello-world-again'],
      ['UPPERCASE', 'HELLO WORLD AGAIN'],
    ];
    for (const [mode, expected] of expectations) {
      const button = modes.getByRole('button', { name: mode, exact: true });
      await button.click();
      await expect(button).toHaveAttribute('aria-pressed', 'true');
      await expect(result).toHaveValue(expected);
    }

    await input.fill('mixed Case Input');
    await expect(result).toHaveValue('MIXED CASE INPUT');

    await input.fill('Xin chào thế giới');
    await expect(result).toHaveValue('XIN CHÀO THẾ GIỚI');
    await modes.getByRole('button', { name: 'Title Case', exact: true }).click();
    await expect(result).toHaveValue('Xin Chào Thế Giới');
    await modes.getByRole('button', { name: 'lowercase', exact: true }).click();
    await expect(result).toHaveValue('xin chào thế giới');
    await modes.getByRole('button', { name: 'camelCase', exact: true }).click();
    await expect(result).toHaveValue('xinChàoThếGiới');

    await expect(clear).toBeEnabled();
    await clear.click();
    await expect(input).toHaveValue('');
    await expect(studio.locator('#case-result')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted text will appear here',
    );
    await expect(clear).toBeDisabled();
  });

  test('refuses text over the character limit and recovers when shortened', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#case-input');

    await input.fill('a'.repeat(200_001));
    await expect(studio.getByRole('alert')).toHaveText(
      'That text is longer than 200,000 characters. Shorten it and try again.',
    );
    await expect(studio.locator('#case-result')).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeEnabled();

    await input.fill('ok');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(studio.locator('#case-result')).toHaveValue('OK');
    await expect(input).toHaveAttribute('aria-invalid', 'false');
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  });
});

test.describe('Case copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies converted text with feedback that resets after timeout and mode changes', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const modes = studio.getByRole('group', { name: 'Target case' });

    await studio.locator('#case-input').fill('hello world');
    await expect(studio.locator('#case-result')).toHaveValue('HELLO WORLD');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('HELLO WORLD');

    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(studio.getByRole('status')).toHaveText('');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await modes.getByRole('button', { name: 'lowercase', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('');
    await expect(studio.locator('#case-result')).toHaveValue('hello world');
  });

  test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#case-input').fill('test text');
    await expect(studio.locator('#case-result')).toHaveValue('TEST TEXT');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
      Document.prototype.execCommand = () => false;
    });
    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t copy automatically. Select the value and copy it manually.',
    );
    await expect(studio.locator('#case-result')).toHaveValue('TEST TEXT');
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  });
});
