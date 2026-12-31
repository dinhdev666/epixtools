import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { EXPECTED_GTM_URL } from './analytics-support';
import { fixture, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'MD5 Hash Generator' });

function md5(input: string | Uint8Array): string {
  return createHash('md5').update(input).digest('hex');
}

const EMPTY_MD5 = 'd41d8cd98f00b204e9800998ecf8427e';
const UNICODE_SAMPLE = 'Xin chào 🌏 — 日本語 — العربية — e\u0301 — 🔐';

test.describe('MD5 Hash Generator', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/md5-hash/');
    await expect(studioFor(page)).toBeVisible();
    await waitForIslandHydration(page, '.md5-studio');
  });

  test('shows the empty state and hashes empty text to the published digest', async ({ page }) => {
    const studio = studioFor(page);
    const action = studio.getByRole('button', { name: 'Generate MD5 hash', exact: true });
    await expect(action).toHaveClass(/\bmd5-action\b/);
    await expect(studio.locator('#md5-text')).toHaveValue('');
    await expect(studio.locator('.md5-empty-title')).toHaveText('Your MD5 hash will appear here');
    await expect(studio.locator('.md5-empty-body')).toHaveText(
      'Enter text or choose a file, then generate its checksum.',
    );
    await expect(studio.locator('.md5-output')).toHaveCount(0);

    await action.click();

    const output = studio.locator('.md5-output');
    await expect(output).toHaveText(EMPTY_MD5);
    await expect(output).toHaveAttribute('aria-label', 'MD5 hash');
    await expect(output).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('.md5-empty')).toHaveCount(0);
    await expect(studio.locator('.md5-copy')).toBeVisible();
  });

  test('hashes UTF-8 text exactly like Node crypto', async ({ page }) => {
    const studio = studioFor(page);
    await studio.locator('#md5-text').fill(UNICODE_SAMPLE);
    await expect(studio.locator('#md5-text')).toHaveValue(UNICODE_SAMPLE);
    await studio.getByRole('button', { name: 'Generate MD5 hash', exact: true }).click();

    const output = studio.locator('.md5-output');
    await expect(output).toHaveText(md5(UNICODE_SAMPLE));
    await expect(output).toHaveText(/^[0-9a-f]{32}$/);
  });

  test('shows the checksum-not-encryption notice in both modes', async ({ page }) => {
    const studio = studioFor(page);
    const notice = studio.locator('.md5-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('MD5 is a fast checksum, not encryption.');
    await expect(notice).toContainText(
      'Do not use it for passwords, signatures, or sensitive data.',
    );

    await studio.getByRole('button', { name: 'File', exact: true }).click();
    await expect(studio.locator('.md5-dropzone')).toBeVisible();
    await expect(notice).toBeVisible();
    await expect(studio.locator('.md5-notice')).toContainText('not encryption');
  });

  test('hashes a selected photo automatically and accepts any other file type', async ({ page }) => {
    const studio = studioFor(page);
    await studio.getByRole('button', { name: 'File', exact: true }).click();

    const dropzone = studio.getByRole('button', { name: /Drop a file here/ });
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toBeEnabled();
    await expect(dropzone).toContainText('Choose a file');
    await expect(dropzone).toContainText('Any file type · processed on your device');

    const input = studio.locator('#md5-file');
    await expect(input).toHaveAttribute('type', 'file');
    await expect(input).toBeHidden();
    expect(await input.getAttribute('accept')).toBeNull();

    const photoPath = fixture('photo.jpg');
    await input.setInputFiles(photoPath);

    await expect(studio.locator('.md5-file-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.md5-file-size')).toHaveText(/^\d+(?:\.\d+)? (?:B|KB|MB)$/);

    const output = studio.locator('.md5-output');
    await expect(output).toHaveText(md5(readFileSync(photoPath)), { timeout: 15_000 });
    await expect(studio.locator('.md5-reading')).toHaveCount(0);

    const notesPath = fixture('notes.txt');
    await input.setInputFiles(notesPath);

    await expect(studio.locator('.md5-file-name')).toHaveText('notes.txt');
    await expect(output).toHaveText(md5(readFileSync(notesPath)), { timeout: 15_000 });
    await expect(studio.locator('.md5-copy')).toBeVisible();
  });

  test('switching modes clears the previous result and restores the empty state', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const textTab = studio.getByRole('button', { name: 'Text', exact: true });
    const fileTab = studio.getByRole('button', { name: 'File', exact: true });
    const modeGroup = studio.getByRole('group', { name: 'What do you want to hash?' });

    await expect(modeGroup).toBeVisible();
    await expect(textTab).toHaveAttribute('aria-pressed', 'true');
    await expect(fileTab).toHaveAttribute('aria-pressed', 'false');

    await studio.locator('#md5-text').fill('abc');
    await studio.locator('.md5-action').click();
    await expect(studio.locator('.md5-output')).toHaveText(md5('abc'));
    await expect(studio.locator('.md5-copy')).toBeVisible();

    await fileTab.click();
    await expect(fileTab).toHaveAttribute('aria-pressed', 'true');
    await expect(textTab).toHaveAttribute('aria-pressed', 'false');
    await expect(studio.locator('.md5-output')).toHaveCount(0);
    await expect(studio.locator('.md5-copy')).toHaveCount(0);
    await expect(studio.locator('.md5-empty-title')).toBeVisible();
    await expect(studio.locator('#md5-text')).toHaveCount(0);
    await expect(studio.locator('#md5-file')).toBeAttached();

    await textTab.click();
    await expect(textTab).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.md5-output')).toHaveCount(0);
    await expect(studio.locator('.md5-copy')).toHaveCount(0);
    await expect(studio.locator('.md5-empty-title')).toBeVisible();
    await expect(studio.locator('#md5-text')).toHaveValue('abc');
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies the exact hash, announces it, and clears copy state on mode switch', async ({
      page,
    }) => {
      const studio = studioFor(page);
      const sample = 'copy this exact value';
      const expected = md5(sample);

      await studio.locator('#md5-text').fill(sample);
      await expect(studio.locator('#md5-text')).toHaveValue(sample);
      await studio.locator('.md5-action').click();

      const output = studio.locator('.md5-output');
      await expect(output).toHaveText(expected);

      const copyButton = studio.getByRole('button', { name: 'Copy hash', exact: true });
      await expect(copyButton).toHaveClass(/\bmd5-copy\b/);
      const status = studio.locator('.md5-copied');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveAttribute('aria-live', 'polite');
      await expect(status).toHaveText('');

      await copyButton.click();
      await expect(status).toHaveText('Hash copied');
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(expected);

      // The polite feedback clears itself after roughly two seconds.
      await expect(status).toHaveText('', { timeout: 6000 });

      // Copy again, then switch modes: result, copy button, and feedback must all disappear.
      await copyButton.click();
      await expect(status).toHaveText('Hash copied');

      const textTab = studio.getByRole('button', { name: 'Text', exact: true });
      const fileTab = studio.getByRole('button', { name: 'File', exact: true });
      await fileTab.click();
      await expect(studio.locator('.md5-output')).toHaveCount(0);
      await expect(studio.locator('.md5-copy')).toHaveCount(0);
      await expect(studio.locator('.md5-copied')).toHaveCount(0);

      await textTab.click();
      await expect(studio.locator('.md5-output')).toHaveCount(0);
      await expect(studio.locator('.md5-copied')).toHaveCount(0);

      await studio.locator('.md5-action').click();
      await expect(studio.locator('.md5-output')).toHaveText(expected);
      await expect(studio.locator('.md5-copied')).toHaveText('');
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await page.goto('/tools/md5-hash/');

      const studio = studioFor(page);
      await waitForIslandHydration(page, '.md5-action');
      await studio.locator('#md5-text').fill('uncopyable');
      await studio.locator('.md5-action').click();

      const output = studio.locator('.md5-output');
      await expect(output).toHaveText(md5('uncopyable'));
      await studio.locator('.md5-copy').click();

      const alert = studio.getByRole('alert');
      await expect(alert).toBeVisible();
      await expect(alert).toHaveAttribute('role', 'alert');
      await expect(alert).toContainText(
        'Couldn’t copy automatically. Select the hash and copy it manually.',
      );
      await expect(studio.locator('.md5-copied')).toHaveText('');
      await expect(output).toHaveText(md5('uncopyable'));
    });
  });

  test('hashes files locally without uploads or third-party requests beyond the analytics loader', async ({
    page,
  }) => {
    const origin = new URL(page.url()).origin;
    const uploads: string[] = [];
    const external: string[] = [];
    page.on('request', (request) => {
      const url = request.url();
      const method = request.method();
      // The always-on analytics loader is the only allowed third-party request.
      if (url === EXPECTED_GTM_URL && (method === 'GET' || method === 'HEAD')) return;
      const local =
        url.startsWith(origin) || url.startsWith('data:') || url.startsWith('blob:');
      if (method !== 'GET' && method !== 'HEAD') uploads.push(`${method} ${url}`);
      if (!local) external.push(url);
    });

    const studio = studioFor(page);
    await studio.getByRole('button', { name: 'File', exact: true }).click();
    const photoPath = fixture('photo.jpg');
    await studio.locator('#md5-file').setInputFiles(photoPath);
    await expect(studio.locator('.md5-output')).toHaveText(md5(readFileSync(photoPath)), {
      timeout: 15_000,
    });

    expect(uploads).toEqual([]);
    expect(external).toEqual([]);
  });
});
