import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { expectLayoutFits } from './support';

const MATRIX: Array<{ width: number; path: string }> = [];
const PAGES = [
  '/',
  '/tools/qr-code/',
  '/tools/compress-image/',
  '/tools/youtube-thumbnail/',
  '/ar/',
  '/ar/tools/qr-code/',
  '/ar/tools/compress-image/',
  '/ar/tools/youtube-thumbnail/',
  '/ur/',
  '/hi/tools/qr-code/',
  '/de/',
  '/vi/tools/compress-image/',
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
      language: box('.lang-button'),
      desktopNav: box('.desktop-nav'),
    };
  });
  expect(metrics.header).not.toBeNull();
  const { header, brand, actions, toggle, theme, language, desktopNav } = metrics;
  if (!header || !brand || !actions || !toggle || !theme || !language || !desktopNav) {
    throw new Error('Header controls missing');
  }
  expect(brand.width).toBeGreaterThan(0);
  expect(brand.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(brand.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(actions.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(actions.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(theme.left).toBeGreaterThanOrEqual(header.left - 0.5);
  expect(language.right).toBeLessThanOrEqual(header.right + 0.5);
  expect(language.left).toBeGreaterThanOrEqual(header.left - 0.5);
  if (width < 1120) {
    expect(toggle.display).not.toBe('none');
    expect(toggle.left).toBeGreaterThanOrEqual(header.left - 0.5);
    expect(toggle.right).toBeLessThanOrEqual(header.right + 0.5);
    expect(toggle.width).toBeGreaterThanOrEqual(38);
    expect(language.width).toBeGreaterThanOrEqual(44);
    expect(desktopNav.display).toBe('none');
  } else {
    expect(toggle.display).toBe('none');
    expect(desktopNav.display).not.toBe('none');
  }
}

test.describe('Responsive layout', () => {
  test('home, three tools, and RTL/variant locales never overflow at 1440/1024/768/390', async ({
    page,
  }) => {
    test.setTimeout(120_000);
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
    test.setTimeout(120_000);
    for (const width of [360, 320]) {
      await page.setViewportSize({ width, height: 820 });
      for (const path of ['/', '/es/', '/ru/', '/ar/', '/ur/', '/hi/', '/vi/', '/de/', '/tools/qr-code/', '/ar/tools/compress-image/']) {
        await page.goto(path, { waitUntil: 'load' });
        await page.waitForTimeout(180);
        await expectLayoutFits(page);
        await expectHeaderContained(page, width);
      }
    }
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
});
