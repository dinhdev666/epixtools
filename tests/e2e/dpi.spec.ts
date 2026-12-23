import { expect, test } from '@playwright/test';
import type { Locator, Page } from '@playwright/test';
import { expectNoHorizontalOverflow } from './support';

const studioFor = (page: Page): Locator => page.getByRole('region', { name: 'Screen DPI Checker' });

const CARD_WIDTH_MM = 85.6;
const CARD_HEIGHT_MM = 53.98;
const MM_PER_INCH = 25.4;
const DEFAULT_CARD_PX = 324;

interface ReportedMetrics {
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  colorDepth: number;
}

async function readReportedMetrics(page: Page): Promise<ReportedMetrics> {
  return page.evaluate(() => ({
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: window.devicePixelRatio,
    colorDepth: window.screen.colorDepth,
  }));
}

function formatCount(value: number): string {
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value);
}

function resolution(width: number, height: number): string {
  return `${formatCount(width)} × ${formatCount(height)} px`;
}

function parseLocaleNumber(text: string): number {
  return Number(text.replace(/[^\d.,-]/g, '').replace(/,/g, ''));
}

/** Drive the controlled range input the way a drag or keyboard step would. */
async function setRangeValue(slider: Locator, value: number): Promise<void> {
  await slider.evaluate((element, nextValue) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) throw new Error('HTMLInputElement value setter is unavailable');
    setter.call(input, String(nextValue));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, value);
}

async function resultTexts(container: Locator): Promise<[string, string]> {
  const values = (await container.locator('.dpi-result-value').allInnerTexts()).map((text) =>
    text.trim(),
  );
  expect(values).toHaveLength(2);
  const [first, second] = values;
  if (first === undefined || second === undefined) {
    throw new Error('Expected a density value and a dot pitch value');
  }
  return [first, second];
}

async function resultValues(container: Locator): Promise<{ ppi: number; pitch: number }> {
  const [densityText, pitchText] = await resultTexts(container);
  expect(densityText).toMatch(/PPI$/);
  expect(pitchText).toMatch(/mm$/);
  return { ppi: parseLocaleNumber(densityText), pitch: parseLocaleNumber(pitchText) };
}

const PPI_TOLERANCE = 0.051;
const PITCH_TOLERANCE = 0.00051;

test.describe('Screen DPI Checker', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/tools/screen-dpi/');
    await expect(studioFor(page)).toBeVisible();
  });

  test('shows browser-reported values and states they are not physical DPI', async ({ page }) => {
    const studio = studioFor(page);
    await expect(studio.locator('.dpi-metrics')).toBeVisible();
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);
    await expect(studio.locator('.dpi-metric')).toHaveCount(6);

    const reported = await readReportedMetrics(page);
    const deviceWidth = Math.round(reported.screenWidth * reported.dpr);
    const deviceHeight = Math.round(reported.screenHeight * reported.dpr);

    for (const selector of [
      '.dpi-dpr',
      '.dpi-screen',
      '.dpi-viewport',
      '.dpi-device',
      '.dpi-depth',
      '.dpi-css',
    ]) {
      await expect(studio.locator(selector)).toBeVisible();
    }

    const dprText = (await studio.locator('.dpi-dpr .dpi-metric-value').innerText()).trim();
    expect(dprText.endsWith('×')).toBe(true);
    expect(Number(dprText.replace('×', '').trim())).toBeCloseTo(reported.dpr, 2);

    await expect(studio.locator('.dpi-screen .dpi-metric-value')).toHaveText(
      resolution(reported.screenWidth, reported.screenHeight),
    );
    await expect(studio.locator('.dpi-viewport .dpi-metric-value')).toHaveText(
      resolution(reported.viewportWidth, reported.viewportHeight),
    );
    await expect(studio.locator('.dpi-device .dpi-metric-value')).toHaveText(
      resolution(deviceWidth, deviceHeight),
    );
    await expect(studio.locator('.dpi-depth .dpi-metric-value')).toHaveText(
      `${formatCount(reported.colorDepth)}-bit`,
    );
    await expect(studio.locator('.dpi-css .dpi-metric-value')).toHaveText('96 DPI');

    await expect(studio.locator('.dpi-dpr')).toContainText('Device pixel ratio');
    await expect(studio.locator('.dpi-screen')).toContainText('Screen resolution');
    await expect(studio.locator('.dpi-viewport')).toContainText('Browser viewport');
    await expect(studio.locator('.dpi-device')).toContainText('Estimated device pixels');
    await expect(studio.locator('.dpi-depth')).toContainText('Color depth');
    await expect(studio.locator('.dpi-css')).toContainText('CSS reference density');

    const detectedNote = studio.locator('.dpi-detected-note');
    await expect(detectedNote).toBeVisible();
    await expect(detectedNote).toContainText('not the physical size');
    await expect(studio.locator('.dpi-section-intro')).toContainText(
      'Browsers do not expose a screen’s physical DPI',
    );
    await expect(studio.locator('.dpi-estimate-note')).toContainText(
      'Estimates vary with browser zoom',
    );
    await expect(studio.locator('.dpi-why')).toContainText('DPI, PPI, and what you are seeing');
  });

  test('moves the bank card at its real CSS width and updates estimated density', async ({
    page,
  }) => {
    const studio = studioFor(page);
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);

    const slider = studio.locator('#dpi-card-range');
    const card = studio.locator('.dpi-card');
    const calibration = studio.locator('.dpi-calibration-result');

    await expect(slider).toHaveAttribute('type', 'range');
    await expect(slider).toHaveAttribute('min', '160');
    await expect(slider).toHaveAttribute('max', '760');
    await expect(slider).toHaveAttribute('step', '1');
    await expect(slider).toHaveValue(String(DEFAULT_CARD_PX));
    await expect(studio.locator('.dpi-slider-label')).toHaveText(
      `On-screen card width: ${DEFAULT_CARD_PX} px`,
    );
    await expect(card).toHaveCSS('width', `${DEFAULT_CARD_PX}px`);
    await expect(studio.locator('.dpi-card-stage')).toContainText('Bank card · 85.60 × 53.98 mm');
    await expect(calibration.locator('.dpi-result-kicker')).toHaveText('Calibrate with a bank card');
    await expect(calibration.locator('.dpi-result-value')).toHaveText(['—', '—']);
    await expect(calibration).toContainText('Estimated PPI / DPI');
    await expect(calibration).toContainText('Dot pitch');

    const reported = await readReportedMetrics(page);

    const defaultBox = await card.boundingBox();
    expect(defaultBox).not.toBeNull();
    if (defaultBox) {
      expect(defaultBox.width).toBeCloseTo(DEFAULT_CARD_PX, 0);
      expect(defaultBox.height).toBeCloseTo(
        (defaultBox.width * CARD_HEIGHT_MM) / CARD_WIDTH_MM,
        0,
      );
    }

    await setRangeValue(slider, 400);
    await expect(slider).toHaveValue('400');
    await expect(studio.locator('.dpi-slider-label')).toHaveText('On-screen card width: 400 px');
    await expect(card).toHaveCSS('width', '400px');
    await expect(calibration.locator('.dpi-result-kicker')).toHaveText('From card calibration');

    const movedBox = await card.boundingBox();
    expect(movedBox).not.toBeNull();
    if (movedBox) {
      expect(movedBox.width).toBeCloseTo(400, 0);
      expect(movedBox.height).toBeCloseTo((movedBox.width * CARD_HEIGHT_MM) / CARD_WIDTH_MM, 0);
    }

    const expectedPpi = ((400 * MM_PER_INCH) / CARD_WIDTH_MM) * reported.dpr;
    const updated = await resultValues(calibration);
    expect(Math.abs(updated.ppi - expectedPpi)).toBeLessThanOrEqual(PPI_TOLERANCE);
    expect(Math.abs(updated.pitch - MM_PER_INCH / expectedPpi)).toBeLessThanOrEqual(
      PITCH_TOLERANCE,
    );

    await studio.locator('.dpi-reset').click();
    await expect(slider).toHaveValue(String(DEFAULT_CARD_PX));
    await expect(card).toHaveCSS('width', `${DEFAULT_CARD_PX}px`);
    await expect(studio.locator('.dpi-slider-label')).toHaveText(
      `On-screen card width: ${DEFAULT_CARD_PX} px`,
    );
    await expect(calibration.locator('.dpi-result-kicker')).toHaveText('Calibrate with a bank card');
    await expect(calibration.locator('.dpi-result-value')).toHaveText(['—', '—']);
  });

  test('estimates density from the diagonal and validates the input', async ({ page }) => {
    const studio = studioFor(page);
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);

    const input = studio.locator('#dpi-diagonal');
    const error = studio.locator('.dpi-diagonal-error');
    const result = studio.locator('.dpi-diagonal-result');

    await expect(input).toHaveAttribute('type', 'number');
    await expect(input).toHaveAttribute('inputmode', 'decimal');
    await expect(input).toHaveAttribute('min', '3');
    await expect(input).toHaveAttribute('max', '200');
    await expect(input).toHaveAttribute('step', '0.1');
    await expect(input).toHaveAttribute('placeholder', 'For example, 27');
    await expect(studio.locator('.dpi-diagonal-label')).toHaveText('Diagonal size (inches)');
    await expect(input).toHaveValue('');
    await expect(error).toHaveCount(0);
    await expect(result).toHaveCount(0);

    await input.fill('1');
    await expect(error).toBeVisible();
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText('Enter a diagonal between 3 and 200 inches.');
    await expect(input).toHaveAttribute('aria-invalid', 'true');
    await expect(result).toHaveCount(0);

    await input.fill('200.1');
    await expect(error).toBeVisible();
    await expect(result).toHaveCount(0);

    await input.fill('');
    await expect(error).toHaveCount(0);
    await expect(result).toHaveCount(0);
    await expect(input).not.toHaveAttribute('aria-invalid', 'true');

    await input.fill('27.0');
    await expect(error).toHaveCount(0);
    await expect(result).toBeVisible();
    await expect(studio.locator('.dpi-diagonal-result .dpi-result-kicker')).toHaveText(
      'From 27-inch diagonal',
    );
    await expect(result).toContainText('Estimated PPI / DPI');
    await expect(result).toContainText('Dot pitch');

    const reported = await readReportedMetrics(page);
    const deviceWidth = Math.round(reported.screenWidth * reported.dpr);
    const deviceHeight = Math.round(reported.screenHeight * reported.dpr);
    const expectedPpi = Math.hypot(deviceWidth, deviceHeight) / 27;
    const shown = await resultValues(result);
    expect(Math.abs(shown.ppi - expectedPpi)).toBeLessThanOrEqual(PPI_TOLERANCE);
    expect(Math.abs(shown.pitch - MM_PER_INCH / expectedPpi)).toBeLessThanOrEqual(
      PITCH_TOLERANCE,
    );

    await input.fill('');
    await expect(result).toHaveCount(0);
    await expect(error).toHaveCount(0);
  });

  test('does not display or copy the default slider position as a calibrated estimate', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const studio = studioFor(page);
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);

    const calibration = studio.locator('.dpi-calibration-result');
    await expect(calibration.locator('.dpi-result-kicker')).toHaveText('Calibrate with a bank card');
    await expect(calibration.locator('.dpi-result-value')).toHaveText(['—', '—']);

    await studio.locator('#dpi-diagonal').fill('27');
    await expect(studio.locator('.dpi-diagonal-result')).toBeVisible();
    await studio.locator('.dpi-copy').click();
    await expect(studio.locator('.dpi-copy-status')).toHaveText('Results copied');

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('Detected by your browser:');
    expect(copied).toContain('From 27-inch diagonal:');
    expect(copied).not.toContain('From card calibration');
    expect(copied.match(/^Estimated PPI \/ DPI:/gm) ?? []).toHaveLength(1);
  });

  test('copies a localized plain-text summary that includes PPI and dot pitch', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    const studio = studioFor(page);
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);

    await setRangeValue(studio.locator('#dpi-card-range'), 400);
    await expect(studio.locator('.dpi-card')).toHaveCSS('width', '400px');
    await studio.locator('#dpi-diagonal').fill('27');
    await expect(studio.locator('.dpi-diagonal-result')).toBeVisible();

    const reported = await readReportedMetrics(page);
    const deviceWidth = Math.round(reported.screenWidth * reported.dpr);
    const deviceHeight = Math.round(reported.screenHeight * reported.dpr);
    const dprText = (await studio.locator('.dpi-dpr .dpi-metric-value').innerText()).trim();
    const screenText = (await studio.locator('.dpi-screen .dpi-metric-value').innerText()).trim();
    const viewportText = (
      await studio.locator('.dpi-viewport .dpi-metric-value').innerText()
    ).trim();
    const depthText = (await studio.locator('.dpi-depth .dpi-metric-value').innerText()).trim();
    const [calibrationPpi, calibrationPitch] = await resultTexts(
      studio.locator('.dpi-calibration-result'),
    );
    const [diagonalPpi, diagonalPitch] = await resultTexts(studio.locator('.dpi-diagonal-result'));

    const copyButton = studio.locator('.dpi-copy');
    const status = studio.locator('.dpi-copy-status');
    await expect(copyButton).toHaveText('Copy results');
    await copyButton.click();

    await expect(status).toHaveText('Results copied');
    await expect(status).toHaveAttribute('role', 'status');
    await expect(status).toHaveAttribute('aria-live', 'polite');
    await expect(studio.locator('.dpi-copy-error')).toHaveCount(0);

    const copied = await page.evaluate(() => navigator.clipboard.readText());
    expect(copied).toContain('Screen DPI Checker');
    expect(copied).toContain('Detected by your browser:');
    expect(copied).toContain(`Device pixel ratio: ${dprText}`);
    expect(copied).toContain(`Screen resolution: ${screenText}`);
    expect(copied).toContain(`Browser viewport: ${viewportText}`);
    expect(copied).toContain(
      `Estimated device pixels: ${resolution(deviceWidth, deviceHeight)}`,
    );
    expect(copied).toContain(`Color depth: ${depthText}`);
    expect(copied).toContain('From card calibration:');
    expect(copied).toContain(`Estimated PPI / DPI: ${calibrationPpi}`);
    expect(copied).toContain(`Dot pitch: ${calibrationPitch}`);
    expect(copied).toContain('From 27-inch diagonal:');
    expect(copied).toContain(`Estimated PPI / DPI: ${diagonalPpi}`);
    expect(copied).toContain(`Dot pitch: ${diagonalPitch}`);
    expect(copied).toMatch(/\d+[.,]\d+ PPI/);
    expect(copied).toMatch(/\d+[.,]\d+ mm/);
    expect(copied.split(' PPI').length - 1).toBeGreaterThanOrEqual(2);

    await expect(status).toHaveText('', { timeout: 5000 });
  });

  test('announces a copy error when both clipboard paths are unavailable', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { configurable: true, get: () => undefined });
      document.execCommand = () => false;
    });
    await page.goto('/tools/screen-dpi/');
    const studio = studioFor(page);
    await expect(studio).toBeVisible();
    await expect(studio.locator('.dpi-detecting')).toHaveCount(0);

    await studio.locator('.dpi-copy').click();
    const alert = studio.locator('.dpi-copy-error');
    await expect(alert).toBeVisible();
    await expect(alert).toHaveAttribute('role', 'alert');
    await expect(alert).toContainText('Couldn’t copy automatically');
    await expect(studio.locator('.dpi-copy-status')).toHaveText('');
  });

  for (const width of [390, 320]) {
    test(`keeps the document inside a ${width}px viewport while the card stays real-size`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/tools/screen-dpi/');
      const studio = studioFor(page);
      await expect(studio).toBeVisible();
      await expect(studio.locator('.dpi-detecting')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);

      const card = studio.locator('.dpi-card');
      const stage = studio.locator('.dpi-card-stage');
      await expect(card).toHaveCSS('width', `${DEFAULT_CARD_PX}px`);
      const box = await card.boundingBox();
      expect(box).not.toBeNull();
      if (box) expect(box.width).toBeCloseTo(DEFAULT_CARD_PX, 0);

      const stageMetrics = await stage.evaluate((element) => {
        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();
        return {
          overflowX: style.overflowX,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
          left: rect.left,
          right: rect.right,
        };
      });
      expect(['auto', 'scroll']).toContain(stageMetrics.overflowX);
      expect(stageMetrics.scrollWidth).toBeGreaterThan(stageMetrics.clientWidth);
      expect(stageMetrics.left).toBeGreaterThanOrEqual(-1);
      expect(stageMetrics.right).toBeLessThanOrEqual(width + 1);

      // Scroll the card inside its own stage, then exercise the result and error states.
      await stage.evaluate((element) => {
        element.scrollLeft = element.scrollWidth;
      });
      await expectNoHorizontalOverflow(page);

      await studio.locator('#dpi-diagonal').fill('27');
      await expect(studio.locator('.dpi-diagonal-result')).toBeVisible();
      await expectNoHorizontalOverflow(page);

      await studio.locator('#dpi-diagonal').fill('1');
      await expect(studio.locator('.dpi-diagonal-error')).toBeVisible();
      await expect(studio.locator('.dpi-diagonal-result')).toHaveCount(0);
      await expectNoHorizontalOverflow(page);
    });
  }
});
