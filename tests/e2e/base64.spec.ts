import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { EXPECTED_GTM_URL } from './analytics-support';
import { clickAndDownload, expectLayoutFits, fixture } from './support';

const UNICODE_SAMPLE = 'Xin chào 🌏 — 日本語 — العربية — e\u0301 — 🔐';
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'Base64 Encoder & Decoder' });

function modeGroup(studio: Locator): Locator {
  return studio.getByRole('group', { name: 'What do you want to convert?' });
}

function operationGroup(studio: Locator): Locator {
  return studio.getByRole('group', { name: 'Operation' });
}

async function chooseMode(studio: Locator, mode: 'Text' | 'File'): Promise<void> {
  await modeGroup(studio).getByRole('button', { name: mode, exact: true }).click();
}

async function chooseOperation(studio: Locator, operation: 'Encode' | 'Decode'): Promise<void> {
  await operationGroup(studio).getByRole('button', { name: operation, exact: true }).click();
}

function base64Utf8(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64');
}

/** Astro renders the island HTML first; wait until React has attached its handlers. */
async function waitForHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const control = document.querySelector('.base64-studio .base64-action');
    return control !== null && Object.keys(control).some((key) => key.startsWith('__react'));
  });
}

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/base64-encoder/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForHydration(page);
  return studio;
}

test.describe('Base64 Encoder & Decoder', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
  });

  test('shows the empty state, controls and always-visible notice', async ({ page }) => {
    const studio = studioFor(page);
    await expect(studio).toHaveClass(/\bstudio\b/);
    await expect(studio).toHaveClass(/\bbase64-studio\b/);
    await expect(modeGroup(studio)).toBeVisible();
    await expect(operationGroup(studio)).toBeVisible();

    const textTab = modeGroup(studio).getByRole('button', { name: 'Text', exact: true });
    const fileTab = modeGroup(studio).getByRole('button', { name: 'File', exact: true });
    const encodeTab = operationGroup(studio).getByRole('button', { name: 'Encode', exact: true });
    const decodeTab = operationGroup(studio).getByRole('button', { name: 'Decode', exact: true });
    await expect(textTab).toHaveAttribute('aria-pressed', 'true');
    await expect(fileTab).toHaveAttribute('aria-pressed', 'false');
    await expect(encodeTab).toHaveAttribute('aria-pressed', 'true');
    await expect(decodeTab).toHaveAttribute('aria-pressed', 'false');

    const input = studio.locator('#base64-input');
    await expect(input).toHaveValue('');
    await expect(input).toHaveAccessibleName('Text to encode');
    await expect(input).toHaveAttribute('placeholder', 'Type or paste UTF-8 text here…');
    await expect(studio.locator('#base64-input-hint')).toHaveText(
      'Text is encoded as UTF-8 before Base64 conversion.',
    );

    await expect(studio.getByRole('heading', { name: 'Base64 output' })).toBeVisible();
    await expect(studio.locator('.base64-empty-title')).toHaveText(
      'Your Base64 result will appear here',
    );
    await expect(studio.locator('.base64-empty-body')).toHaveText(
      'Choose text or a file, pick Encode or Decode, then run the conversion.',
    );
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('.base64-download')).toHaveCount(0);
    await expect(studio.locator('.base64-copy')).toHaveCount(0);

    const action = studio.locator('.base64-action');
    await expect(action).toHaveClass(/\bbase64-action\b/);
    await expect(action).toContainText('Encode to Base64');
    await expect(action).toBeEnabled();

    const notice = studio.locator('.base64-notice');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('Base64 is an encoding, not encryption.');
    await expect(notice).toContainText('never use it to protect passwords or secrets.');

    await chooseMode(studio, 'File');
    await expect(studio.locator('.base64-dropzone')).toBeVisible();
    await expect(notice).toBeVisible();
    await expect(studio.locator('.base64-action')).toBeDisabled();

    await chooseOperation(studio, 'Decode');
    await expect(notice).toBeVisible();
    await expect(studio.locator('.base64-action')).toBeDisabled();
    await expect(studio.locator('.base64-dropzone-title')).toHaveText(
      'Drop a Base64 text file to decode',
    );
  });

  test('encodes UTF-8 text exactly like Node Buffer', async ({ page }) => {
    const studio = studioFor(page);
    const expected = base64Utf8(UNICODE_SAMPLE);
    await studio.locator('#base64-input').fill(UNICODE_SAMPLE);
    await expect(studio.locator('#base64-input')).toHaveValue(UNICODE_SAMPLE);
    await studio.locator('.base64-action').click();

    const output = studio.locator('.base64-output');
    await expect(output).toHaveValue(expected);
    await expect(output).toHaveAttribute('readonly', '');
    await expect(output).toHaveAccessibleName('Base64 output');
    await expect(output).toHaveAttribute('dir', 'ltr');
    await expect(studio.locator('.base64-empty')).toHaveCount(0);
    await expect(studio.locator('.base64-copy')).toBeVisible();
    await expect(studio.locator('.base64-download')).toContainText('Download .txt');

    // Empty text is valid and encodes to an empty result rather than an error.
    await studio.locator('#base64-input').fill('');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await studio.locator('.base64-action').click();
    await expect(studio.locator('.base64-output')).toHaveValue('');
    await expect(studio.locator('.base64-error')).toHaveCount(0);
  });

  test('decodes standard and URL-safe Base64 when padded, unpadded or spaced', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await chooseOperation(studio, 'Decode');

    const input = studio.locator('#base64-input');
    await expect(input).toHaveAccessibleName('Base64 to decode');
    await expect(input).toHaveAttribute('placeholder', 'Paste Base64 here…');
    await expect(studio.locator('#base64-input-hint')).toHaveText(
      'Standard and URL-safe Base64 are accepted. Whitespace is ignored.',
    );
    const action = studio.locator('.base64-action');
    await expect(action).toContainText('Decode from Base64');

    // Both '+' and '/' appear here, so the URL-safe swap is real.
    const sample = '??>?? ???>';
    const standard = base64Utf8(sample);
    const urlSafe = standard.replace(/\+/g, '-').replace(/\//g, '_');
    expect(urlSafe).not.toBe(standard);
    const fragmented = `  ${urlSafe.replace(/(.{4})/g, '$1\n\t')}  `;
    expect(fragmented).not.toBe(urlSafe);

    await input.fill(fragmented);
    await action.click();
    const output = studio.locator('.base64-output');
    await expect(output).toHaveValue(sample);
    await expect(output).toHaveAccessibleName('Decoded text');
    await expect(output).toHaveAttribute('dir', 'auto');

    // Standard alphabet, internal spaces and omitted padding round-trip Unicode.
    const unpadded = base64Utf8(UNICODE_SAMPLE).replace(/=+$/, '');
    await input.fill(`${unpadded.slice(0, 12)} ${unpadded.slice(12)}`);
    await action.click();
    await expect(output).toHaveValue(UNICODE_SAMPLE);
    await expect(studio.locator('.base64-error')).toHaveCount(0);
  });

  test('reports invalid Base64 and clears the error when the input changes', async ({ page }) => {
    const studio = studioFor(page);
    await chooseOperation(studio, 'Decode');
    const input = studio.locator('#base64-input');
    const action = studio.locator('.base64-action');

    for (const invalid of ['SGVsbG8*', 'A', 'TQ=', 'TQ==A']) {
      await input.fill(invalid);
      await action.click();
      const alert = studio.locator('.base64-error');
      await expect(alert).toBeVisible();
      await expect(alert).toHaveAttribute('role', 'alert');
      await expect(alert).toHaveText(
        'That isn’t valid Base64. Check for missing or extra characters.',
      );
      await expect(studio.locator('.base64-output')).toHaveCount(0);
      await expect(studio.locator('.base64-download')).toHaveCount(0);
    }

    await input.fill('SGVsbG8=');
    await expect(studio.locator('.base64-error')).toHaveCount(0);
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await action.click();
    await expect(studio.locator('.base64-output')).toHaveValue('Hello');
  });

  test('reports decoded bytes that are not valid UTF-8 separately', async ({ page }) => {
    const studio = studioFor(page);
    await chooseOperation(studio, 'Decode');
    await studio.locator('#base64-input').fill('//4=');
    await studio.locator('.base64-action').click();

    const alert = studio.locator('.base64-error');
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toHaveText(
      'These bytes are not valid UTF-8 text. Switch to File mode and decode to a file instead.',
    );
    await expect(studio.locator('.base64-output')).toHaveCount(0);
  });

  test('downloads text output as a .txt file', async ({ page }) => {
    const studio = studioFor(page);
    const sample = 'Text download sample 🌏';
    await studio.locator('#base64-input').fill(sample);
    await studio.locator('.base64-action').click();
    const expected = base64Utf8(sample);
    await expect(studio.locator('.base64-output')).toHaveValue(expected);

    const download = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(download.filename).toBe('base64-output.txt');
    expect(download.bytes.toString('utf8')).toBe(expected);
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies exact output, announces success, auto-resets and clears on reset', async ({
      page,
    }) => {
      const studio = studioFor(page);
      const sample = 'copy this exact value 🌏';
      const expected = base64Utf8(sample);

      await studio.locator('#base64-input').fill(sample);
      await studio.locator('.base64-action').click();
      await expect(studio.locator('.base64-output')).toHaveValue(expected);

      const copyButton = studio.locator('.base64-copy');
      await expect(copyButton).toHaveAccessibleName('Copy output');
      const status = studio.locator('.base64-copied');
      await expect(status).toHaveAttribute('role', 'status');
      await expect(status).toHaveAttribute('aria-live', 'polite');
      await expect(status).toHaveText('');
      await expect(studio.getByRole('button', { name: 'Download .txt', exact: true })).toHaveClass(
        /\bbase64-download\b/,
      );

      await copyButton.click();
      await expect(status).toHaveText('Output copied');
      await expect(copyButton).toHaveClass(/\bis-copied\b/);
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(expected);

      // The polite feedback clears itself after roughly two seconds.
      await expect(status).toHaveText('', { timeout: 6000 });
      await expect(copyButton).not.toHaveClass(/\bis-copied\b/);

      // Copy again, then switch operations: result, buttons and feedback all disappear.
      await copyButton.click();
      await expect(status).toHaveText('Output copied');
      await chooseOperation(studio, 'Decode');
      await expect(studio.locator('.base64-output')).toHaveCount(0);
      await expect(studio.locator('.base64-copy')).toHaveCount(0);
      await expect(studio.locator('.base64-copied')).toHaveCount(0);
      await expect(studio.locator('.base64-empty-title')).toBeVisible();

      await chooseOperation(studio, 'Encode');
      await expect(studio.locator('#base64-input')).toHaveValue(sample);
      await studio.locator('.base64-action').click();
      await expect(studio.locator('.base64-output')).toHaveValue(expected);
      await expect(studio.locator('.base64-copied')).toHaveText('');
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      const studio = await openStudio(page);
      await studio.locator('#base64-input').fill('uncopyable');
      await studio.locator('.base64-action').click();
      await expect(studio.locator('.base64-output')).toHaveValue(base64Utf8('uncopyable'));

      await studio.locator('.base64-copy').click();
      const alert = studio.locator('.base64-copy-error');
      await expect(alert).toBeVisible();
      await expect(alert).toHaveAttribute('role', 'alert');
      await expect(alert).toContainText(
        'Couldn’t copy automatically. Select the output and copy it manually.',
      );
      await expect(studio.locator('.base64-copied')).toHaveText('');
      await expect(studio.locator('.base64-output')).toHaveValue(base64Utf8('uncopyable'));
    });
  });

  test('encodes a local file, verifies against Buffer and downloads real .txt bytes', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await chooseMode(studio, 'File');

    const dropzone = studio.getByRole('button', { name: /Drop a file to encode/ });
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toBeEnabled();
    await expect(dropzone).toContainText('Choose a file');
    await expect(dropzone).toContainText('Any file type up to 25 MB · processed on your device');

    const input = studio.locator('#base64-file');
    await expect(input).toHaveAttribute('type', 'file');
    await expect(input).toBeHidden();
    expect(await input.getAttribute('accept')).toBeNull();
    await expect(studio.locator('.base64-action')).toBeDisabled();

    const photoPath = fixture('photo.jpg');
    const photoBytes = readFileSync(photoPath);
    const expected = photoBytes.toString('base64');
    await input.setInputFiles(photoPath);

    await expect(studio.locator('.base64-file-name')).toHaveText('photo.jpg');
    await expect(studio.locator('.base64-file-size')).toHaveText(/^\d+(?:\.\d+)? (?:B|KB|MB)$/);
    await expect(dropzone).toContainText('Choose another file');
    const action = studio.locator('.base64-action');
    await expect(action).toBeEnabled();
    await action.click();

    const output = studio.locator('.base64-output');
    await expect(output).toHaveValue(expected, { timeout: 15_000 });
    await expect(studio.locator('.base64-reading')).toHaveCount(0);
    await expect(studio.locator('.base64-copy')).toBeVisible();
    await expect(studio.locator('.base64-download')).toContainText('Download .txt');

    const download = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(download.filename).toBe('photo.jpg.base64.txt');
    expect(download.bytes.toString('utf8')).toBe(expected);
  });

  test('decodes a Base64 text file to bytes, edits the sanitized name and downloads', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await chooseMode(studio, 'File');
    await chooseOperation(studio, 'Decode');

    const dropzone = studio.getByRole('button', { name: /Drop a Base64 text file to decode/ });
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toContainText(
      'Supports .txt, .b64, or .base64 text files · up to 25 MB',
    );
    const input = studio.locator('#base64-file');
    expect(await input.getAttribute('accept')).toBeNull();
    await expect(studio.locator('.base64-action')).toBeDisabled();

    const photoBytes = readFileSync(fixture('photo.jpg'));
    const wrapped = photoBytes
      .toString('base64')
      .replace(/(.{76})/g, '$1\n');
    await input.setInputFiles({
      name: 'photo.jpg.base64.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(`\n${wrapped}\n\n`, 'utf8'),
    });
    await expect(studio.locator('.base64-file-name')).toHaveText('photo.jpg.base64.txt');
    const action = studio.locator('.base64-action');
    await expect(action).toBeEnabled();
    await expect(action).toContainText('Decode from Base64');
    await action.click();

    const nameInput = studio.locator('#base64-output-name');
    await expect(nameInput).toBeVisible({ timeout: 15_000 });
    await expect(nameInput).toHaveValue('photo.jpg');
    await expect(nameInput).toHaveAccessibleName('Decoded file name');
    await expect(studio.locator('#base64-output-name-hint')).toHaveText(
      'Used for the downloaded file. Unsafe characters are removed.',
    );
    await expect(studio.locator('.base64-download')).toContainText('Download decoded file');
    await expect(studio.locator('.base64-copy')).toHaveCount(0);

    const download = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(download.filename).toBe('photo.jpg');
    expect(Buffer.compare(download.bytes, photoBytes)).toBe(0);
    await expect(studio.locator('.base64-reading')).toHaveCount(0);

    // The editable name is sanitized before download and on blur.
    await nameInput.fill('../restored?.bin');
    await nameInput.blur();
    await expect(nameInput).toHaveValue('restored.bin');
    const renamed = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(renamed.filename).toBe('restored.bin');
    expect(Buffer.compare(renamed.bytes, photoBytes)).toBe(0);
  });

  test('long decoded filenames wrap inside the editable name field at every width', async ({
    page,
  }) => {
    const longName =
      'ein-sehr-langer-dateiname-fuer-die-pruefung-der-umgebrochenen-dateizeile.base64.txt';
    const expectedName = longName.replace(/\.base64\.txt$/, '');
    for (const { width, height } of [
      { width: 320, height: 844 },
      { width: 390, height: 844 },
      { width: 768, height: 900 },
      { width: 1440, height: 900 },
    ]) {
      const where = `${width}px`;
      await page.setViewportSize({ width, height });
      await page.goto('/tools/base64-encoder/', { waitUntil: 'load' });
      const studio = studioFor(page);
      await expect(studio).toBeVisible();
      await waitForHydration(page);
      await chooseMode(studio, 'File');
      await chooseOperation(studio, 'Decode');
      await studio.locator('#base64-file').setInputFiles({
        name: longName,
        mimeType: 'text/plain',
        buffer: Buffer.from('SGVsbG8='),
      });
      await studio.locator('.base64-action').click();
      const field = studio.locator('#base64-output-name');
      await expect(field).toHaveValue(expectedName, { timeout: 15_000 });
      await expect(field).toBeVisible();

      const measure = () =>
        field.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          const card = element.closest('.base64-result')!.getBoundingClientRect();
          return {
            tag: element.tagName,
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
            height: rect.height,
            left: rect.left,
            right: rect.right,
            bottom: rect.bottom,
            cardLeft: card.left,
            cardRight: card.right,
            cardBottom: card.bottom,
            documentWidth: document.documentElement.scrollWidth,
          };
        });
      let geometry = await measure();
      await expect
        .poll(
          async () => {
            geometry = await measure();
            return (
              geometry.scrollWidth <= geometry.clientWidth + 1 &&
              geometry.scrollHeight <= geometry.clientHeight + 1
            );
          },
          { message: `full decoded filename is visible without clipping at ${where}`, timeout: 3000 },
        )
        .toBe(true);
      expect(geometry.tag, `single-purpose name control at ${where}`).toBe('TEXTAREA');
      if (width !== 768) {
        expect(geometry.height, `name field grows for wrapped text at ${where}`).toBeGreaterThan(
          48,
        );
      }
      expect(geometry.left, `field left edge at ${where}`).toBeGreaterThanOrEqual(
        geometry.cardLeft - 0.5,
      );
      expect(geometry.right, `field right edge at ${where}`).toBeLessThanOrEqual(
        geometry.cardRight + 0.5,
      );
      expect(geometry.bottom, `field bottom edge at ${where}`).toBeLessThanOrEqual(
        geometry.cardBottom + 0.5,
      );
      expect(geometry.documentWidth, `document width at ${where}`).toBeLessThanOrEqual(width + 1);
      await expectLayoutFits(page);

      // The filename stays single-line: Enter must not insert a newline.
      await field.press('Enter');
      await expect(field).toHaveValue(expectedName);
    }
  });

  test('file decode accepts URL-safe whitespace-padded text and strips .b64 names', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await chooseMode(studio, 'File');
    await chooseOperation(studio, 'Decode');

    const sample = '??>?? ???> 🚀';
    const bytes = Buffer.from(sample, 'utf8');
    const urlSafeUnpadded = bytes
      .toString('base64')
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    await studio.locator('#base64-file').setInputFiles({
      name: 'payload.b64',
      mimeType: 'text/plain',
      buffer: Buffer.from(`${urlSafeUnpadded.slice(0, 7)}\r\n ${urlSafeUnpadded.slice(7)}\n`),
    });
    await studio.locator('.base64-action').click();
    await expect(studio.locator('#base64-output-name')).toHaveValue('payload', {
      timeout: 15_000,
    });

    const download = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(download.filename).toBe('payload');
    expect(Buffer.compare(download.bytes, bytes)).toBe(0);
  });

  test('rejects bad file types, empty files and oversized files with specific errors', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await chooseMode(studio, 'File');
    await chooseOperation(studio, 'Decode');
    const input = studio.locator('#base64-file');
    const action = studio.locator('.base64-action');

    // A binary image is not Base64 text.
    await input.setInputFiles(fixture('photo.jpg'));
    await expect(action).toBeEnabled();
    await action.click();
    const alert = studio.locator('.base64-error');
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toContainText('Couldn’t find Base64 text in that file.');
    await expect(studio.locator('#base64-output-name')).toHaveCount(0);

    // A text file whose content is not Base64 is rejected the same way, and choosing
    // another file clears the previous error.
    await input.setInputFiles({
      name: 'plain.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('This is prose, not Base64!'),
    });
    await expect(studio.locator('.base64-error')).toHaveCount(0);
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await action.click();
    await expect(studio.locator('.base64-error')).toContainText(
      'Couldn’t find Base64 text in that file.',
    );

    // An empty text file has no Base64 to decode.
    await input.setInputFiles({ name: 'empty.txt', mimeType: 'text/plain', buffer: Buffer.alloc(0) });
    await action.click();
    await expect(studio.locator('.base64-error')).toContainText(
      'Couldn’t find Base64 text in that file.',
    );

    // Oversized files are rejected before reading, in both operations.
    await chooseOperation(studio, 'Encode');
    await page.evaluate((size) => {
      const fileInput = document.querySelector<HTMLInputElement>('#base64-file');
      if (!fileInput) throw new Error('missing file input');
      const file = new File([new Uint8Array(size)], 'huge.bin', {
        type: 'application/octet-stream',
      });
      const transfer = new DataTransfer();
      transfer.items.add(file);
      fileInput.files = transfer.files;
      fileInput.dispatchEvent(new Event('change', { bubbles: true }));
    }, MAX_FILE_BYTES + 1);
    await expect(studio.locator('.base64-file-name')).toHaveText('huge.bin');
    await expect(action).toBeEnabled();
    await action.click();
    await expect(studio.locator('.base64-error')).toHaveText('That file is larger than 25 MB.');
    await expect(studio.locator('.base64-reading')).toHaveCount(0);
    await expect(studio.locator('.base64-output')).toHaveCount(0);
  });

  test('clears results and copy state on input, operation and mode changes', async ({ page }) => {
    const studio = studioFor(page);
    const input = studio.locator('#base64-input');
    const action = studio.locator('.base64-action');

    await input.fill('abc');
    await action.click();
    await expect(studio.locator('.base64-output')).toHaveValue('YWJj');
    await expect(studio.locator('.base64-copy')).toBeVisible();

    // Typing new input clears the old result immediately.
    await input.fill('abcd');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('.base64-copy')).toHaveCount(0);
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await action.click();
    await expect(studio.locator('.base64-output')).toHaveValue('YWJjZA==');

    // Switching operations clears the result but keeps the text ready for the other operation.
    await chooseOperation(studio, 'Decode');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await expect(input).toHaveValue('abcd');
    await chooseOperation(studio, 'Encode');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await action.click();
    await expect(studio.locator('.base64-output')).toHaveValue('YWJjZA==');

    // Switching modes clears result and any selected file.
    await chooseMode(studio, 'File');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('#base64-input')).toHaveCount(0);
    await expect(studio.locator('#base64-file')).toBeAttached();
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await expect(action).toBeDisabled();

    await studio.locator('#base64-file').setInputFiles(fixture('notes.txt'));
    await expect(studio.locator('.base64-file-name')).toHaveText('notes.txt');
    await expect(action).toBeEnabled();
    await action.click();
    await expect(studio.locator('.base64-output')).toHaveValue(
      readFileSync(fixture('notes.txt')).toString('base64'),
    );

    await chooseMode(studio, 'Text');
    await expect(studio.locator('.base64-output')).toHaveCount(0);
    await expect(studio.locator('#base64-input')).toHaveValue('abcd');
    await expect(studio.locator('.base64-empty-title')).toBeVisible();
    await expect(action).toBeEnabled();

    await chooseMode(studio, 'File');
    await expect(studio.locator('.base64-file-name')).toHaveCount(0);
    await expect(action).toBeDisabled();
    await expect(dropzoneTitle(studio)).toHaveText('Drop a file to encode');
  });

  test('converts locally without uploads or third-party requests beyond the analytics loader', async ({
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
    await chooseMode(studio, 'File');
    const notesPath = fixture('notes.txt');
    await studio.locator('#base64-file').setInputFiles(notesPath);
    await studio.locator('.base64-action').click();
    const notesBytes = readFileSync(notesPath);
    await expect(studio.locator('.base64-output')).toHaveValue(notesBytes.toString('base64'));
    const download = await clickAndDownload(page, () =>
      studio.locator('.base64-download').click(),
    );
    expect(download.filename).toBe('notes.txt.base64.txt');
    expect(download.bytes.toString('utf8')).toBe(notesBytes.toString('base64'));

    expect(uploads).toEqual([]);
    expect(external).toEqual([]);
  });

  test.describe('mobile layout', () => {
    for (const width of [390, 320]) {
      test(`fits at ${width}px without horizontal overflow`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const studio = await openStudio(page);
        await expectLayoutFits(page);

        // Long text result and both action buttons.
        await studio.locator('#base64-input').fill(UNICODE_SAMPLE);
        await studio.locator('.base64-action').click();
        await expect(studio.locator('.base64-output')).toHaveValue(base64Utf8(UNICODE_SAMPLE));
        await expectLayoutFits(page);

        // File panels, dropzone, error message and editable output filename.
        await chooseMode(studio, 'File');
        await expectLayoutFits(page);
        await studio.locator('#base64-file').setInputFiles({
          name: 'a very long file name that should wrap safely.base64.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('SGVsbG8='),
        });
        await chooseOperation(studio, 'Decode');
        await expectLayoutFits(page);
        await studio.locator('.base64-action').click();
        await expect(studio.locator('#base64-output-name')).toHaveValue(
          'a very long file name that should wrap safely',
        );
        await expectLayoutFits(page);

        // Error state while a file is selected.
        await chooseOperation(studio, 'Encode');
        await studio.locator('.base64-action').click();
        await expect(studio.locator('.base64-output')).toHaveValue(
          Buffer.from('SGVsbG8=').toString('base64'),
        );
        await expectLayoutFits(page);
      });
    }

    test('keeps logical layout in forced RTL at 320px', async ({ page }) => {
      await page.setViewportSize({ width: 320, height: 844 });
      const studio = await openStudio(page);
      await page.evaluate(() => {
        document.documentElement.dir = 'rtl';
        document.documentElement.lang = 'ar';
      });

      await studio.locator('#base64-input').fill(UNICODE_SAMPLE);
      await studio.locator('.base64-action').click();
      await expect(studio.locator('.base64-output')).toHaveValue(base64Utf8(UNICODE_SAMPLE));
      await expectLayoutFits(page);

      await chooseMode(studio, 'File');
      await chooseOperation(studio, 'Decode');
      await expect(studio.getByRole('heading', { name: 'Decoded file' })).toBeVisible();
      await studio.locator('#base64-file').setInputFiles({
        name: 'payload.base64',
        mimeType: 'text/plain',
        buffer: Buffer.from('SGVsbG8='),
      });
      await studio.locator('.base64-action').click();
      await expect(studio.locator('#base64-output-name')).toHaveValue('payload');
      await expectLayoutFits(page);
    });
  });
});

function dropzoneTitle(studio: Locator): Locator {
  return studio.locator('.base64-dropzone-title');
}
