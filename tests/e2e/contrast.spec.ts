import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Color Contrast Checker' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/color-contrast-checker/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.contrast-studio');
  return studio;
}

function gradeGroup(studio: Locator, index: 0 | 1): Locator {
  return studio.locator('.contrast-grade-group').nth(index);
}

test.describe('Color Contrast Checker', () => {
  test('starts with an accessible gray sample, then grades and fixes a failing gray', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#contrast-foreground')).toHaveValue('#767676');
    await expect(studio.locator('#contrast-background')).toHaveValue('#FFFFFF');
    await expect(studio.locator('.contrast-ratio')).toHaveText('4.54:1');
    await expect(studio.locator('.contrast-preview')).toHaveCount(2);
    await expect(studio.locator('.contrast-preview-sample.is-normal p')).toHaveText(
      'The quick brown fox jumps over the lazy dog.',
    );
    await expect(gradeGroup(studio, 0).locator('.contrast-badge.is-pass')).toHaveCount(1);
    await expect(gradeGroup(studio, 0).locator('.contrast-badge.is-fail')).toHaveCount(1);
    await expect(gradeGroup(studio, 1).locator('.contrast-badge.is-pass')).toHaveCount(2);
    await expect(studio.locator('.contrast-suggestion-pass')).toContainText(
      'Your text already meets WCAG AA for normal text.',
    );

    await studio.locator('#contrast-foreground').fill('#777777');
    await expect(studio.locator('.contrast-ratio')).toHaveText('4.47:1');
    await expect(gradeGroup(studio, 0).locator('.contrast-badge.is-fail')).toHaveCount(2);
    await expect(gradeGroup(studio, 1).locator('.contrast-badge.is-pass')).toHaveCount(1);
    await expect(gradeGroup(studio, 1).locator('.contrast-badge.is-fail')).toHaveCount(1);
    await expect(studio.getByRole('heading', { name: 'Suggested accessible text color' })).toBeVisible();
    const suggestion = await studio.locator('.contrast-suggestion-row code').innerText();
    expect(suggestion).toBe('#767676');
    await expect(studio.locator('.contrast-suggestion')).toContainText('4.50:1');

    await studio.getByRole('button', { name: 'Use suggested color', exact: true }).click();
    await expect(studio.locator('#contrast-foreground')).toHaveValue(suggestion);
    await expect(gradeGroup(studio, 0).locator('.contrast-badge').first()).toHaveClass(/is-pass/);
    await expect(gradeGroup(studio, 0).locator('.contrast-badge').first()).toContainText(
      'WCAG AA: Pass',
    );
    await expect(studio.locator('.contrast-suggestion-pass')).toContainText(
      'Your text already meets WCAG AA for normal text.',
    );
    await expect(studio.getByRole('button', { name: 'Use suggested color', exact: true })).toHaveCount(0);
  });

  test('handles maximum contrast, swaps colors, updates live, and rejects invalid colors', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const foreground = studio.locator('#contrast-foreground');
    const background = studio.locator('#contrast-background');
    await foreground.fill('#000000');
    await background.fill('#FFFFFF');
    await expect(studio.locator('.contrast-ratio')).toHaveText('21.00:1');
    await expect(studio.locator('.contrast-badge.is-pass')).toHaveCount(4);
    await expect(studio.locator('.contrast-suggestion-pass')).toBeVisible();

    await studio.getByRole('button', { name: 'Swap colors', exact: true }).click();
    await expect(foreground).toHaveValue('#FFFFFF');
    await expect(background).toHaveValue('#000000');
    await expect(studio.locator('.contrast-ratio')).toHaveText('21.00:1');
    await expect(
      studio.locator('.contrast-preview-sample.is-normal'),
    ).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(
      studio.locator('.contrast-preview-sample.is-normal'),
    ).toHaveCSS('background-color', 'rgb(0, 0, 0)');

    await foreground.fill('rgb(255, 0, 0)');
    await background.fill('#000000');
    await expect(studio.locator('.contrast-ratio')).toHaveText('5.25:1');
    await expect(gradeGroup(studio, 0).locator('.contrast-badge.is-pass')).toHaveCount(1);
    await expect(gradeGroup(studio, 1).locator('.contrast-badge.is-pass')).toHaveCount(2);

    await foreground.fill('#006FFB');
    await background.fill('#FFFFFF');
    await expect(studio.locator('.contrast-ratio')).toHaveText('4.49:1');
    await expect(gradeGroup(studio, 0).locator('.contrast-badge.is-fail')).toHaveCount(2);

    await foreground.fill('rgba(0, 0, 0, 0.5)');
    await expect(studio.getByRole('alert')).toContainText('Transparency is not supported.');
    await expect(studio.locator('.contrast-ratio')).toHaveCount(0);
    await foreground.fill('not-a-color');
    await expect(studio.getByRole('alert')).toContainText('Enter a HEX, rgb(), or hsl() color.');
    await foreground.fill('#11231E');
    await expect(studio.locator('.contrast-ratio')).toBeVisible();
    await expect(studio.getByRole('alert')).toHaveCount(0);
  });

  test('uses the custom color picker for both foreground and background', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('input[type="color"]')).toHaveCount(0);
    await studio.locator('#contrast-foreground-picker').click();
    const dialog = page.getByRole('dialog', { name: 'Choose a color' });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel('Hex color').fill('#FF0000');
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(studio.locator('#contrast-foreground')).toHaveValue('#FF0000');
    await expect(studio.locator('.contrast-ratio')).toHaveText('3.99:1');

    await studio.locator('#contrast-background-picker').click();
    await dialog.getByLabel('Hex color').fill('#000000');
    await page.keyboard.press('Escape');
    await expect(studio.locator('#contrast-background')).toHaveValue('#000000');
    await expect(studio.locator('.contrast-ratio')).toHaveText('5.25:1');
    await expect(studio.locator('#contrast-background-picker')).toBeFocused();
  });
});
