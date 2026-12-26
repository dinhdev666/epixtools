import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { setNativeInputValue, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Password Generator' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/password-generator/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.password-studio .kit-action');
  return studio;
}

test.describe('Password & Passphrase Generator', () => {
  test('starts empty with secure defaults and visible notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText('Your password will appear here');
    await expect(studio.locator('.kit-secret-value')).toHaveCount(0);
    const modes = studio.getByRole('group', { name: 'What do you want to generate?' });
    await expect(modes.getByRole('button', { name: 'Password', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(studio.locator('#password-length')).toHaveValue('20');
    for (const name of [
      'Lowercase letters (a–z)',
      'Uppercase letters (A–Z)',
      'Numbers (0–9)',
      'Symbols (!@#$…)',
    ]) {
      await expect(studio.getByRole('checkbox', { name, exact: true })).toBeChecked();
    }
    await expect(
      studio.getByRole('checkbox', {
        name: 'Exclude ambiguous characters (0, O, 1, l, I)',
        exact: true,
      }),
    ).not.toBeChecked();
    await expect(studio.getByRole('button', { name: 'Generate', exact: true })).toBeEnabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'Generated secrets exist only in this tab.',
    );
  });

  test('generates strong passwords with every selected class, regenerates, and never stores secrets', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const before = await page.evaluate(() => ({
      keys: Object.keys(localStorage).sort(),
      href: location.href,
      cookie: document.cookie,
    }));
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    const secretField = studio.locator('.kit-secret-value');
    await expect(secretField).toBeVisible();
    const first = (await secretField.innerText()).trim();
    expect(first).toHaveLength(20);
    expect(first).toMatch(/[a-z]/);
    expect(first).toMatch(/[A-Z]/);
    expect(first).toMatch(/[0-9]/);
    expect(first).toMatch(/[^a-zA-Z0-9]/);
    await expect(studio.getByRole('meter', { name: 'Estimated strength' })).toHaveAttribute(
      'aria-valuenow',
      '100',
    );
    await expect(studio.getByRole('status')).toHaveText(/^Strong · About \d+ bits of entropy$/);

    const after = await page.evaluate(() => ({
      keys: Object.keys(localStorage).sort(),
      href: location.href,
      cookie: document.cookie,
    }));
    expect(after).toEqual(before);
    expect(JSON.stringify(after)).not.toContain(first);

    await studio.getByRole('button', { name: 'Generate new', exact: true }).click();
    const second = (await secretField.innerText()).trim();
    expect(second).toHaveLength(20);
    expect(second).not.toBe(first);

    await studio.getByRole('button', { name: 'Hide', exact: true }).click();
    await expect(secretField).toHaveText(/^•+$/);
    await studio.getByRole('button', { name: 'Show', exact: true }).click();
    await expect(secretField).toHaveText(second);
  });

  test('respects disabled classes, length, ambiguity exclusion, and empty-class errors', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    for (const name of ['Uppercase letters (A–Z)', 'Numbers (0–9)', 'Symbols (!@#$…)']) {
      await studio.getByRole('checkbox', { name, exact: true }).uncheck();
    }
    await setNativeInputValue(studio.locator('#password-length'), 32);
    await expect(studio.locator('.kit-range-value')).toHaveText('32 characters');
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    const secretField = studio.locator('.kit-secret-value');
    await expect(secretField).toHaveText(/^[a-z]{32}$/);

    await studio.getByRole('checkbox', { name: 'Uppercase letters (A–Z)', exact: true }).check();
    await studio.getByRole('checkbox', { name: 'Numbers (0–9)', exact: true }).check();
    await studio
      .getByRole('checkbox', {
        name: 'Exclude ambiguous characters (0, O, 1, l, I)',
        exact: true,
      })
      .check();
    await setNativeInputValue(studio.locator('#password-length'), 128);
    await expect(studio.locator('.kit-range-value')).toHaveText('128 characters');
    await expect(secretField).toHaveCount(0);
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(secretField).toHaveText(/^[a-zA-Z0-9]{128}$/);
    const secret = (await secretField.innerText()).trim();
    expect(secret).not.toMatch(/[0O1lI]/);
    expect(secret).toMatch(/[A-Z]/);
    expect(secret).toMatch(/[0-9]/);

    for (const name of ['Lowercase letters (a–z)', 'Uppercase letters (A–Z)', 'Numbers (0–9)']) {
      await studio.getByRole('checkbox', { name, exact: true }).uncheck();
    }
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(studio.getByRole('alert')).toHaveText('Select at least one character type.');
    await expect(secretField).toHaveCount(0);
  });

  test('generates passphrases with word count, separators, capitalization, digit, and strength', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const modes = studio.getByRole('group', { name: 'What do you want to generate?' });
    await modes.getByRole('button', { name: 'Passphrase', exact: true }).click();
    await expect(studio.locator('#password-length')).toHaveCount(0);
    await expect(studio.locator('#password-word-count')).toHaveValue('8');
    await expect(studio.locator('#password-separator')).toHaveText('Hyphen (-)');
    await expect(studio.getByRole('heading', { name: 'Generated passphrase' })).toBeVisible();

    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    const secretField = studio.locator('.kit-secret-value');
    await expect(secretField).toHaveText(/^[a-z]+(?:-[a-z]+){7}$/);
    await expect(studio.getByRole('status')).toHaveText('Good · About 64 bits of entropy');

    await setNativeInputValue(studio.locator('#password-word-count'), 4);
    await expect(studio.locator('.kit-range-value')).toHaveText('4 words');
    await studio.locator('#password-separator').click();
    await studio.getByRole('option', { name: 'Dot (.)', exact: true }).click();
    await studio.getByRole('checkbox', { name: 'Capitalize each word', exact: true }).check();
    await studio.getByRole('checkbox', { name: 'Append a random digit', exact: true }).check();
    await expect(secretField).toHaveCount(0);
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    await expect(secretField).toHaveText(/^(?:[A-Z][a-z]+\.){3}[A-Z][a-z]+\d$/);
    await expect(studio.getByRole('status')).toHaveText('Weak · About 35 bits of entropy');
  });
});

test.describe('Password copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the exact secret with feedback', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.getByRole('button', { name: 'Generate', exact: true }).click();
    const secret = (await studio.locator('.kit-secret-value').innerText()).trim();
    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Copied');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(secret);
  });
});
