import { readFileSync } from 'node:fs';
import { expect, test } from '@playwright/test';
import type { Locator, Page, Route } from '@playwright/test';
import { clickAndDownload, fixture, waitForIslandHydration } from './support';

const VIDEO_ID = 'dQw4w9WgXcQ';
const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'YouTube Thumbnail Downloader' });
const photo = readFileSync(fixture('photo.jpg'));
const tinyPlaceholder = readFileSync(fixture('logo.png'));

interface CdnOptions {
  missing?: readonly string[];
  tiny?: readonly string[];
  failFetch?: boolean;
}

interface CdnRequest {
  url: string;
  resourceType: string;
}

async function mockCdn(page: Page, options: CdnOptions = {}): Promise<CdnRequest[]> {
  const requests: CdnRequest[] = [];
  const cors = { 'access-control-allow-origin': '*' };
  await page.route('https://i.ytimg.com/**', async (route: Route) => {
    const request = route.request();
    const url = request.url();
    const resourceType = request.resourceType();
    // Probes, preview and picker thumbnails all request this CDN. Every page
    // suppresses referrers, so do not classify them by headers. The results UI
    // renders only URLs that were probed successfully; callers can compare the
    // unique image URL set without depending on browser-cache hits or timing.
    requests.push({ url, resourceType });
    const file = new URL(url).pathname.split('/').pop() ?? '';
    if (options.failFetch && resourceType === 'fetch') {
      await route.fulfill({
        status: 500,
        headers: { ...cors, 'content-type': 'text/plain' },
        body: 'upstream failure',
      });
      return;
    }
    if (options.missing?.includes(file)) {
      await route.fulfill({
        status: 404,
        headers: { ...cors, 'content-type': 'text/plain' },
        body: 'not found',
      });
      return;
    }
    if (options.tiny?.includes(file)) {
      await route.fulfill({
        status: 200,
        headers: { ...cors, 'content-type': 'image/png' },
        body: tinyPlaceholder,
      });
      return;
    }
    await route.fulfill({
      status: 200,
      headers: { ...cors, 'content-type': 'image/jpeg' },
      body: photo,
    });
  });
  return requests;
}

function qualityButton(studio: Locator, name: 'HD' | 'SD' | 'HQ' | 'MQ'): Locator {
  return studio.locator('.quality-option').filter({ has: studio.page().locator('.quality-name', { hasText: new RegExp(`^${name}$`) }) });
}

test.describe('YouTube Thumbnail Downloader', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/youtube-thumbnail/');
    await expect(studioFor(page)).toBeVisible();
    await waitForIslandHydration(page, '.youtube-submit');
  });

  test('rejects hostile or unrelated links with tied guidance and makes no CDN requests', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const requests = await mockCdn(page);
    const input = studio.locator('#youtube-url');
    const error = studio.locator('#youtube-url-error');
    await expect(studio.getByText('Your preview will appear here')).toBeVisible();
    await expect(input).toHaveAttribute('aria-describedby', 'youtube-url-hint');

    for (const bad of [
      'https://vimeo.com/123456789',
      'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ',
      'https://www.youtube.com/watch?v=too-short',
    ]) {
      await input.fill(bad);
      await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
      await expect(error).toBeVisible();
      await expect(error).toHaveAttribute('role', 'alert');
      await expect(error).toContainText('That doesn’t look like a YouTube video link.');
      await expect(input).toHaveAttribute('aria-invalid', 'true');
      await expect(input).toHaveAttribute('aria-describedby', 'youtube-url-error');
      await expect(studio.locator('.youtube-ready')).toHaveCount(0);
    }
    expect(requests).toHaveLength(0);

    await input.fill('dQw4w9WgXcQ');
    await expect(error).toHaveCount(0);
    await expect(input).not.toHaveAttribute('aria-invalid', 'true');
    await expect(input).toHaveAttribute('aria-describedby', 'youtube-url-hint');
  });

  test('HD flow probes public sizes, switches preview quality, and downloads the CDN bytes', async ({
    page,
  }) => {
    const studio = studioFor(page);
    const requests = await mockCdn(page);
    await studio.locator('#youtube-url').fill(`https://youtu.be/${VIDEO_ID}?si=share-token`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    await expect(studio.locator('.youtube-ready')).toBeVisible({ timeout: 15_000 });

    const requestedImages = new Set(
      requests.filter((item) => item.resourceType === 'image').map((item) => item.url),
    );
    expect([...requestedImages].sort()).toEqual([
      `https://i.ytimg.com/vi/${VIDEO_ID}/hqdefault.jpg`,
      `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`,
      `https://i.ytimg.com/vi/${VIDEO_ID}/mqdefault.jpg`,
      `https://i.ytimg.com/vi/${VIDEO_ID}/sddefault.jpg`,
    ]);
    await expect(studio.locator('.video-id-chip')).toHaveText(VIDEO_ID);
    await expect(studio.getByRole('heading', { name: 'Choose a thumbnail' })).toBeVisible();
    const hd = qualityButton(studio, 'HD');
    const sd = qualityButton(studio, 'SD');
    await expect(hd).toHaveAttribute('aria-pressed', 'true');
    await expect(hd).toBeEnabled();
    await expect(studio.locator('.notice-info')).toHaveCount(0);
    const preview = studio.locator('.youtube-preview-frame img');
    await expect(preview).toHaveAttribute(
      'src',
      `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`,
    );
    await expect(preview).toHaveAttribute('alt', `YouTube thumbnail preview for video ${VIDEO_ID}`);
    await expect(studio.getByRole('button', { name: 'Download HD', exact: true })).toBeVisible();
    await expect(studio.locator('.youtube-notice')).toContainText(
      'Download only thumbnails you own or have permission to use.',
    );
    await expect(studio.locator('.youtube-notice')).toContainText(
      'EpixTools is not affiliated with YouTube.',
    );

    await sd.click();
    await expect(sd).toHaveAttribute('aria-pressed', 'true');
    await expect(hd).toHaveAttribute('aria-pressed', 'false');
    await expect(preview).toHaveAttribute(
      'src',
      `https://i.ytimg.com/vi/${VIDEO_ID}/sddefault.jpg`,
    );
    await expect(studio.getByRole('button', { name: 'Download SD', exact: true })).toBeVisible();

    await hd.click();
    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download HD', exact: true }).click(),
    );
    expect(download.filename).toBe(`youtube-${VIDEO_ID}-hd.jpg`);
    expect(download.bytes.equals(photo)).toBe(true);
    await expect(studio.locator('.youtube-download-status')).toContainText('Saved');
    await expect(studio.locator('.youtube-download-status')).toHaveAttribute('role', 'status');
    expect(requests.some((item) => item.resourceType === 'fetch')).toBe(true);

    await studio.getByRole('button', { name: 'Clear link', exact: true }).click();
    await expect(studio.locator('#youtube-url')).toHaveValue('');
    await expect(studio.getByText('Your preview will appear here')).toBeVisible();
    await expect(studio.locator('.youtube-ready')).toHaveCount(0);
  });

  test('missing HD falls back to the largest available size and explains why', async ({ page }) => {
    const studio = studioFor(page);
    await mockCdn(page, { tiny: ['maxresdefault.jpg'] });
    await studio.locator('#youtube-url').fill(`https://www.youtube.com/shorts/${VIDEO_ID}?feature=share`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    await expect(studio.locator('.youtube-ready')).toBeVisible({ timeout: 15_000 });

    const hd = qualityButton(studio, 'HD');
    const sd = qualityButton(studio, 'SD');
    await expect(hd).toBeDisabled();
    await expect(hd).toContainText('Not available');
    await expect(hd).toHaveAttribute('aria-pressed', 'false');
    await expect(sd).toBeEnabled();
    await expect(sd).toHaveAttribute('aria-pressed', 'true');
    await expect(studio.locator('.notice-info')).toContainText(
      'HD isn’t available for this video. Showing the largest size it offers.',
    );
    await expect(studio.locator('.youtube-preview-frame img')).toHaveAttribute(
      'src',
      `https://i.ytimg.com/vi/${VIDEO_ID}/sddefault.jpg`,
    );
    await expect(studio.getByRole('button', { name: 'Download SD', exact: true })).toBeVisible();

    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: 'Download SD', exact: true }).click(),
    );
    expect(download.filename).toBe(`youtube-${VIDEO_ID}-sd.jpg`);
    expect(download.bytes.equals(photo)).toBe(true);
  });

  test('clears the previous result as soon as the link points at another video', async ({ page }) => {
    const studio = studioFor(page);
    await mockCdn(page);
    const input = studio.locator('#youtube-url');
    await input.fill(`https://youtu.be/${VIDEO_ID}`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    await expect(studio.locator('.youtube-ready')).toBeVisible({ timeout: 15_000 });
    await expect(studio.locator('.video-id-chip')).toHaveText(VIDEO_ID);

    await input.fill('https://youtu.be/9bZkp7q19f0');
    await expect(studio.locator('.youtube-ready')).toHaveCount(0);
    await expect(studio.locator('.video-id-chip')).toHaveCount(0);
    await expect(studio.getByText('Your preview will appear here')).toBeVisible();
  });

  test('reports no thumbnails when every public size is missing', async ({ page }) => {
    const studio = studioFor(page);
    await mockCdn(page, {
      missing: ['maxresdefault.jpg', 'sddefault.jpg', 'hqdefault.jpg', 'mqdefault.jpg'],
    });
    await studio.locator('#youtube-url').fill(`https://www.youtube.com/watch?v=${VIDEO_ID}`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    const error = studio.locator('.youtube-empty.is-error');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('No public thumbnails were found for this video.');
    await expect(studio.locator('.youtube-ready')).toHaveCount(0);
    await expect(studio.getByRole('button', { name: 'Get thumbnails', exact: true })).toBeEnabled();
  });

  test('download failures stay inline and let the visitor retry', async ({ page }) => {
    const studio = studioFor(page);
    await mockCdn(page, { failFetch: true });
    await studio.locator('#youtube-url').fill(`https://www.youtube.com/live/${VIDEO_ID}`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    await expect(studio.locator('.youtube-ready')).toBeVisible({ timeout: 15_000 });
    const downloadButton = studio.getByRole('button', { name: 'Download HD', exact: true });
    await downloadButton.click();
    const error = studio.locator('.youtube-download-status');
    await expect(error).toContainText('Couldn’t download that image. Check your connection and try again.');
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(downloadButton).toBeEnabled();
    await expect(downloadButton).toHaveText('Download HD');
    await expect(studio.locator('.youtube-preview-frame img')).toBeVisible();
  });

  test('real CDN smoke: a public video loads and saves a real JPEG', async ({ page, request }) => {
    const url = `https://i.ytimg.com/vi/${VIDEO_ID}/maxresdefault.jpg`;
    let reachable: boolean;
    try {
      const response = await request.get(url, { timeout: 15_000 });
      reachable = response.ok();
    } catch {
      reachable = false;
    }
    test.skip(!reachable, 'YouTube image CDN is not reachable from this test runner');
    test.slow();
    const studio = studioFor(page);
    await studio.locator('#youtube-url').fill(`https://www.youtube.com/watch?v=${VIDEO_ID}`);
    await studio.getByRole('button', { name: 'Get thumbnails', exact: true }).click();
    await expect(studio.locator('.youtube-ready')).toBeVisible({ timeout: 30_000 });
    const download = await clickAndDownload(page, () =>
      studio.getByRole('button', { name: /^Download (HD|SD|HQ|MQ)$/ }).click(),
    );
    expect(download.filename).toMatch(new RegExp(`^youtube-${VIDEO_ID}-(hd|sd|hq|mq)\\.jpg$`));
    expect(download.bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
    expect(download.bytes.length).toBeGreaterThan(5_000);
  });
});
