import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { fixture, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'SHA-256 & SHA-512 Hash Generator' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/sha-hash-generator/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.sha-studio .kit-action');
  return studio;
}

const nodeHash = (algorithm: 'sha256' | 'sha512', data: Uint8Array | string) =>
  createHash(algorithm).update(data).digest('hex');

test.describe('SHA-256 & SHA-512 Hash Generator', () => {
  test('starts empty with algorithm, mode, and checksum-not-password notice', async ({ page }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('.kit-empty-title')).toHaveText('Your SHA hash will appear here');
    const algorithms = studio.getByRole('group', { name: 'Hash algorithm' });
    await expect(algorithms.getByRole('button', { name: 'SHA-256', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(algorithms.getByRole('button', { name: 'SHA-512', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(studio.locator('#sha-text')).toHaveValue('');
    await expect(studio.getByRole('button', { name: 'Generate SHA hash', exact: true })).toBeEnabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'SHA-256 and SHA-512 are checksums, not encryption or password hashing.',
    );
  });

  test('hashes UTF-8 text with SHA-256 and SHA-512 using known vectors', async ({ page }) => {
    const studio = await openStudio(page);
    const textarea = studio.locator('#sha-text');
    const output = studio.locator('#sha-output');
    const action = studio.getByRole('button', { name: 'Generate SHA hash', exact: true });
    const algorithms = studio.getByRole('group', { name: 'Hash algorithm' });

    await textarea.fill('abc');
    await action.click();
    await expect(output).toHaveValue(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    await expect(studio.getByRole('status')).toHaveText('SHA-256 · 64');

    await algorithms.getByRole('button', { name: 'SHA-512', exact: true }).click();
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(textarea).toHaveValue('abc');
    await action.click();
    await expect(output).toHaveValue(
      'ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f',
    );
    await expect(studio.getByRole('status')).toHaveText('SHA-512 · 128');

    const sample = 'Xin chào 🌏 — 日本語 — العربية — e\u0301';
    await textarea.fill(sample);
    await action.click();
    await expect(output).toHaveValue(nodeHash('sha512', Buffer.from(sample, 'utf8')));

    await algorithms.getByRole('button', { name: 'SHA-256', exact: true }).click();
    await textarea.fill('');
    await action.click();
    await expect(output).toHaveValue(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    );
  });

  test('hashes local files in both modes and switches modes cleanly', async ({ page }) => {
    const studio = await openStudio(page);
    const modes = studio.getByRole('group', { name: 'What do you want to hash?' });
    const action = studio.getByRole('button', { name: 'Generate SHA hash', exact: true });
    await modes.getByRole('button', { name: 'File', exact: true }).click();
    await expect(action).toBeDisabled();
    await expect(studio.locator('.kit-dropzone-title')).toHaveText('Drop a file here');
    const bytes = readFileSync(fixture('photo.jpg'));
    await studio.locator('input[type="file"]').setInputFiles(fixture('photo.jpg'));
    await expect(studio.locator('.kit-file-name')).toHaveText('photo.jpg');
    await expect(action).toBeEnabled();
    await action.click();
    await expect(studio.locator('#sha-output')).toHaveValue(nodeHash('sha256', bytes), {
      timeout: 15_000,
    });
    await expect(studio.locator('.kit-result-meta')).toHaveCount(0);
    await expect(studio.getByRole('status')).toHaveText('SHA-256 · 64');

    await studio.getByRole('button', { name: 'SHA-512', exact: true }).click();
    await action.click();
    await expect(studio.locator('#sha-output')).toHaveValue(nodeHash('sha512', bytes), {
      timeout: 15_000,
    });
    await expect(studio.getByRole('status')).toHaveText('SHA-512 · 128');

    await studio.locator('input[type="file"]').setInputFiles(fixture('notes.txt'));
    await expect(studio.locator('.kit-file-name')).toHaveText('notes.txt');
    await modes.getByRole('button', { name: 'Text', exact: true }).click();
    await expect(studio.locator('#sha-text')).toBeVisible();
    await expect(studio.locator('#sha-output')).toHaveCount(0);
    await studio.getByRole('button', { name: 'File', exact: true }).click();
    await expect(action).toBeDisabled();
    await expect(studio.locator('.kit-dropzone-title')).toBeVisible();
  });
});

test.describe('SHA copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the exact hexadecimal digest', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#sha-text').fill('abc');
    await studio.getByRole('button', { name: 'Generate SHA hash', exact: true }).click();
    const digest = await studio.locator('#sha-output').inputValue();
    await studio.getByRole('button', { name: 'Copy hash', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Hash copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Hash copied');
    await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toBe(digest);
  });
});
