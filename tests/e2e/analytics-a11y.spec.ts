import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import {
  EMPTY_STORAGE_STATE,
  EXPECTED_GTM_URL,
  analyticsNotice,
  expectGtmLoadedOnce,
  probeGoogle,
} from './analytics-support';

test.use({ storageState: EMPTY_STORAGE_STATE });

const TARGETS = [
  { name: 'English desktop light', path: '/', width: 1280, height: 900, theme: 'light' },
  { name: 'English desktop dark', path: '/', width: 1280, height: 900, theme: 'dark' },
  { name: 'Vietnamese home on a narrow phone', path: '/vi/', width: 320, height: 820, theme: 'light' },
  { name: 'Arabic RTL dark on a phone', path: '/ar/', width: 390, height: 844, theme: 'dark' },
  { name: 'Urdu RTL on a narrow phone', path: '/ur/', width: 360, height: 800, theme: 'light' },
] as const;

test.describe('Always-on analytics notice accessibility', () => {
  for (const target of TARGETS) {
    test(`${target.name} notice has no automated WCAG A/AA or best-practice violations`, async ({
      page,
    }) => {
      const google = await probeGoogle(page);
      await page.setViewportSize({ width: target.width, height: target.height });
      await page.emulateMedia({ colorScheme: target.theme === 'dark' ? 'dark' : 'light' });
      await page.goto(target.path);
      await expectGtmLoadedOnce(page);
      await expect(analyticsNotice(page)).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute(
        'data-theme',
        target.theme === 'dark' ? 'dark' : 'light',
      );
      // Let the entry animation finish before axe measures contrast.
      await page.waitForTimeout(450);

      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
        .analyze();
      expect(
        results.violations.map((violation) => ({
          id: violation.id,
          impact: violation.impact,
          help: violation.help,
          nodes: violation.nodes.map((node) => ({
            target: node.target,
            summary: node.failureSummary,
          })),
        })),
      ).toEqual([]);
      expect(google.externalRequests).toEqual([EXPECTED_GTM_URL]);
    });
  }
});
