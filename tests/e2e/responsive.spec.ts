import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { PNG } from 'pngjs';
import { LOCALE_CODES } from '../../src/i18n/config';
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
  '/tools/image-converter/',
  '/tools/password-generator/',
  '/tools/json-formatter/',
  '/tools/exif-viewer/',
  '/tools/color-converter/',
  '/tools/color-contrast-checker/',
  '/tools/uuid-generator/',
  '/tools/unix-timestamp-converter/',
  '/tools/sha-hash-generator/',
  '/tools/text-diff/',
  '/tools/url-encoder/',
  '/tools/text-case-converter/',
  '/tools/word-counter/',
  '/tools/age-calculator/',
  '/tools/unit-converter/',
  '/tools/jwt-decoder/',
  '/tools/csv-json-converter/',
  '/tools/rotate-image/',
  '/tools/image-palette/',
  '/tools/css-gradient-generator/',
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
  '/ar/tools/password-generator/',
  '/ur/tools/json-formatter/',
  '/vi/tools/color-converter/',
  '/ta/tools/exif-viewer/',
  '/fa/tools/image-converter/',
  '/ar/tools/color-contrast-checker/',
  '/ur/tools/uuid-generator/',
  '/vi/tools/unix-timestamp-converter/',
  '/ta/tools/sha-hash-generator/',
  '/fa/tools/text-diff/',
  '/ar/tools/url-encoder/',
  '/vi/tools/text-case-converter/',
  '/ur/tools/word-counter/',
  '/ar/tools/age-calculator/',
  '/vi/tools/unit-converter/',
  '/fa/tools/jwt-decoder/',
  '/ur/tools/csv-json-converter/',
  '/ar/tools/rotate-image/',
  '/vi/tools/image-palette/',
  '/fa/tools/css-gradient-generator/',
  '/tools/regex-tester/',
  '/tools/url-parser/',
  '/tools/slug-generator/',
  '/tools/line-tools/',
  '/tools/html-entity-encoder/',
  '/tools/number-base-converter/',
  '/tools/cron-expression-explainer/',
  '/tools/hmac-generator/',
  '/tools/css-box-shadow-generator/',
  '/tools/css-border-radius-generator/',
  '/tools/color-scheme-generator/',
  '/tools/color-blindness-simulator/',
  '/tools/image-watermark/',
  '/tools/blur-pixelate-image/',
  '/tools/image-collage/',
  '/tools/image-to-pdf/',
  '/tools/barcode-generator/',
  '/tools/svg-to-png/',
  '/tools/date-difference-calculator/',
  '/tools/loan-calculator/',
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
      desktopNav: box('.desktop-nav'),
    };
  });
  expect(metrics.header).not.toBeNull();
  const { header, brand, actions, toggle, themeButton, language, search, desktopNav } = metrics;
  if (!header || !brand || !actions || !toggle || !themeButton || !language || !search || !desktopNav) {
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
  } else {
    expect(toggle.display).toBe('none');
    expect(desktopNav.display).not.toBe('none');
    expect(desktopNav.left).toBeGreaterThanOrEqual(header.left - 0.5);
    expect(desktopNav.right).toBeLessThanOrEqual(header.right + 0.5);
  }
}

test.describe('Responsive layout', () => {
  test('home, directory, fifty-three tools, legal pages and RTL/variant locales never overflow at 1440/1024/768/390', async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const { width, path } of MATRIX) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(path, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready);
      await expectLayoutFits(page);
      await expectHeaderContained(page, width);
    }
  });

  test('narrow phones (360 and 320 px) keep the header, long translations, and hero copy in view', async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const path of [
        '/',
        '/tools/',
        '/tools/screen-dpi/',
        '/tools/qr-code-scanner/',
        '/tools/favicon-generator/',
        '/tools/base64-encoder/',
        '/tools/image-converter/',
        '/tools/password-generator/',
        '/tools/json-formatter/',
        '/tools/exif-viewer/',
        '/tools/color-converter/',
        '/tools/color-contrast-checker/',
        '/tools/uuid-generator/',
        '/tools/unix-timestamp-converter/',
        '/tools/sha-hash-generator/',
        '/tools/text-diff/',
        '/tools/url-encoder/',
        '/tools/text-case-converter/',
        '/tools/word-counter/',
        '/tools/age-calculator/',
        '/tools/unit-converter/',
        '/tools/jwt-decoder/',
        '/tools/csv-json-converter/',
        '/tools/rotate-image/',
        '/tools/image-palette/',
        '/tools/css-gradient-generator/',
        '/tools/regex-tester/',
        '/tools/css-box-shadow-generator/',
        '/tools/color-blindness-simulator/',
        '/tools/image-watermark/',
        '/tools/image-to-pdf/',
        '/tools/barcode-generator/',
        '/tools/svg-to-png/',
        '/tools/date-difference-calculator/',
        '/tools/loan-calculator/',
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
        '/ar/tools/password-generator/',
        '/ur/tools/json-formatter/',
        '/vi/tools/color-converter/',
        '/ta/tools/exif-viewer/',
        '/fa/tools/image-converter/',
        '/ar/tools/color-contrast-checker/',
        '/ur/tools/uuid-generator/',
        '/vi/tools/unix-timestamp-converter/',
        '/ta/tools/sha-hash-generator/',
        '/fa/tools/text-diff/',
        '/ar/tools/url-encoder/',
        '/vi/tools/text-case-converter/',
        '/ur/tools/word-counter/',
        '/ar/tools/age-calculator/',
        '/vi/tools/unit-converter/',
        '/fa/tools/jwt-decoder/',
        '/ur/tools/csv-json-converter/',
        '/ar/tools/rotate-image/',
        '/vi/tools/image-palette/',
        '/fa/tools/css-gradient-generator/',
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
        await page.evaluate(() => document.fonts.ready);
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
        delayedEntrances: ['.hero-visual'].map(
          (selector) => {
            const style = getComputedStyle(document.querySelector(selector)!);
            return {
              selector,
              delay: seconds(style.animationDelay),
              duration: seconds(style.animationDuration),
              opacity: Number(style.opacity),
            };
          },
        ),
      };
    });
    expect(motion.heroAnimation).toBeLessThan(0.001);
    expect(motion.heroTransition).toBeLessThan(0.001);
    expect(motion.buttonTransition).toBeLessThan(0.001);
    expect(motion.scrollBehavior).toBe('auto');
    // Reduced motion must not hold the hero illustration behind its original 120 ms delay.
    for (const entrance of motion.delayedEntrances) {
      expect(entrance.delay, `${entrance.selector} delay`).toBeLessThan(0.001);
      expect(entrance.duration, `${entrance.selector} duration`).toBeLessThan(0.001);
      expect(entrance.opacity, `${entrance.selector} visibility`).toBe(1);
    }
  });

  test('home stats, category cards and tool deck stay inside the viewport for every locale', async ({
    page,
  }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const width of [320, 360, 390, 480, 640, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const code of LOCALE_CODES) {
        const path = code === 'en' ? '/' : `/${code}/`;
        await page.goto(path, { waitUntil: 'load' });
        await page.evaluate(() => document.fonts.ready);
        const geometry = await page.evaluate(() => {
          const box = (selector: string) => {
            const element = document.querySelector<HTMLElement>(selector);
            if (!element) throw new Error(`Missing ${selector}`);
            const rect = element.getBoundingClientRect();
            return {
              left: rect.left,
              right: rect.right,
              scrollWidth: element.scrollWidth,
              clientWidth: element.clientWidth,
            };
          };
          const cards = [...document.querySelectorAll<HTMLElement>('.category-card')].map((card) => {
            const rect = card.getBoundingClientRect();
            return { left: rect.left, right: rect.right };
          });
          const tools = [...document.querySelectorAll<HTMLElement>('.hero-tool')].map((tool) => {
            const rect = tool.getBoundingClientRect();
            return { left: rect.left, right: rect.right };
          });
          return {
            stats: box('.stats-band'),
            categories: box('.category-grid'),
            deck: box('.hero-deck'),
            cards,
            tools,
            viewport: window.innerWidth,
          };
        });
        const where = `${path} at ${width}px`;
        for (const [name, part] of [
          ['stats', geometry.stats],
          ['categories', geometry.categories],
          ['deck', geometry.deck],
        ] as const) {
          expect(part.scrollWidth, `${name} self-overflow for ${where}`).toBeLessThanOrEqual(
            part.clientWidth + 1,
          );
          expect(part.left, `${name} left edge for ${where}`).toBeGreaterThanOrEqual(-1);
          expect(part.right, `${name} right edge for ${where}`).toBeLessThanOrEqual(geometry.viewport + 1);
        }
        for (const card of geometry.cards) {
          expect(card.left, `category card left for ${where}`).toBeGreaterThanOrEqual(-1);
          expect(card.right, `category card right for ${where}`).toBeLessThanOrEqual(geometry.viewport + 1);
        }
        for (const tool of geometry.tools) {
          expect(tool.left, `hero tool left for ${where}`).toBeGreaterThanOrEqual(-1);
          expect(tool.right, `hero tool right for ${where}`).toBeLessThanOrEqual(geometry.viewport + 1);
        }
      }
    }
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

  test('short landscape viewports keep every header popover inside the screen and its last item reachable', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const { width, height } of [
      { width: 667, height: 375 },
      { width: 844, height: 390 },
      { width: 568, height: 320 },
    ]) {
      await page.setViewportSize({ width, height });
      for (const path of ['/', '/vi/', '/de/', '/ur/', '/ar/']) {
        const where = `${path} at ${width}x${height}`;
        await page.goto(path, { waitUntil: 'load' });
        await waitForIslandHydration(page, '.lang-button');

        const expectPanelInside = async (selector: string) => {
          const rect = await page.locator(selector).evaluate((element) => {
            const box = element.getBoundingClientRect();
            return { left: box.left, right: box.right, top: box.top, bottom: box.bottom };
          });
          expect(rect.left, `${selector} left for ${where}`).toBeGreaterThanOrEqual(8);
          expect(rect.right, `${selector} right for ${where}`).toBeLessThanOrEqual(width - 8);
          expect(rect.top, `${selector} top for ${where}`).toBeGreaterThanOrEqual(8);
          expect(rect.bottom, `${selector} bottom for ${where}`).toBeLessThanOrEqual(height - 8);
        };

        await page.locator('.lang-button').click();
        await page.locator('.lang-panel').waitFor({ state: 'visible' });
        await expectPanelInside('.lang-panel');
        const languageList = page.locator('.lang-list');
        await languageList.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        const lastLanguage = await page.locator('.lang-option').last().boundingBox();
        const languageBox = await languageList.boundingBox();
        expect(lastLanguage, `last language box for ${where}`).not.toBeNull();
        expect(languageBox, `language list box for ${where}`).not.toBeNull();
        if (lastLanguage && languageBox) {
          expect(lastLanguage.y, `last language top for ${where}`).toBeGreaterThanOrEqual(
            languageBox.y - 1,
          );
          expect(lastLanguage.y + lastLanguage.height, `last language bottom for ${where}`).toBeLessThanOrEqual(
            Math.min(languageBox.y + languageBox.height, height) + 1,
          );
        }
        await page.keyboard.press('Escape');

        await page.locator('.theme-button').click();
        await page.locator('.theme-menu').waitFor({ state: 'visible' });
        await expectPanelInside('.theme-menu');
        await page.keyboard.press('Escape');

        await page.locator('.menu-toggle').click();
        await page.locator('.mobile-panel').waitFor({ state: 'visible' });
        await expectPanelInside('.mobile-panel');
        const mobilePanel = page.locator('.mobile-panel');
        await mobilePanel.evaluate((element) => {
          element.scrollTop = element.scrollHeight;
        });
        const lastMobileLink = await mobilePanel.locator('.mobile-link').last().boundingBox();
        const mobileBox = await mobilePanel.boundingBox();
        expect(lastMobileLink, `last mobile link for ${where}`).not.toBeNull();
        expect(mobileBox, `mobile panel box for ${where}`).not.toBeNull();
        if (lastMobileLink && mobileBox) {
          expect(lastMobileLink.y, `last mobile link top for ${where}`).toBeGreaterThanOrEqual(
            mobileBox.y - 1,
          );
          expect(
            lastMobileLink.y + lastMobileLink.height,
            `last mobile link bottom for ${where}`,
          ).toBeLessThanOrEqual(Math.min(mobileBox.y + mobileBox.height, height) + 1);
        }
        await page.keyboard.press('Escape');

        await page.locator('.header-search-button').click();
        await page.locator('.search-results').waitFor({ state: 'visible' });
        await expectPanelInside('.search-dialog');
        await page.keyboard.press('Escape');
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

  test('directory tag filters wrap inside the controls and stay clickable at every width', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    for (const width of [320, 390, 768, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of ['/tools/', '/vi/tools/', '/ar/tools/', '/ur/tools/', '/pnb/tools/']) {
        await page.goto(path, { waitUntil: 'load' });
        await expect(page.locator('.directory')).toHaveAttribute('data-ready', 'true');
        const geometry = await page.evaluate(() => {
          const row = document.querySelector<HTMLElement>('.directory-tag-row');
          const controls = document.querySelector<HTMLElement>('.directory-controls');
          if (!row || !controls) throw new Error('Directory filter rows missing');
          const rowBox = row.getBoundingClientRect();
          const controlsBox = controls.getBoundingClientRect();
          const chips = [...row.querySelectorAll<HTMLElement>('.tag-filter, .tag-panel-toggle')].map((chip) => {
            const rect = chip.getBoundingClientRect();
            return {
              text: (chip.textContent ?? '').trim(),
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
            };
          });
          return {
            row: {
              left: rowBox.left,
              right: rowBox.right,
              scrollWidth: row.scrollWidth,
              clientWidth: row.clientWidth,
              overflowX: getComputedStyle(row).overflowX,
            },
            controls: { left: controlsBox.left, right: controlsBox.right },
            chips,
            documentWidth: document.documentElement.scrollWidth,
          };
        });
        expect(geometry.chips.length, `${path} at ${width}px`).toBeGreaterThan(5);
        // Every chip must be laid out inside the visible row, never hidden in a horizontal scroller.
        expect(geometry.row.scrollWidth, `hidden tag overflow for ${path} at ${width}px`).toBeLessThanOrEqual(
          geometry.row.clientWidth + 1,
        );
        expect(geometry.row.overflowX, `${path} at ${width}px`).not.toBe('auto');
        expect(geometry.row.left).toBeGreaterThanOrEqual(geometry.controls.left - 0.5);
        expect(geometry.row.right).toBeLessThanOrEqual(geometry.controls.right + 0.5);
        expect(geometry.documentWidth).toBeLessThanOrEqual(width + 1);
        for (const chip of geometry.chips) {
          expect(chip.left, `${chip.text} left edge at ${path} ${width}px`).toBeGreaterThanOrEqual(
            geometry.row.left - 0.5,
          );
          expect(chip.right, `${chip.text} right edge at ${path} ${width}px`).toBeLessThanOrEqual(
            geometry.row.right + 0.5,
          );
        }
        const last = page.locator('.tag-filter').last();
        const lastLabel = (await last.textContent())!.trim();
        await last.click();
        const selected = page.locator('.tag-filter[aria-pressed="true"]');
        await expect(selected).toHaveText(lastLabel);
        await selected.evaluate((element) => element.scrollIntoView({ block: 'center', behavior: 'instant' }));
        await expect(selected).toBeInViewport({ ratio: 1 });

        await page.locator('.tag-panel-toggle').click();
        const panel = page.locator('.tag-panel');
        await expect(panel).toBeVisible();
        await expect(panel.locator('.tag-panel-input')).toBeFocused();
        const panelBox = await panel.boundingBox();
        expect(panelBox, `tag panel missing at ${path} ${width}px`).not.toBeNull();
        expect(panelBox!.x, `tag panel left at ${path} ${width}px`).toBeGreaterThanOrEqual(-1);
        expect(panelBox!.x + panelBox!.width, `tag panel right at ${path} ${width}px`).toBeLessThanOrEqual(
          width + 1,
        );
        const panelLayout = await page.evaluate(() => {
          const current = document.querySelector<HTMLElement>('.tag-panel');
          const controls = document.querySelector<HTMLElement>('.directory-controls');
          const status = document.querySelector<HTMLElement>('.directory-status-row');
          if (!current || !controls || !status) throw new Error('Tag panel layout missing');
          const panelRect = current.getBoundingClientRect();
          const controlsRect = controls.getBoundingClientRect();
          const statusRect = status.getBoundingClientRect();
          return {
            position: getComputedStyle(current).position,
            panel: panelRect.toJSON(),
            controls: controlsRect.toJSON(),
            statusTop: statusRect.top,
            viewportHeight: window.innerHeight,
          };
        });
        if (width <= 640) {
          expect(panelLayout.position, `tag panel flow at ${path} ${width}px`).toBe('static');
          expect(panelLayout.panel.left, `tag panel left at ${path} ${width}px`).toBeGreaterThanOrEqual(
            panelLayout.controls.left - 0.5,
          );
          expect(panelLayout.panel.right, `tag panel right at ${path} ${width}px`).toBeLessThanOrEqual(
            panelLayout.controls.right + 0.5,
          );
          expect(panelLayout.panel.top, `tag panel top at ${path} ${width}px`).toBeGreaterThanOrEqual(0);
          expect(panelLayout.panel.bottom, `tag panel bottom at ${path} ${width}px`).toBeLessThanOrEqual(
            panelLayout.viewportHeight + 1,
          );
          expect(
            panelLayout.panel.bottom,
            `tag panel overlaps results at ${path} ${width}px`,
          ).toBeLessThanOrEqual(panelLayout.statusTop + 0.5);
        }
        await expectNoHorizontalOverflow(page);
        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);
      }
    }
  });

  test('QR color fields never truncate localized labels at narrow widths', async ({ page }) => {
    test.setTimeout(120_000);
    const paths = [
      '/tools/qr-code/',
      '/vi/tools/qr-code/',
      '/id/tools/qr-code/',
      '/de/tools/qr-code/',
      '/ar/tools/qr-code/',
    ];
    for (const width of [1440, 390, 360, 320]) {
      await page.setViewportSize({ width, height: 900 });
      for (const path of paths) {
        await page.goto(path, { waitUntil: 'load' });
        await waitForIslandHydration(page, '.color-row');
        const geometry = await page.evaluate(() => {
          const controls = document.querySelector<HTMLElement>('.qr-controls');
          if (!controls) throw new Error('QR controls missing');
          const controlsBox = controls.getBoundingClientRect();
          const fields = [...controls.querySelectorAll<HTMLElement>('.color-field')].map((field) => {
            const rect = field.getBoundingClientRect();
            const label = field.querySelector<HTMLElement>('.color-label');
            if (!label) throw new Error('QR color label missing');
            const labelRect = label.getBoundingClientRect();
            return {
              text: (label.textContent ?? '').trim(),
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
              labelScrollWidth: label.scrollWidth,
              labelClientWidth: label.clientWidth,
              labelScrollHeight: label.scrollHeight,
              labelClientHeight: label.clientHeight,
              labelTextOverflow: getComputedStyle(label).textOverflow,
              labelBox: {
                left: labelRect.left,
                right: labelRect.right,
                top: labelRect.top,
                bottom: labelRect.bottom,
              },
            };
          });
          return {
            controls: { left: controlsBox.left, right: controlsBox.right },
            fields,
            documentWidth: document.documentElement.scrollWidth,
          };
        });
        expect(geometry.fields).toHaveLength(2);
        expect(geometry.documentWidth).toBeLessThanOrEqual(width + 1);
        for (const field of geometry.fields) {
          const where = `${field.text} at ${path} ${width}px`;
          expect(field.labelScrollWidth, `truncated width for ${where}`).toBeLessThanOrEqual(
            field.labelClientWidth + 1,
          );
          expect(field.labelScrollHeight, `clipped height for ${where}`).toBeLessThanOrEqual(
            field.labelClientHeight + 1,
          );
          expect(field.labelTextOverflow, `ellipsis on ${where}`).not.toBe('ellipsis');
          expect(field.left, `field left edge for ${where}`).toBeGreaterThanOrEqual(
            geometry.controls.left - 0.5,
          );
          expect(field.right, `field right edge for ${where}`).toBeLessThanOrEqual(
            geometry.controls.right + 0.5,
          );
          expect(field.labelBox.left, `label left edge for ${where}`).toBeGreaterThanOrEqual(
            field.left - 0.5,
          );
          expect(field.labelBox.right, `label right edge for ${where}`).toBeLessThanOrEqual(
            field.right + 0.5,
          );
        }
        const [first, second] = geometry.fields;
        if (!first || !second) throw new Error('QR color fields missing');
        // Fields either share a row without overlapping or stack cleanly below each other.
        const sideBySide = Math.abs(first.top - second.top) < 1;
        if (sideBySide) {
          expect(Math.max(first.left, second.left)).toBeGreaterThanOrEqual(
            Math.min(first.right, second.right) - 0.5,
          );
        } else {
          expect(Math.max(first.top, second.top)).toBeGreaterThanOrEqual(
            Math.min(first.bottom, second.bottom) - 0.5,
          );
        }
        if (width === 320) expect(sideBySide, `stacked color fields for ${path}`).toBe(false);
        if (width === 1440) expect(sideBySide, `two-column color fields for ${path}`).toBe(true);
      }
    }
  });

  test('empty quick-search state stays fully readable in short landscape viewports', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const { width, height } of [
      { width: 844, height: 390 },
      { width: 667, height: 375 },
      { width: 568, height: 320 },
    ]) {
      await page.setViewportSize({ width, height });
      for (const path of [
        '/',
        '/vi/',
        '/de/',
        '/ru/',
        '/hi/',
        '/bn/',
        '/ta/',
        '/ur/',
        '/pnb/',
        '/ar/',
        '/fr/',
        '/sw/',
      ]) {
        const where = `${path} at ${width}x${height}`;
        await page.goto(path, { waitUntil: 'load' });
        await waitForIslandHydration(page, '.header-search-button');
        await page.locator('.header-search-button').click();
        await expect(page.locator('.search-dialog-input')).toBeVisible();
        await page.locator('.search-dialog-input').fill('zzzzqqqzzzz');
        await expect(page.locator('.search-empty')).toBeVisible();

        const geometry = await page.evaluate(() => {
          const box = (selector: string) => {
            const element = document.querySelector<HTMLElement>(selector);
            if (!element) return null;
            const rect = element.getBoundingClientRect();
            return {
              left: rect.left,
              right: rect.right,
              top: rect.top,
              bottom: rect.bottom,
              scrollWidth: element.scrollWidth,
              clientWidth: element.clientWidth,
              scrollHeight: element.scrollHeight,
              clientHeight: element.clientHeight,
              scrollTop: element.scrollTop,
              display: getComputedStyle(element).display,
            };
          };
          return {
            dialog: box('.search-dialog'),
            body: box('.search-dialog-body'),
            empty: box('.search-empty'),
            icon: box('.search-empty-icon'),
            title: box('.search-empty-title'),
            message: box('.search-empty-body'),
          };
        });
        for (const key of ['dialog', 'body', 'empty', 'icon', 'title', 'message'] as const) {
          expect(geometry[key], `${key} exists for ${where}`).not.toBeNull();
        }
        const { dialog, body, empty, icon, title, message } = geometry;
        if (!dialog || !body || !empty || !icon || !title || !message) continue;
        const clip = {
          left: Math.max(dialog.left, body.left),
          right: Math.min(dialog.right, body.right),
          top: Math.max(dialog.top, body.top),
          bottom: Math.min(dialog.bottom, body.bottom),
        };
        expect(dialog.left, `dialog left for ${where}`).toBeGreaterThanOrEqual(0);
        expect(dialog.right, `dialog right for ${where}`).toBeLessThanOrEqual(width);
        expect(dialog.top, `dialog top for ${where}`).toBeGreaterThanOrEqual(0);
        expect(dialog.bottom, `dialog bottom for ${where}`).toBeLessThanOrEqual(height);
        expect(body.scrollWidth, `body horizontal overflow for ${where}`).toBeLessThanOrEqual(
          body.clientWidth + 1,
        );
        expect(body.scrollHeight, `empty state needs interior scroll for ${where}`).toBeLessThanOrEqual(
          body.clientHeight + 1,
        );
        const visibleParts = icon.display === 'none' ? { empty, title, message } : { empty, icon, title, message };
        for (const [label, item] of Object.entries(visibleParts)) {
          expect(item.left, `${label} left for ${where}`).toBeGreaterThanOrEqual(clip.left - 0.5);
          expect(item.right, `${label} right for ${where}`).toBeLessThanOrEqual(clip.right + 0.5);
          expect(item.top, `${label} top for ${where}`).toBeGreaterThanOrEqual(clip.top - 0.5);
          expect(item.bottom, `${label} bottom for ${where}`).toBeLessThanOrEqual(clip.bottom + 0.5);
        }
        await page.keyboard.press('Escape');
      }
    }
  });

  test('language menu opens with the active language scrolled into view', async ({ page }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const { width, height } of [
      { width: 1440, height: 900 },
      { width: 390, height: 844 },
      { width: 667, height: 375 },
    ]) {
      await page.setViewportSize({ width, height });
      for (const path of ['/vi/', '/de/', '/ru/', '/ta/', '/ur/', '/pnb/', '/ar/']) {
        const where = `${path} at ${width}x${height}`;
        await page.goto(path, { waitUntil: 'load' });
        await waitForIslandHydration(page, '.lang-button');
        await page.locator('.lang-button').click();
        await expect(page.locator('.lang-panel')).toBeVisible();
        const active = page.locator('.lang-list .lang-option[aria-current="true"]');
        await expect(active, `one active language for ${where}`).toHaveCount(1);
        await expect
          .poll(
            () =>
              active.evaluate((element) => {
                const list = element.closest<HTMLElement>('.lang-list');
                if (!list) return false;
                const row = element.getBoundingClientRect();
                const viewport = list.getBoundingClientRect();
                return (
                  row.top >= viewport.top - 1 &&
                  row.bottom <= viewport.bottom + 1 &&
                  row.left >= viewport.left - 1 &&
                  row.right <= viewport.right + 1
                );
              }),
            { message: `active language visible on open for ${where}`, timeout: 3000 },
          )
          .toBe(true);
        const scroll = await page.locator('.lang-list').evaluate((list) => ({
          top: list.scrollTop,
          distance: Math.max(0, list.scrollHeight - list.clientHeight),
        }));
        expect(scroll.top, `active row scroll offset for ${where}`).toBeGreaterThanOrEqual(0);
        expect(scroll.top, `active row within list range for ${where}`).toBeLessThanOrEqual(
          scroll.distance + 0.5,
        );
        await page.keyboard.press('Escape');
      }
    }
  });
});
