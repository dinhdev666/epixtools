import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { clickAndDownload, waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Markdown Editor', exact: true });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/markdown-editor/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.markdown-studio');
  return studio;
}

test.describe('Markdown Editor', () => {
  test('starts empty with a sanitized live preview and opt-in remote images', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#markdown-input');
    await expect(input).toHaveValue('');
    await expect(studio.locator('.kit-empty-title')).toHaveText('Start writing Markdown');
    await expect(studio.locator('.kit-notice')).toContainText(
      'Your Markdown stays in browser memory.',
    );
    await expect(studio.getByRole('checkbox', { name: 'Allow remote images' })).not.toBeChecked();
    await expect(studio.locator('.markdown-preview')).toHaveCount(0);

    await input.fill('abc');
    await expect(studio.locator('#markdown-count')).toHaveText('3 characters');
    await input.fill('a'.repeat(1000));
    await expect(studio.locator('#markdown-count')).toHaveText('1,000 characters');

    await input.fill('# Hello\n\nSome **bold** text\n\n<script>alert(1)</script>');
    const preview = studio.locator('.markdown-preview');
    await expect(preview.locator('h1')).toHaveText('Hello');
    await expect(preview.locator('strong')).toHaveText('bold');
    await expect(preview.locator('script')).toHaveCount(0);
    await expect(preview).toContainText('<script>alert(1)</script>');
    await expect(studio.locator('.markdown-preview-note')).toContainText(
      'Remote images are blocked by default.',
    );

    await input.fill('![cat](https://example.com/cat.png)');
    await expect(preview.locator('img')).toHaveCount(0);
    await expect(preview.locator('.markdown-image-blocked')).toHaveText('cat');
    await studio.getByRole('checkbox', { name: 'Allow remote images' }).check();
    await expect(preview.locator('img')).toHaveCount(1);
    await expect(preview.locator('img')).toHaveAttribute('src', 'https://example.com/cat.png');
    await studio.getByRole('checkbox', { name: 'Allow remote images' }).uncheck();
    await expect(preview.locator('img')).toHaveCount(0);
  });

  test('switches between preview, HTML and plain-text tabs and downloads real files', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#markdown-input');
    await input.fill('# Title & Notes\n\nHello world');

    const previewTab = studio.getByRole('button', { name: 'Preview', exact: true });
    const htmlTab = studio.getByRole('button', { name: 'HTML', exact: true });
    const plainTab = studio.getByRole('button', { name: 'Plain text', exact: true });
    await expect(previewTab).toHaveAttribute('aria-pressed', 'true');

    await htmlTab.click();
    await expect(htmlTab).toHaveAttribute('aria-pressed', 'true');
    const htmlOutput = studio.locator('#markdown-html-output');
    await expect(htmlOutput).toBeVisible();
    await expect(htmlOutput).toHaveAttribute('readonly', '');
    const htmlValue = await htmlOutput.inputValue();
    expect(htmlValue).toContain('<h1>Title &amp; Notes</h1>');
    expect(htmlValue).toContain('<p>Hello world</p>');
    await expect(studio.locator('.markdown-preview')).toHaveCount(0);

    await plainTab.click();
    const plainOutput = studio.locator('#markdown-plain-output');
    await expect(plainOutput).toBeVisible();
    await expect(plainOutput).toHaveAttribute('readonly', '');
    await expect(plainOutput).toHaveValue('Title & Notes\n\nHello world');

    const htmlDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .html', exact: true }).click(),
    );
    expect(htmlDownload.filename).toBe('markdown.html');
    const htmlDoc = htmlDownload.bytes.toString('utf8');
    expect(htmlDoc.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(htmlDoc).toContain('<meta charset="utf-8">');
    expect(htmlDoc).toContain('<title>Title &amp; Notes</title>');
    expect(htmlDoc).toContain('<h1>Title &amp; Notes</h1>');
    expect(htmlDoc).toContain('</html>');

    const mdDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .md', exact: true }).click(),
    );
    expect(mdDownload.filename).toBe('markdown.md');
    expect(mdDownload.bytes.toString('utf8')).toBe('# Title & Notes\n\nHello world');

    const txtDownload = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download .txt', exact: true }).click(),
    );
    expect(txtDownload.filename).toBe('markdown.txt');
    expect(txtDownload.bytes.toString('utf8')).toBe('Title & Notes\n\nHello world');
  });

  test('reports oversized input and resets everything on clear', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#markdown-input');
    await studio.getByRole('checkbox', { name: 'Allow remote images' }).check();

    await input.fill('a'.repeat(200_001));
    await expect(studio.getByRole('alert')).toContainText('Keep it under 200,000 characters.');
    await expect(studio.locator('.markdown-preview')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toHaveCount(0);

    await studio.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(input).toHaveValue('');
    await expect(studio.getByRole('checkbox', { name: 'Allow remote images' })).not.toBeChecked();
    await expect(studio.locator('#markdown-count')).toHaveText('0 characters');
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
  });
});

test.describe('Markdown copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies Markdown, HTML and plain text with live status feedback', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#markdown-input').fill('# Copy me');

    await studio.getByRole('button', { name: 'Copy Markdown', exact: true }).click();
    await expect(studio.getByRole('status')).toHaveText('Copied to clipboard.');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('# Copy me');

    await studio.getByRole('button', { name: 'Copy HTML', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain('<h1>Copy me</h1>');

    await studio.getByRole('button', { name: 'Copy plain text', exact: true }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('Copy me');
  });
});
