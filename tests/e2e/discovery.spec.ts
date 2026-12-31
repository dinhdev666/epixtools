import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import vi from '../../src/i18n/locales/vi';
import { expectNoHorizontalOverflow } from './support';

async function gotoDirectory(page: Page, path: string): Promise<void> {
  await page.goto(path);
  await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
}

async function waitForSearchHydration(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const control = document.querySelector('.header-search-button');
    return control !== null && Object.keys(control).some((key) => key.startsWith('__react'));
  });
}

async function pickTag(page: Page, label: string): Promise<void> {
  await page.locator('.tag-panel-toggle').click();
  const panel = page.locator('.tag-panel');
  await expect(panel).toBeVisible();
  await panel.locator('.tag-panel-input').fill(label);
  await panel.locator('.tag-option').filter({ hasText: label }).first().click();
}

test.describe('Quick search and tool discovery', () => {
  test('header quick search opens from Ctrl+K, loads suggestions, ranks typos and navigates with Enter', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForSearchHydration(page);
    const trigger = page.locator('.header-search-button');
    const dialog = page.locator('.search-dialog');

    // Raw keyboard events do not auto-wait for React hydration. Opening via
    // the idempotent trigger first proves the island is interactive before
    // exercising the global shortcut.
    await expect(async () => {
      await trigger.click();
      await expect(dialog).toBeVisible({ timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await trigger.focus();
    await page.keyboard.press('Control+k');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('role', 'dialog');
    const input = page.locator('.search-dialog-input');
    await expect(input).toBeFocused();
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    const suggestionsId = await input.getAttribute('aria-controls');
    expect(suggestionsId).toBeTruthy();
    await expect(page.locator(`[id="${suggestionsId}"]`)).toHaveAttribute('role', 'listbox');
    await expect(page.locator('.search-result')).toHaveCount(6);
    await expect(page.locator('.search-dialog-count')).toHaveText('Results: 53');
    await expect(page.locator('.search-result').first()).toContainText('QR Code Generator');

    // Arrow keys move the active descendant through the suggestion list.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('.search-result').nth(1)).toHaveAttribute('data-active', 'true');
    await page.keyboard.press('ArrowUp');
    await expect(page.locator('.search-result').first()).toHaveAttribute('data-active', 'true');

    await input.fill('compres');
    await expect(page.locator('.search-result').first().locator('.search-result-title')).toHaveText(
      'Image Compressor',
    );
    await input.fill('thumnail');
    await expect(page.locator('.search-result').first().locator('.search-result-title')).toHaveText(
      'YouTube Thumbnail Downloader',
    );
    await input.fill('zzzzqqq');
    await expect(page.locator('.search-empty-title')).toContainText('No tools matched');
    await expect(page.locator('.search-result')).toHaveCount(0);
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(input).not.toHaveAttribute('aria-controls', /./);

    await input.fill('compres');
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    const resultsId = await input.getAttribute('aria-controls');
    expect(resultsId).toBeTruthy();
    await expect(page.locator(`[id="${resultsId}"]`)).toHaveAttribute('role', 'listbox');
    await page.keyboard.press('Enter');
    await page.waitForURL('**/tools/compress-image/');
    await expect(page.getByRole('heading', { level: 1, name: 'Image Compressor' })).toBeVisible();
  });

  test('quick search closes with Escape, returns focus, and links to the full directory with the query', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForSearchHydration(page);
    const trigger = page.locator('.header-search-button');
    await trigger.click();
    const input = page.locator('.search-dialog-input');
    await expect(input).toBeFocused();
    await expect(page.locator('.search-result')).toHaveCount(6);

    await input.fill('crop photo');
    const seeAll = page.locator('.search-see-all');
    await expect(seeAll).toHaveAttribute('href', '/tools/?q=crop%20photo');
    await page.keyboard.press('Escape');
    await expect(page.locator('.search-dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await page.keyboard.press('Control+k');
    await expect(page.locator('.search-dialog-input')).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(page.locator('.search-dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await page.locator('.search-overlay').click({ position: { x: 4, y: 4 } });
    await expect(page.locator('.search-dialog')).toHaveCount(0);
    await expect(trigger).toBeFocused();

    await trigger.click();
    await input.fill('crop photo');
    await Promise.all([page.waitForURL('**/tools/'), page.locator('.search-see-all').click()]);
    await expect(page.locator('.directory-search-input')).toHaveValue('crop photo');
    await expect(page.locator('.directory-card').first()).toContainText('Image Cropper');
    // The shared term is restored into the input from memory, never the address.
    await expect(page).toHaveURL(/\/tools\/$/);
  });

  test('quick search shows a recoverable error when the static index cannot load', async ({ page }) => {
    let fail = true;
    await page.route('**/tool-index/en.json', async (route) => {
      if (fail) {
        await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
      } else {
        await route.continue();
      }
    });
    await page.goto('/');
    await waitForSearchHydration(page);
    await page.locator('.header-search-button').click();
    const dialog = page.locator('.search-dialog');
    const input = dialog.locator('.search-dialog-input');
    await expect(dialog.locator('.search-dialog-error')).toBeVisible();
    await expect(dialog.locator('.search-dialog-error')).toContainText('Couldn’t load the tool list');
    await expect(input).toHaveAttribute('aria-expanded', 'false');
    await expect(input).not.toHaveAttribute('aria-controls', /./);
    fail = false;
    await dialog.getByRole('button', { name: 'Try again', exact: true }).click();
    await expect(dialog.locator('.search-result')).toHaveCount(6);
    await expect(input).toHaveAttribute('aria-expanded', 'true');
    const retryId = await input.getAttribute('aria-controls');
    expect(retryId).toBeTruthy();
    await expect(dialog.locator(`[id="${retryId}"]`)).toHaveAttribute('role', 'listbox');
  });

  test('tools directory lists all fifty-three tools and searches titles, descriptions, categories, tags and typos', async ({
    page,
  }) => {
    await gotoDirectory(page, '/tools/');
    const input = page.locator('.directory-search-input');
    await expect(page.locator('.directory-card')).toHaveCount(53);
    await expect(page.locator('.directory-count')).toHaveText('Matching tools: 53');

    await input.fill('compres');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      'Image Compressor',
    );
    await input.fill('thumnail');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      'YouTube Thumbnail Downloader',
    );
    await input.fill('checksum');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      'MD5 Hash Generator',
    );
    await input.fill('display');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      'Screen DPI Checker',
    );
    await input.fill('aspect ratio');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      'Image Cropper',
    );
    await input.fill('zzzzqqq');
    await expect(page.locator('.directory-card')).toHaveCount(0);
    await expect(page.locator('.directory-empty')).toBeVisible();
    await expect(page.locator('.directory-empty-title')).toHaveText('No tools match those filters yet.');
    await expect(page.locator('.directory-count')).toHaveText('Matching tools: 0');
    await page.locator('.directory-empty').getByRole('button', { name: 'Clear filters', exact: true }).click();
    await expect(page.locator('.directory-card')).toHaveCount(53);
    await expect(input).toHaveValue('');
    await expect(input).toBeFocused();
  });

  test('category and tag filters combine, mirror to the URL, and clear together', async ({ page }) => {
    await gotoDirectory(page, '/tools/');
    await page.locator('.category-filter').filter({ hasText: /^Images$/ }).click();
    await expect(page.locator('.directory-card')).toHaveCount(15);
    expect(await page.locator('.directory-card .directory-title').allTextContents()).toEqual([
      'Image Compressor',
      'Image Cropper',
      'Image Resizer',
      'QR Code Scanner',
      'Favicon Generator',
      'Image Converter',
      'EXIF Viewer & Remover',
      'Rotate & Flip Image',
      'Image Color Palette Extractor',
      'Image Watermark',
      'Blur & Pixelate Image',
      'Image Collage Maker',
      'Image to PDF',
      'SVG to PNG Converter',
      'PDF Toolkit',
    ]);
    await expect(page).toHaveURL(/\/tools\/\?category=images$/);

    await pickTag(page, 'Crop');
    await page.keyboard.press('Escape');
    await expect(page.locator('.tag-panel')).toHaveCount(0);
    await expect(page.locator('.tag-panel-toggle')).toBeFocused();
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('Image Cropper');
    await expect(page).toHaveURL(/\/tools\/\?category=images&tags=crop$/);
    await expect(page.locator('.directory-count')).toHaveText('Matching tools: 1');

    await gotoDirectory(page, '/tools/?category=images&tags=image%2Cresize');
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('Image Resizer');
    await expect(page.locator('.tag-filter[aria-pressed="true"]')).toHaveCount(2);
    await expect(input(page)).toHaveValue('');

    await page.locator('.directory-clear').click();
    await expect(page.locator('.directory-card')).toHaveCount(53);
    await expect(page).toHaveURL(/\/tools\/$/);
    await expect(page.locator('.category-filter[data-active="true"]')).toHaveText('All categories');
  });

  test('directory pre-fills from shareable query + category parameters and ignores unsafe values', async ({
    page,
  }) => {
    await gotoDirectory(page, '/tools/?q=MD5&category=developer&tags=hash%2Cnot-a-tag');
    const input = page.locator('.directory-search-input');
    await expect(input).toHaveValue('MD5');
    await expect(page).toHaveURL(/\/tools\/\?category=developer&tags=hash$/);
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('MD5 Hash Generator');
    await expect(page.locator('.category-filter[data-active="true"]')).toHaveText('Developer');
    await expect(page.locator('.tag-filter[aria-pressed="true"]')).toHaveText('Hash');

    await gotoDirectory(page, '/tools/?category=not-a-category&q=%20%20');
    await expect(page.locator('.directory-card')).toHaveCount(53);
    await expect(page.locator('.category-filter[data-active="true"]')).toHaveText('All categories');
    await expect(page).toHaveURL(/\/tools\/$/);
  });

  test('popstate restores filters without clearing the search term in memory', async ({ page }) => {
    await gotoDirectory(page, '/tools/');
    const input = page.locator('.directory-search-input');
    await input.fill('md5');
    await page.locator('.category-filter').filter({ hasText: /^Images$/ }).click();
    await expect(input).toHaveValue('md5');

    await page.evaluate(() => {
      window.history.pushState({}, '', '/tools/?category=developer&tags=hash');
      window.history.pushState({}, '', '/tools/?category=developer');
    });
    await page.goBack();
    await expect(input).toHaveValue('md5');
    await expect(page.locator('.category-filter[data-active="true"]')).toHaveText('Developer');
    await expect(page.locator('.tag-filter[aria-pressed="true"]')).toHaveText('Hash');
    await expect(page).toHaveURL(/\/tools\/\?category=developer&tags=hash$/);
  });

  test('Vietnamese directory searches localized titles, descriptions, categories and tags without accents', async ({
    page,
  }) => {
    await gotoDirectory(page, '/vi/tools/');
    const input = page.locator('.directory-search-input');
    await expect(page.locator('.directory-card')).toHaveCount(53);
    await input.fill('cat anh');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      vi['tool.crop.name'],
    );
    await input.fill('cắt ảnh');
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      vi['tool.crop.name'],
    );
    await input.fill(vi['tag.crop']);
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      vi['tool.crop.name'],
    );
    await input.fill(vi['category.display']);
    await expect(page.locator('.directory-card').first().locator('.directory-title')).toHaveText(
      vi['tool.dpi.name'],
    );
    await page.locator('.directory-clear').first().click();
    await pickTag(page, vi['tag.checksum']);
    await page.keyboard.press('Escape');
    await expect(page.locator('.directory-card')).toHaveCount(3);
    await expect(page.locator('.directory-card .directory-title')).toHaveText([
      vi['tool.md5.name'],
      vi['tool.sha.name'],
      vi['tool.hmac.name'],
    ]);
    await expectNoHorizontalOverflow(page);
  });

  test('tag filter keeps a compact quick row and opens a searchable, paginated tag panel', async ({
    page,
  }) => {
    await gotoDirectory(page, '/tools/');
    const quickTags = page.locator('.directory-tag-row .tag-filter');
    await expect(quickTags).toHaveCount(8);
    const toggle = page.locator('.tag-panel-toggle');
    await expect(toggle).toContainText('All tags (105)');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    await expect(toggle).not.toHaveAttribute('aria-controls', /./);

    await toggle.click();
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await expect(toggle).toHaveAttribute('aria-controls', 'directory-tag-panel');
    const panel = page.locator('.tag-panel');
    await expect(panel).toBeVisible();
    await expect(panel.locator('.tag-panel-input')).toBeFocused();
    await expect(panel.locator('.tag-option')).toHaveCount(48);
    await panel.locator('.tag-panel-more').click();
    await expect(panel.locator('.tag-option')).toHaveCount(96);
    await panel.locator('.tag-panel-more').click();
    await expect(panel.locator('.tag-option')).toHaveCount(105);

    await panel.locator('.tag-panel-input').fill('zzzz-no-tag');
    await expect(panel.locator('.tag-option')).toHaveCount(0);
    await expect(panel.locator('.tag-panel-empty')).toHaveText('No tags match that search.');

    await panel.locator('.tag-panel-input').fill('Crop');
    await expect(panel.locator('.tag-option')).toHaveCount(1);
    await panel.locator('.tag-option').click();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(page.locator('.directory-card')).toHaveCount(1);
    await expect(page.locator('.directory-card .directory-title')).toHaveText('Image Cropper');
    await expect(page.locator('.tag-filter[aria-pressed="true"]')).toHaveText('Crop');

    await toggle.click();
    await page.locator('main').click({ position: { x: 5, y: 5 } });
    await expect(panel).toHaveCount(0);
  });

  test('localized static index is valid JSON with no repository or hosting references', async ({ request }) => {
    const response = await request.get('/tool-index/en.json');
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toContain('application/json');
    const payload = (await response.json()) as Array<Record<string, unknown>>;
    expect(payload).toHaveLength(53);
    expect(payload.map((item) => item.id)).toEqual([
      'qr',
      'compress',
      'youtube',
      'md5',
      'crop',
      'resize',
      'dpi',
      'qrscan',
      'favicon',
      'base64',
      'convert',
      'password',
      'json',
      'exif',
      'color',
      'contrast',
      'uuid',
      'timestamp',
      'sha',
      'diff',
      'url',
      'case',
      'counter',
      'age',
      'unit',
      'jwt',
      'csv',
      'rotate',
      'palette',
      'gradient',
      'regex',
      'urlparse',
      'slug',
      'lines',
      'entity',
      'base',
      'cron',
      'hmac',
      'shadow',
      'radius',
      'scheme',
      'colorblind',
      'watermark',
      'blur',
      'collage',
      'imgpdf',
      'barcode',
      'svgpng',
      'datediff',
      'loan',
      'pdf',
      'markdown',
      'timezone',
    ]);
    expect(JSON.stringify(payload)).not.toMatch(/github/i);
    const viIndex = await request.get('/tool-index/vi.json');
    expect(viIndex.status()).toBe(200);
    const viPayload = (await viIndex.json()) as Array<Record<string, unknown>>;
    expect(viPayload.find((item) => item.id === 'crop')?.title).toBe(vi['tool.crop.name']);
    expect((await request.get('/tool-index/xx.json')).status()).toBe(404);
  });

  test('every directory card keeps the Open tool action on one row with a circular arrow', async ({
    page,
  }) => {
    test.setTimeout(60_000);
    for (const width of [1440, 768, 390, 320]) {
      await page.setViewportSize({ width, height: 900 });
      await gotoDirectory(page, '/tools/');
      const cards = await page.evaluate(() => {
        return [...document.querySelectorAll<HTMLElement>('.directory-card')].map((card) => {
          const cta = card.querySelector<HTMLElement>('.directory-cta');
          const circle = cta?.querySelector<HTMLElement>('.cta-circle');
          const icon = circle?.querySelector<SVGElement>('svg');
          if (!cta || !circle || !icon) throw new Error('Directory CTA is incomplete');
          const ctaBox = cta.getBoundingClientRect();
          const circleBox = circle.getBoundingClientRect();
          const iconBox = icon.getBoundingClientRect();
          return {
            display: getComputedStyle(cta).display,
            circleDisplay: getComputedStyle(circle).display,
            cta: ctaBox.toJSON(),
            circle: circleBox.toJSON(),
            icon: iconBox.toJSON(),
          };
        });
      });
      expect(cards).toHaveLength(53);
      for (const card of cards) {
        expect(card.display, `CTA display at ${width}px`).toBe('flex');
        expect(card.circleDisplay, `arrow circle display at ${width}px`).toBe('grid');
        expect(card.circle.width).toBeGreaterThanOrEqual(28);
        expect(card.circle.height).toBeCloseTo(card.circle.width, 0);
        expect(card.circle.left).toBeGreaterThanOrEqual(card.cta.left);
        expect(card.circle.right).toBeLessThanOrEqual(card.cta.right);
        expect(card.circle.top).toBeGreaterThanOrEqual(card.cta.top);
        expect(card.circle.bottom).toBeLessThanOrEqual(card.cta.bottom);
        expect(card.icon.left).toBeGreaterThanOrEqual(card.circle.left);
        expect(card.icon.right).toBeLessThanOrEqual(card.circle.right);
        expect(card.icon.top).toBeGreaterThanOrEqual(card.circle.top);
        expect(card.icon.bottom).toBeLessThanOrEqual(card.circle.bottom);
      }
    }
  });
});

function input(page: Page) {
  return page.locator('.directory-search-input');
}
