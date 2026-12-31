import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import en from '../../src/i18n/en';
import { clickAndDownload, waitForIslandHydration } from './support';

const MESSAGES = en as Record<string, string>;

async function makePdf(widths: readonly number[]): Promise<Buffer> {
  const doc = await PDFDocument.create();
  widths.forEach((width, index) => doc.addPage([width, 200 + index]));
  return Buffer.from(await doc.save({ useObjectStreams: false }));
}

async function widthsOf(bytes: Buffer): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((page) => page.getSize().width);
}

async function openStudio(page: Page): Promise<void> {
  await page.goto('/tools/pdf-toolkit/');
  await expect(page.locator('.studio')).toBeVisible();
  await waitForIslandHydration(page, '.studio');
}

async function upload(page: Page, files: readonly { name: string; bytes: Buffer }[]): Promise<void> {
  await page.locator('input[type="file"]').setInputFiles(
    files.map((file) => ({ name: file.name, mimeType: 'application/pdf', buffer: file.bytes })),
  );
}

test.describe('PDF Toolkit', () => {
  test('lists PDFs with page counts, merges them and downloads real output', async ({ page }) => {
    await openStudio(page);
    await upload(page, [
      { name: 'two-pages.pdf', bytes: await makePdf([100, 101]) },
      { name: 'one-page.pdf', bytes: await makePdf([200]) },
    ]);

    const rows = page.locator('.pdf-file');
    await expect(rows).toHaveCount(2);
    await expect(rows.first()).toContainText('two-pages.pdf');
    await expect(rows.first()).toContainText('2 pages');
    await expect(rows.nth(1)).toContainText('one-page.pdf');
    await expect(rows.nth(1)).toContainText(/1 pages?/);

    await page.getByRole('button', { name: MESSAGES['pdf.action'], exact: true }).click();
    await expect(page.locator('.pdf-result-card')).toContainText('3 pages');
    await expect(page.locator('.pdf-result-card')).toContainText('merged.pdf');

    const download = await clickAndDownload(page, async () => {
      await page.getByRole('button', { name: MESSAGES['pdf.download'], exact: true }).click();
    });
    expect(download.filename).toMatch(/\.pdf$/);
    expect(await widthsOf(download.bytes)).toEqual([100, 101, 200]);

    await page.getByRole('button', { name: 'Remove one-page.pdf' }).click();
    await expect(rows).toHaveCount(1);
    await expect(page.locator('.pdf-result-card')).toHaveCount(0);

    await page.getByRole('button', { name: MESSAGES['pdf.clearFiles'], exact: true }).click();
    await expect(rows).toHaveCount(0);
    await expect(page.locator('.pdf-no-files')).toBeVisible();
  });

  test('extracts, reorders, deletes and rotates pages locally', async ({ page }) => {
    await openStudio(page);
    await upload(page, [{ name: 'three-pages.pdf', bytes: await makePdf([100, 101, 102]) }]);
    const action = page.getByRole('button', { name: MESSAGES['pdf.action'], exact: true });
    const download = async () =>
      clickAndDownload(page, async () => {
        await page.getByRole('button', { name: MESSAGES['pdf.download'], exact: true }).click();
      });

    await page.getByRole('button', { name: MESSAGES['pdf.modeExtract'], exact: true }).click();
    await page.locator('#pdf-page-order').fill('1,3');
    await action.click();
    await expect(page.locator('.pdf-result-card')).toContainText('2 pages');
    expect(await widthsOf((await download()).bytes)).toEqual([100, 102]);

    await page.getByRole('button', { name: MESSAGES['pdf.modeReorder'], exact: true }).click();
    await expect(page.locator('.pdf-result-card')).toHaveCount(0);
    await page.locator('#pdf-page-order').fill('3,1,2');
    await action.click();
    await expect(page.locator('.pdf-result-card')).toContainText('3 pages');
    expect(await widthsOf((await download()).bytes)).toEqual([102, 100, 101]);

    await page.getByRole('button', { name: MESSAGES['pdf.modeDelete'], exact: true }).click();
    await page.locator('#pdf-delete-pages').fill('2');
    await action.click();
    await expect(page.locator('.pdf-result-card')).toContainText('2 pages');
    expect(await widthsOf((await download()).bytes)).toEqual([100, 102]);

    await page.getByRole('button', { name: MESSAGES['pdf.modeRotate'], exact: true }).click();
    await page.getByRole('button', { name: MESSAGES['pdf.rotate90'], exact: true }).click();
    await action.click();
    await expect(page.locator('.pdf-result-card')).toContainText('3 pages');
    const rotated = await PDFDocument.load((await download()).bytes);
    expect(rotated.getPages().map((item) => item.getRotation().angle)).toEqual([90, 90, 90]);
  });

  test('reports invalid files and invalid page selections as alerts', async ({ page }) => {
    await openStudio(page);
    await page.locator('input[type="file"]').setInputFiles({
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not a pdf'),
    });
    await expect(page.locator('.pdf-file-error')).toContainText(MESSAGES['pdf.errorInvalidFile']!);
    await expect(page.locator('.pdf-file')).toHaveCount(0);

    await upload(page, [{ name: 'three-pages.pdf', bytes: await makePdf([100, 101, 102]) }]);
    await page.getByRole('button', { name: MESSAGES['pdf.modeExtract'], exact: true }).click();
    await page.locator('#pdf-page-order').fill('9');
    await page.getByRole('button', { name: MESSAGES['pdf.action'], exact: true }).click();
    await expect(page.locator('.pdf-action-error')).toContainText(MESSAGES['pdf.errorInvalidPages']!);
    await expect(page.locator('.pdf-result-card')).toHaveCount(0);

    await page.getByRole('button', { name: MESSAGES['pdf.modeDelete'], exact: true }).click();
    await page.locator('#pdf-delete-pages').fill('1-3');
    await page.getByRole('button', { name: MESSAGES['pdf.action'], exact: true }).click();
    await expect(page.locator('.pdf-action-error')).toContainText(MESSAGES['pdf.errorEmptyResult']!);
  });
});
