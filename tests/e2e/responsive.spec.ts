import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { expectLayoutFits, expectNoHorizontalOverflow, waitForIslandHydration } from './support';

const MATRIX: Array<{ width: number; path: string }> = [];
const PAGES = [
  '/',
  '/tools/',
  '/about/',
  '/privacy/',
  '/terms/',
  '/contact/',
  '/tools/qr-code/',
  '/tools/compress-image/',
  '/tools/youtube-thumbnail/',
  '/tools/md5-hash/',
  '/tools/crop-image/',
  '/tools/resize-image/',
  '/tools/screen-dpi/',
  '/tools/qr-code-scanner/',
  '/tools/favicon-generator/',
  '/tools/base64-encoder/',
  '/ar/',
  '/ar/tools/',
  '/ar/about/',
  '/ar/tools/qr-code/',
  '/ar/tools/compress-image/',
  '/ar/tools/youtube-thumbnail/',
  '/ar/tools/md5-hash/',
  '/ar/tools/crop-image/',
  '/ar/tools/resize-image/',
  '/ar/tools/screen-dpi/',
  '/ar/tools/favicon-generator/',
  '/vi/tools/base64-encoder/',
  '/ur/tools/qr-code-scanner/',
  '/ta/tools/qr-code-scanner/',
  '/ta/tools/favicon-generator/',
  '/ta/tools/base64-encoder/',
  '/ur/',
  '/hi/tools/qr-code/',
  '/de/',
  '/de/tools/screen-dpi/',
  '/vi/tools/',
  '/vi/tools/compress-image/',
  '/vi/about/',
  '/vi/privacy/',
  '/vi/contact/',
  '/sw/',
  '/ha/',
  '/pnb/',
  '/tl/',
  '/yue/',
  '/wuu/',
  '/ko/',
  '/fa/',
  '/it/',
  '/jv/',
  '/fa/tools/qr-code/',
  '/pnb/tools/compress-image/',
  '/ko/tools/youtube-thumbnail/',
  '/yue/tools/compress-image/',
  '/jv/tools/md5-hash/',
];
for (const width of [1440, 1024, 768, 390]) {
  for (const path of PAGES) MATRIX.push({ width, path });
}

async function expectHeaderContained(page: Page, width: number): Promise<void> {
  const metrics = await page.evaluate(() => {
    const box = (selector: string) => {
      const element = document.querySelector(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      return { left: rect.left, right: rect.right, width: rect.width, display: getComputedStyle(element).display };
    };
    return {
      header: box('.header-inner'),
      brand: box('.brand'),
      actions: box('.header-actions'),
      toggle: box('.menu-toggle'),
      theme: box('.theme-switch'),
      themeButton: box('.theme-button'),
      language: box('.lang-button'),
      search: box('.header-search-button'),
      donate: box('.header-donate'),
      desktopNav: box('.desktop-nav'),
    };
  });
  expect(metrics.header).not.toBeNull();
  const { header, brand, actions, toggle, themeButton, language, search, donate, desktopNav } = metrics;
  if (!header || !brand || !actions || !toggle || !themeButton || !language || !search || !donate || !desktopNav) {
    throw new Error('Header controls missing');
  }
  expect(brand.width).toBeGreaterThan(0);
  expect(brand.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(brand.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(actions.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(actions.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(themeButton.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(themeButton.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(search.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(search.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(language.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(language.left).toBeGreaterThanOrEqual(header.left - 0.5);
  if (width < 1120) {
    expect(toggle.display).not.toBe('none');
    expect(toggle.left).toBeGreaterThanOrEqual(header.left - 0.5);
    expect(toggle.right).toBeLessThanOrEqual(header.right + 0.5);
    expect(toggle.width).toBeGreaterThanOrEqual(38);
    expect(language.width).toBeGreaterThanOrEqual(44);
    expect(themeButton.width).toBeGreaterThanOrEqual(34);
    expect(search.width).toBeGreaterThanOrEqual(34);
    expect(desktopNav.display).toBe('none');
    expect(donate.display).toBe('none');
  } else {
    expect(toggle.display).toBe('none');
    expect(desktopNav.display).not.toBe('none');
    expect(donate.display).not.toBe('none');
    expect(desktopNav.left).toBeGreaterThanOrEqual(header.left - 0.5);
    expect(desktopNav.right).toBeLessThanOrEqual(header.right + 0.5);
  }
}

test.describe('Responsive layout', () => {
  test('home, directory, ten tools, legal pages and RTL/variant locales never overflow at 1440/1024/768/390', async ({
    page,
  }) => {
    test.setTimeout(240_000);
    for (const { width, path } of MATRIX) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'load' });
      await page.waitForTimeout(220);
      await expectLayoutFits(page);
      await expectHeaderContained(page, width);
    }
  });

  test('narrow phones (360 and 320 px) keep the header, long translations, and hero copy in view', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const path of [
        '/',
        '/tools/',
        '/tools/screen-dpi/',
        '/tools/qr-code-scanner/',
        '/tools/favicon-generator/',
        '/tools/base64-encoder/',
        '/about/',
        '/vi/tools/',
        '/ar/about/',
        '/vi/privacy/',
        '/es/',
        '/ru/',
        '/ar/',
        '/ur/',
        '/hi/',
        '/vi/',
        '/de/',
        '/tools/qr-code/',
        '/ar/tools/compress-image/',
        '/ta/tools/qr-code/',
        '/ta/tools/qr-code-scanner/',
        '/ta/tools/favicon-generator/',
        '/ta/tools/base64-encoder/',
        '/fr/tools/resize-image/',
        '/sw/',
        '/ha/',
        '/pnb/',
        '/tl/',
        '/yue/',
        '/wuu/',
        '/ko/',
        '/fa/',
        '/it/',
        '/jv/',
      ]) {
        await page.goto(path, { waitUntil: 'load' });
        await page.waitForTimeout(180);
        await expectLayoutFits(page);
        await expectHeaderContained(page, width);
      }
    }
  });

  test('directory controls stay inside 320px when wider platform font metrics raise input intrinsic width', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 820 });
    await page.goto('/tools/', { waitUntil: 'load' });
    await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
    // Linux CI fonts can make the search input's intrinsic min-content width
    // larger than the available column. Grid tracks must constrain it instead
    // of letting the single auto column expand past the viewport.
    await page.addStyleTag({
      content: '.directory-search-input { font-size: 21px !important; }',
    });
    await expectLayoutFits(page);
    const geometry = await page.evaluate(() => {
      const box = (selector: string) => {
        const element = document.querySelector<HTMLElement>(selector)!;
        const rect = element.getBoundingClientRect();
        return { left: rect.left, right: rect.right, width: rect.width, clientWidth: element.clientWidth };
      };
      return {
        viewport: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        directory: box('.directory'),
        controls: box('.directory-controls'),
        search: box('.directory-search-wrap'),
        input: box('.directory-search-input'),
      };
    });
    expect(geometry.documentWidth).toBeLessThanOrEqual(geometry.viewport + 1);
    expect(geometry.controls.right).toBeLessThanOrEqual(geometry.viewport + 1);
    expect(geometry.controls.width).toBeLessThanOrEqual(geometry.directory.width + 0.5);
    expect(geometry.search.width).toBeLessThanOrEqual(geometry.controls.width + 0.5);
    expect(geometry.input.width).toBeGreaterThan(80);
  });

  test('reduced-motion preference removes entrance animations and smooth scrolling', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const motion = await page.evaluate(() => {
      const seconds = (value: string) => {
        const numeric = Number.parseFloat(value);
        return value.trim().endsWith('ms') ? numeric / 1000 : numeric;
      };
      const hero = getComputedStyle(document.querySelector('.hero-copy')!);
      const button = getComputedStyle(document.querySelector('.btn')!);
      return {
        heroAnimation: seconds(hero.animationDuration),
        heroTransition: seconds(hero.transitionDuration),
        buttonTransition: seconds(button.transitionDuration),
        scrollBehavior: getComputedStyle(document.documentElement).scrollBehavior,
      };
    });
    expect(motion.heroAnimation).toBeLessThan(0.001);
    expect(motion.heroTransition).toBeLessThan(0.001);
    expect(motion.buttonTransition).toBeLessThan(0.001);
    expect(motion.scrollBehavior).toBe('auto');
  });

  test('language menu stays inside the viewport in left-to-right and right-to-left headers', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      for (const path of ['/', '/ar/', '/fa/', '/pnb/']) {
        await page.goto(path, { waitUntil: 'load' });
        await waitForIslandHydration(page, '.lang-button');
        await page.locator('.lang-button').click();
        const panel = page.locator('.lang-panel');
        await expect(panel).toBeVisible();
        const bounds = await panel.evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
        });
        expect(bounds.left, `menu left edge for ${path} at ${width}px`).toBeGreaterThanOrEqual(8);
        expect(bounds.right, `menu right edge for ${path} at ${width}px`).toBeLessThanOrEqual(
          width - 8,
        );
        expect(bounds.top).toBeGreaterThanOrEqual(0);
        expect(bounds.bottom).toBeLessThanOrEqual(844);
      }
    }
  });

  test('Nastaliq accent lines keep their calligraphic overhang inside the viewport', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
    for (const width of [320, 390, 768, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/ur/', '/pnb/']) {
        await page.goto(path, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        await expectNoHorizontalOverflow(page);
        const title = await page.locator('.hero-title').boundingBox();
        if (!title) throw new Error(`Hero title missing at ${path}`);
        const png = PNG.sync.read(await page.screenshot());
        const yStart = Math.max(0, Math.floor(title.y) - 20);
        const yEnd = Math.min(png.height - 1, Math.ceil(title.y + title.height) + 20);
        let accentPixels = 0;
        let minX = png.width;
        let maxX = -1;
        for (let y = yStart; y <= yEnd; y += 1) {
          for (let x = 0; x < png.width; x += 1) {
            const offset = (y * png.width + x) * 4;
            const red = png.data[offset]!;
            const green = png.data[offset + 1]!;
            const blue = png.data[offset + 2]!;
            if (red > 130 && red - green > 55 && red - blue > 75 && green < 140) {
              accentPixels += 1;
              minX = Math.min(minX, x);
              maxX = Math.max(maxX, x);
            }
          }
        }
        expect(accentPixels, `accent ink for ${path} at ${width}px`).toBeGreaterThan(200);
        expect(minX, `left accent ink for ${path} at ${width}px`).toBeGreaterThanOrEqual(4);
        expect(maxX, `right accent ink for ${path} at ${width}px`).toBeLessThanOrEqual(width - 8);
      }
    }
  });
});
