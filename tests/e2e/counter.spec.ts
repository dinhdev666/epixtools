import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Word & Character Counter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/word-counter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.counter-studio #counter-input');
  return studio;
}

function statValue(studio: Locator, stat: string): Locator {
  return studio.locator(`.counter-stat[data-stat="${stat}"] dd`);
}

test.describe('Word & Character Counter', () => {
  test('starts empty with a disabled clear button and visible notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#counter-input')).toHaveValue('');
    await expect(studio.locator('.kit-empty-title')).toHaveText('Statistics appear as you type');
    await expect(studio.locator('.counter-stat')).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
    await expect(studio.locator('select')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Counting happens entirely in your browser.',
    );
  });

  test('counts characters, words, sentences, paragraphs, lines, and reading time live', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#counter-input');
    const clear = studio.getByRole('button', { name: 'Clear', exact: true });

    await input.fill('Hello world. One two!');
    await expect(statValue(studio, 'characters')).toHaveText('21');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('18');
    await expect(statValue(studio, 'words')).toHaveText('4');
    await expect(statValue(studio, 'sentences')).toHaveText('2');
    await expect(statValue(studio, 'paragraphs')).toHaveText('1');
    await expect(statValue(studio, 'lines')).toHaveText('1');
    await expect(statValue(studio, 'reading')).toHaveText('< 1 min');
    await expect(studio.locator('.counter-stat[data-stat="characters"] dt')).toHaveText(
      'Characters',
    );
    await expect(studio.locator('.counter-stat[data-stat="reading"] dt')).toHaveText(
      'Reading time',
    );
    await expect(clear).toBeEnabled();

    await input.fill('First line.\nSecond line.\n\nThird paragraph!');
    await expect(statValue(studio, 'characters')).toHaveText('42');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('36');
    await expect(statValue(studio, 'words')).toHaveText('6');
    await expect(statValue(studio, 'sentences')).toHaveText('3');
    await expect(statValue(studio, 'paragraphs')).toHaveText('2');
    await expect(statValue(studio, 'lines')).toHaveText('4');
    await expect(statValue(studio, 'reading')).toHaveText('< 1 min');

    await input.fill('word '.repeat(200));
    await expect(statValue(studio, 'words')).toHaveText('200');
    await expect(statValue(studio, 'reading')).toHaveText('1 min');

    await input.fill('word '.repeat(201));
    await expect(statValue(studio, 'characters')).toHaveText('1,005');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('804');
    await expect(statValue(studio, 'words')).toHaveText('201');
    await expect(statValue(studio, 'reading')).toHaveText('2 min');

    await input.fill('!');
    await expect(statValue(studio, 'characters')).toHaveText('1');
    await expect(statValue(studio, 'words')).toHaveText('0');
    await expect(statValue(studio, 'reading')).toHaveText('0 min');

    await clear.click();
    await expect(input).toHaveValue('');
    await expect(studio.locator('.counter-stat')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveText('Statistics appear as you type');
    await expect(clear).toBeDisabled();
  });

  test('counts Unicode graphemes, emoji clusters, combining marks, and Vietnamese text', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#counter-input');

    await input.fill('Café 👍🏽');
    await expect(statValue(studio, 'characters')).toHaveText('6');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('5');
    await expect(statValue(studio, 'words')).toHaveText('1');
    await expect(statValue(studio, 'sentences')).toHaveText('1');
    await expect(statValue(studio, 'paragraphs')).toHaveText('1');
    await expect(statValue(studio, 'lines')).toHaveText('1');
    await expect(statValue(studio, 'reading')).toHaveText('< 1 min');

    await input.fill('e\u0301');
    await expect(statValue(studio, 'characters')).toHaveText('1');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('1');
    await expect(statValue(studio, 'words')).toHaveText('1');

    await input.fill('Xin chào');
    await expect(statValue(studio, 'characters')).toHaveText('8');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('7');
    await expect(statValue(studio, 'words')).toHaveText('2');

    await input.fill('👨‍👩‍👧‍👦');
    await expect(statValue(studio, 'characters')).toHaveText('1');
    await expect(statValue(studio, 'charactersNoSpaces')).toHaveText('1');
    await expect(statValue(studio, 'words')).toHaveText('0');
    await expect(statValue(studio, 'reading')).toHaveText('0 min');
  });

  test('refuses text over the character limit and recovers when shortened', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#counter-input');

    await input.fill('a'.repeat(500_001));
    await expect(studio.getByRole('alert')).toHaveText(
      'That text is longer than 500,000 characters. Shorten it and try again.',
    );
    await expect(studio.locator('.counter-stat')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-invalid', 'true');

    await input.fill('Hi');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await expect(statValue(studio, 'characters')).toHaveText('2');
    await expect(statValue(studio, 'words')).toHaveText('1');
    await expect(statValue(studio, 'reading')).toHaveText('< 1 min');
    await expect(input).toHaveAttribute('aria-invalid', 'false');
  });
});
