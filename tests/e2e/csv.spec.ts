import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import {
  clickAndDownload,
  expectLayoutFits,
  waitForIslandHydration,
} from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'CSV ↔ JSON Converter' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/csv-json-converter/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.csv-studio .kit-action');
  return studio;
}

function directionGroup(studio: Locator): Locator {
  return studio.getByRole('group', { name: 'Conversion direction' });
}

async function chooseDirection(studio: Locator, label: 'CSV → JSON' | 'JSON → CSV'): Promise<void> {
  await directionGroup(studio).getByRole('button', { name: label, exact: true }).click();
}

async function chooseDelimiter(studio: Locator, label: string): Promise<void> {
  await studio.locator('#csv-delimiter').click();
  await studio.getByRole('option', { name: label, exact: true }).click();
}

const CSV_SAMPLE = [
  'name,note,age',
  '"Smith, Jane","She said ""hi""",42',
  'Bob,"line1',
  'line2",7',
  '',
].join('\r\n');

const CSV_JSON = JSON.stringify(
  [
    { name: 'Smith, Jane', note: 'She said "hi"', age: '42' },
    { name: 'Bob', note: 'line1\nline2', age: '7' },
  ],
  null,
  2,
);

const JSON_SAMPLE = JSON.stringify([
  { name: 'Ada', tags: ['a', 'b'] },
  { name: 'Bob', age: 3, extra: { x: 1 } },
]);

const CSV_EXPECTED =
  'name,tags,age,extra\r\nAda,"[""a"",""b""]",,\r\nBob,,3,"{""x"":1}"\r\n';
const display = (csv: string) => csv.replace(/\r\n/g, '\n');

test.describe('CSV ↔ JSON Converter', () => {
  test('starts in CSV → JSON mode with controls, compact dropzone, and local notice', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    await expect(input).toBeVisible();
    await expect(input).toHaveValue('');
    await expect(input).toHaveAccessibleName('CSV input');
    await expect(input).toHaveAttribute('placeholder', 'Paste CSV data or drop a .csv file…');
    await expect(input).toHaveAttribute('dir', 'ltr');

    const modes = directionGroup(studio);
    await expect(modes.getByRole('button', { name: 'CSV → JSON', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(modes.getByRole('button', { name: 'JSON → CSV', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );

    await expect(studio.locator('#csv-delimiter')).toHaveText('Comma (,)');
    await expect(studio.locator('#csv-header')).toBeChecked();
    await expect(
      studio.getByRole('checkbox', { name: 'First row contains column names' }),
    ).toBeChecked();

    const fileInput = studio.locator('#csv-file');
    await expect(fileInput).toBeHidden();
    await expect(fileInput).toHaveAttribute('type', 'file');
    expect(await fileInput.getAttribute('accept')).toBe('.csv,.json,text/csv,application/json');
    const dropzone = studio.locator('.csv-dropzone');
    await expect(dropzone).toBeVisible();
    await expect(dropzone).toContainText('Choose a file');
    await expect(dropzone).toContainText('or drop a .csv or .json file up to 1 MB');

    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your converted data will appear here',
    );
    await expect(studio.locator('.kit-empty-body')).toContainText(
      'Paste CSV or JSON, choose the direction and options, then select Convert.',
    );
    await expect(studio.getByRole('button', { name: 'Convert', exact: true })).toBeEnabled();
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
    await expect(studio.locator('.kit-notice')).toContainText(
      'Conversion runs locally in your browser. Files and text are never uploaded, logged, or stored.',
    );
    await expect(studio.locator('select, input[type="color"], input[type="date"]')).toHaveCount(0);
  });

  test('converts CSV with quoted fields and embedded newlines to JSON and downloads real bytes', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');

    await input.fill(CSV_SAMPLE);
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toBeVisible();
    await expect(output).toHaveValue(CSV_JSON);
    await expect(output).toHaveAttribute('readonly', '');
    await expect(output).toHaveAttribute('dir', 'ltr');
    await expect(output).toHaveAccessibleName('Converted output');
    expect(JSON.parse(await output.inputValue())).toEqual([
      { name: 'Smith, Jane', note: 'She said "hi"', age: '42' },
      { name: 'Bob', note: 'line1\nline2', age: '7' },
    ]);
    await expect(studio.locator('.kit-result-meta')).toHaveText('2 rows · 3 columns');
    await expect(studio.locator('.kit-empty')).toHaveCount(0);

    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download JSON', exact: true }).click(),
    );
    expect(download.filename).toBe('converted.json');
    expect(download.bytes.toString('utf8')).toBe(CSV_JSON);
    expect(JSON.parse(download.bytes.toString('utf8'))).toEqual(JSON.parse(CSV_JSON));

    // Turning the header option off clears the old output and generates column keys.
    await studio.locator('#csv-header').uncheck();
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toBeVisible();
    const withoutHeader = JSON.parse(await output.inputValue()) as Array<Record<string, string>>;
    expect(withoutHeader).toHaveLength(3);
    expect(withoutHeader[0]).toEqual({ column1: 'name', column2: 'note', column3: 'age' });
    expect(withoutHeader[1]).toEqual({
      column1: 'Smith, Jane',
      column2: 'She said "hi"',
      column3: '42',
    });
    await expect(studio.locator('.kit-result-meta')).toHaveText('3 rows · 3 columns');
  });

  test('converts JSON with missing keys and nested values to CSV and downloads real bytes', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');

    await chooseDirection(studio, 'JSON → CSV');
    await expect(input).toHaveValue('');
    await expect(input).toHaveAccessibleName('JSON input');
    await expect(input).toHaveAttribute('placeholder', 'Paste a JSON array of objects…');
    await expect(studio.locator('#csv-header')).toHaveCount(0);
    await expect(directionGroup(studio).getByRole('button', { name: 'JSON → CSV', exact: true }))
      .toHaveAttribute('aria-pressed', 'true');

    await input.fill(JSON_SAMPLE);
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toBeVisible();
    await expect(output).toHaveValue(display(CSV_EXPECTED));
    await expect(studio.locator('.kit-result-meta')).toHaveText('2 rows · 4 columns');
    await expect(studio.getByRole('button', { name: 'Download CSV', exact: true })).toBeVisible();

    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download CSV', exact: true }).click(),
    );
    expect(download.filename).toBe('converted.csv');
    expect(download.bytes.toString('utf8')).toBe(CSV_EXPECTED);
    expect(download.bytes.toString('utf8').endsWith('\r\n')).toBe(true);
  });

  test('honours semicolon delimiters in both directions and clears stale output', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');

    await chooseDelimiter(studio, 'Semicolon (;)');
    await expect(studio.locator('#csv-delimiter')).toHaveText('Semicolon (;)');
    await input.fill('a;b\r\n1;2\r\n');
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toBeVisible();
    expect(JSON.parse(await output.inputValue())).toEqual([{ a: '1', b: '2' }]);
    await expect(studio.locator('.kit-result-meta')).toHaveText('1 rows · 2 columns');

    // Changing the delimiter clears the previous output until Convert runs again.
    await chooseDelimiter(studio, 'Pipe (|)');
    await expect(studio.locator('#csv-delimiter')).toHaveText('Pipe (|)');
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await chooseDelimiter(studio, 'Semicolon (;)');
    await input.fill('a;b\r\n1;2\r\n');
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toHaveValue('[\n  {\n    "a": "1",\n    "b": "2"\n  }\n]');

    await chooseDirection(studio, 'JSON → CSV');
    await expect(studio.locator('#csv-delimiter')).toHaveText('Semicolon (;)');
    await input.fill('[{"a":1,"b":"x;y"}]');
    await studio.getByRole('button', { name: 'Convert', exact: true }).click();
    await expect(output).toHaveValue('a;b\n1;"x;y"\n');
    await expect(studio.locator('.kit-result-meta')).toHaveText('1 rows · 2 columns');
  });

  test('reports empty input, malformed quotes, and JSON validation errors', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');
    const convert = studio.getByRole('button', { name: 'Convert', exact: true });
    const alert = studio.locator('.kit-error-box[role="alert"]');

    await convert.click();
    await expect(alert).toContainText('Paste some CSV or JSON first.');
    await expect(studio.locator('.kit-empty')).toHaveCount(0);

    await input.fill('a,b\r\n"unterminated,2');
    await convert.click();
    await expect(alert).toContainText(
      'The CSV has an unterminated quoted field or text after a closing quote.',
    );
    await expect(output).toHaveCount(0);

    await input.fill('a,b\r\n"closed"junk,2');
    await convert.click();
    await expect(alert).toContainText(
      'The CSV has an unterminated quoted field or text after a closing quote.',
    );

    await chooseDirection(studio, 'JSON → CSV');
    await expect(alert).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await input.fill('{bad');
    await convert.click();
    await expect(alert).toContainText('That input isn’t valid JSON. Check the syntax and try again.');

    await input.fill('{"a":1}');
    await convert.click();
    await expect(alert).toContainText('JSON input must be an array of objects.');

    await input.fill('[{"a":1},2]');
    await convert.click();
    await expect(alert).toContainText('JSON input must be an array of objects.');

    await input.fill('[]');
    await convert.click();
    await expect(alert).toContainText('The JSON array is empty. Add at least one object to convert.');

    // Editing clears the error; a valid array converts again.
    await input.fill('[{"a":1}]');
    await expect(alert).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await convert.click();
    await expect(output).toHaveValue('a\n1\n');
  });

  test('loads local CSV and JSON files through the hidden input and rejects oversized files', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');
    const fileInput = studio.locator('#csv-file');
    const convert = studio.getByRole('button', { name: 'Convert', exact: true });

    await fileInput.setInputFiles({
      name: 'people.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('name,city\nAna,Lisbon\n', 'utf8'),
    });
    await expect(input).toHaveValue('name,city\nAna,Lisbon\n');
    await expect(studio.locator('.csv-dropzone-title')).toHaveText('people.csv');
    await convert.click();
    await expect(output).toHaveValue('[\n  {\n    "name": "Ana",\n    "city": "Lisbon"\n  }\n]');
    await expect(studio.locator('.kit-result-meta')).toHaveText('1 rows · 2 columns');

    await studio.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(input).toHaveValue('');
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.csv-dropzone-title')).toHaveText('Choose a file');

    // Files over the character budget are rejected before reading.
    await fileInput.setInputFiles({
      name: 'huge.csv',
      mimeType: 'text/csv',
      buffer: Buffer.alloc(1_000_001, 0x61),
    });
    await expect(studio.locator('.kit-error-box[role="alert"]')).toContainText(
      'That input is longer than 1,000,000 characters. Shorten it and try again.',
    );
    await expect(input).toHaveValue('');
    await expect(output).toHaveCount(0);

    await chooseDirection(studio, 'JSON → CSV');
    await expect(studio.locator('.kit-error-box[role="alert"]')).toHaveCount(0);
    await fileInput.setInputFiles({
      name: 'records.json',
      mimeType: 'application/json',
      buffer: Buffer.from('[{"x":1}]', 'utf8'),
    });
    await expect(input).toHaveValue('[{"x":1}]');
    await expect(studio.locator('.csv-dropzone-title')).toHaveText('records.json');
    await convert.click();
    await expect(output).toHaveValue('x\n1\n');
    await expect(studio.locator('.kit-result-meta')).toHaveText('1 rows · 1 columns');
  });

  test('clears results, errors, and file selection on direction changes and Clear', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#csv-input');
    const output = studio.locator('#csv-output');
    const convert = studio.getByRole('button', { name: 'Convert', exact: true });
    const clear = studio.getByRole('button', { name: 'Clear', exact: true });

    await input.fill('a,b\r\n1,2\r\n');
    await convert.click();
    await expect(output).toBeVisible();
    await expect(clear).toBeEnabled();

    // Typing new input clears the previous result immediately.
    await input.fill('a,b\r\n3,4\r\n');
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await convert.click();
    await expect(output).toHaveValue('[\n  {\n    "a": "3",\n    "b": "4"\n  }\n]');

    // Switching direction clears the input, output, errors, and any selected file.
    await chooseDirection(studio, 'JSON → CSV');
    await expect(input).toHaveValue('');
    await expect(output).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await chooseDirection(studio, 'CSV → JSON');
    await expect(studio.locator('#csv-header')).toBeChecked();
    await expect(input).toHaveValue('');

    await studio.locator('#csv-file').setInputFiles({
      name: 'notes.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from('k,v\r\na,1\r\n', 'utf8'),
    });
    await expect(studio.locator('.csv-dropzone-title')).toHaveText('notes.csv');
    await expect(input).toHaveValue('k,v\na,1\n');
    await convert.click();
    await expect(output).toBeVisible();
    await chooseDirection(studio, 'JSON → CSV');
    await expect(studio.locator('.csv-dropzone-title')).toHaveText('Choose a file');
    await expect(input).toHaveValue('');

    await chooseDirection(studio, 'CSV → JSON');
    await input.fill('broken');
    await input.fill('a,b\r\n1,2\r\n');
    await convert.click();
    await expect(output).toBeVisible();
    await clear.click();
    await expect(input).toHaveValue('');
    await expect(output).toHaveCount(0);
    await expect(studio.locator('[role="alert"]')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(clear).toBeDisabled();
  });

  test.describe('copying', () => {
    test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

    test('copies the converted output exactly with feedback', async ({ page }) => {
      const studio = await openStudio(page);
      const status = studio.locator('.kit-status');
      await studio.locator('#csv-input').fill(CSV_SAMPLE);
      await studio.getByRole('button', { name: 'Convert', exact: true }).click();
      await expect(studio.locator('#csv-output')).toHaveValue(CSV_JSON);
      await expect(status).toHaveText('');

      const copy = studio.getByRole('button', { name: 'Copy', exact: true });
      await copy.click();
      await expect(status).toHaveText('Copied');
      await expect(copy).toHaveClass(/is-copied/);
      await expect
        .poll(() => page.evaluate(() => navigator.clipboard.readText()))
        .toBe(CSV_JSON);

      await expect(status).toHaveText('', { timeout: 6000 });
      await expect(copy).not.toHaveClass(/is-copied/);

      await copy.click();
      await expect(status).toHaveText('Copied');
      await studio.locator('#csv-input').fill('x,y\r\n1,2\r\n');
      await expect(status).toHaveText('');
      await expect(studio.locator('#csv-output')).toHaveCount(0);
    });

    test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
      const studio = await openStudio(page);
      await studio.locator('#csv-input').fill('a,b\r\n1,2\r\n');
      await studio.getByRole('button', { name: 'Convert', exact: true }).click();
      await expect(studio.locator('#csv-output')).toBeVisible();

      await page.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
        Document.prototype.execCommand = () => false;
      });
      await studio.getByRole('button', { name: 'Copy', exact: true }).click();
      await expect(studio.locator('.kit-error-box[role="alert"]')).toContainText(
        'Couldn’t copy automatically. Select the value and copy it manually.',
      );
      await expect(studio.locator('.kit-status')).toHaveText('');
      await expect(studio.locator('#csv-output')).toBeVisible();
    });
  });

  test.describe('mobile layout', () => {
    for (const width of [390, 320]) {
      test(`fits at ${width}px in both directions`, async ({ page }) => {
        await page.setViewportSize({ width, height: 844 });
        const studio = await openStudio(page);
        await expectLayoutFits(page);

        await studio.locator('#csv-input').fill(CSV_SAMPLE);
        await studio.getByRole('button', { name: 'Convert', exact: true }).click();
        await expect(studio.locator('#csv-output')).toBeVisible();
        await expectLayoutFits(page);

        await chooseDirection(studio, 'JSON → CSV');
        await studio.locator('#csv-input').fill(JSON_SAMPLE);
        await studio.getByRole('button', { name: 'Convert', exact: true }).click();
        await expect(studio.locator('#csv-output')).toHaveValue(display(CSV_EXPECTED));
        await expectLayoutFits(page);

        await studio.locator('#csv-file').setInputFiles({
          name: 'a very long file name that should wrap safely.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from('a,b\r\n1,2\r\n', 'utf8'),
        });
        await expect(studio.locator('.csv-dropzone-title')).toContainText(
          'a very long file name that should wrap safely.csv',
        );
        await expectLayoutFits(page);
      });
    }
  });
});
