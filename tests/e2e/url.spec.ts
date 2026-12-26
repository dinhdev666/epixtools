import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { waitForIslandHydration } from './support';

const studioFor = (page: Page): Locator =>
  page.getByRole('region', { name: 'URL Encoder & Decoder' });

async function openStudio(page: Page): Promise<Locator> {
  await page.goto('/tools/url-encoder/');
  const studio = studioFor(page);
  await expect(studio).toBeVisible();
  await waitForIslandHydration(page, '.url-studio #url-input');
  return studio;
}

const ENCODED_URL =
  'https%3A%2F%2Fexample.com%2Fcaf%C3%A9%3Fq%3Da%20b%26x%3D1%23top';
const FULL_ENCODED_URL = 'https://example.com/caf%C3%A9?q=a%20b&x=1#top';

test.describe('URL Encoder & Decoder', () => {
  test('starts empty with query component mode, disabled actions, and visible notice', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    await expect(studio.locator('#url-input')).toHaveValue('');
    await expect(studio.locator('.kit-empty-title')).toHaveText(
      'Your encoded or decoded text will appear here',
    );

    const modes = studio.getByRole('group', { name: 'Encoding mode' });
    await expect(
      modes.getByRole('button', { name: 'Query component', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await expect(modes.getByRole('button', { name: 'Full URL', exact: true })).toHaveAttribute(
      'aria-pressed',
      'false',
    );
    await expect(studio.locator('.kit-hint')).toContainText(
      'Query component encodes reserved characters',
    );

    await expect(studio.getByRole('button', { name: 'Encode', exact: true })).toBeDisabled();
    await expect(studio.getByRole('button', { name: 'Decode', exact: true })).toBeDisabled();
    await expect(
      studio.getByRole('button', { name: 'Use result as input', exact: true }),
    ).toBeDisabled();
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeDisabled();
    await expect(studio.locator('select')).toHaveCount(0);
    await expect(studio.locator('.kit-notice')).toContainText(
      'Encoding and decoding happen entirely in your browser.',
    );
  });

  test('encodes and decodes component and full URL text across mode changes', async ({ page }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#url-input');
    const encode = studio.getByRole('button', { name: 'Encode', exact: true });
    const decode = studio.getByRole('button', { name: 'Decode', exact: true });
    const modes = studio.getByRole('group', { name: 'Encoding mode' });
    const componentMode = modes.getByRole('button', { name: 'Query component', exact: true });
    const fullMode = modes.getByRole('button', { name: 'Full URL', exact: true });
    const original = 'https://example.com/café?q=a b&x=1#top';

    await input.fill(original);
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue(ENCODED_URL);
    await expect(studio.getByRole('status')).toHaveText('');

    await fullMode.click();
    await expect(fullMode).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('#url-result')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue(FULL_ENCODED_URL);

    await componentMode.click();
    await expect(studio.locator('#url-result')).toHaveCount(0);
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue(ENCODED_URL);

    await input.fill(ENCODED_URL);
    await decode.click();
    await expect(studio.locator('#url-result')).toHaveValue(original);

    await fullMode.click();
    await input.fill(FULL_ENCODED_URL);
    await decode.click();
    await expect(studio.locator('#url-result')).toHaveValue(original);

    await fullMode.click();
    await componentMode.click();
    await input.fill('hello world & more=1');
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue(
      'hello%20world%20%26%20more%3D1',
    );
    await fullMode.click();
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue(
      'hello%20world%20&%20more=1',
    );
  });

  test('reports malformed escapes and oversized input, then recovers on the next action', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#url-input');
    const encode = studio.getByRole('button', { name: 'Encode', exact: true });
    const decode = studio.getByRole('button', { name: 'Decode', exact: true });

    await input.fill('%E0%A4%A');
    await decode.click();
    await expect(studio.getByRole('alert')).toHaveText(
      'This text contains an incomplete or invalid percent sequence, such as a lone % or broken UTF-8.',
    );
    await expect(studio.locator('#url-result')).toHaveCount(0);
    await expect(
      studio.getByRole('button', { name: 'Use result as input', exact: true }),
    ).toBeDisabled();
    await expect(studio.getByRole('button', { name: 'Clear', exact: true })).toBeEnabled();

    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue('%25E0%25A4%25A');
    await expect(studio.getByRole('alert')).toHaveCount(0);

    await studio.getByRole('button', { name: 'Clear', exact: true }).click();
    await expect(input).toHaveValue('');
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await input.fill('a'.repeat(100_001));
    await encode.click();
    await expect(studio.getByRole('alert')).toHaveText(
      'That text is longer than 100,000 characters. Shorten it and try again.',
    );
    await expect(studio.locator('#url-result')).toHaveCount(0);

    await input.fill('hello world');
    await expect(studio.getByRole('alert')).toHaveCount(0);
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue('hello%20world');
  });

  test('swaps the result into the input, resets on edits, and clears the studio', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#url-input');
    const encode = studio.getByRole('button', { name: 'Encode', exact: true });
    const decode = studio.getByRole('button', { name: 'Decode', exact: true });
    const swap = studio.getByRole('button', { name: 'Use result as input', exact: true });
    const clear = studio.getByRole('button', { name: 'Clear', exact: true });

    await input.fill('hello world');
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue('hello%20world');
    await expect(swap).toBeEnabled();

    await swap.click();
    await expect(input).toHaveValue('hello%20world');
    await expect(studio.locator('#url-result')).toHaveCount(0);
    await expect(swap).toBeDisabled();
    await expect(studio.locator('.kit-empty-title')).toBeVisible();

    await decode.click();
    await expect(studio.locator('#url-result')).toHaveValue('hello world');

    await input.fill('changed');
    await expect(studio.locator('#url-result')).toHaveCount(0);
    await expect(studio.locator('.kit-empty-title')).toBeVisible();
    await expect(swap).toBeDisabled();

    await clear.click();
    await expect(input).toHaveValue('');
    await expect(encode).toBeDisabled();
    await expect(decode).toBeDisabled();
    await expect(clear).toBeDisabled();
  });
});

test.describe('URL copy', () => {
  test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

  test('copies the result with feedback that resets after the timeout and on the next action', async ({
    page,
  }) => {
    const studio = await openStudio(page);
    const input = studio.locator('#url-input');
    const encode = studio.getByRole('button', { name: 'Encode', exact: true });

    await input.fill('café au lait');
    await encode.click();
    await expect(studio.locator('#url-result')).toHaveValue('caf%C3%A9%20au%20lait');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('Copied');
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toBe('caf%C3%A9%20au%20lait');

    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible({
      timeout: 5000,
    });
    await expect(studio.getByRole('status')).toHaveText('');

    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('button', { name: 'Copied', exact: true })).toBeVisible();
    await encode.click();
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
    await expect(studio.getByRole('status')).toHaveText('');
    await expect(studio.locator('#url-result')).toHaveValue('caf%C3%A9%20au%20lait');
  });

  test('shows the copy error alert when both clipboard paths fail', async ({ page }) => {
    const studio = await openStudio(page);
    await studio.locator('#url-input').fill('hello world');
    await studio.getByRole('button', { name: 'Encode', exact: true }).click();
    await expect(studio.locator('#url-result')).toHaveValue('hello%20world');

    await page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
      Document.prototype.execCommand = () => false;
    });
    await studio.getByRole('button', { name: 'Copy', exact: true }).click();
    await expect(studio.getByRole('alert')).toContainText(
      'Couldn’t copy automatically. Select the value and copy it manually.',
    );
    await expect(studio.locator('#url-result')).toHaveValue('hello%20world');
    await expect(studio.getByRole('button', { name: 'Copy', exact: true })).toBeVisible();
  });
});
