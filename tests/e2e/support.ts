import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect } from '@playwright/test';
import type { Download, Locator, Page } from '@playwright/test';
import jsQR from 'jsqr';
import { PNG } from 'pngjs';

export const FIXTURES = path.resolve(process.cwd(), 'tests/fixtures');

export function fixture(name: string): string {
  return path.join(FIXTURES, name);
}

export interface SavedDownload {
  filename: string;
  bytes: Buffer;
}

export async function clickAndDownload(
  page: Page,
  action: () => Promise<void>,
): Promise<SavedDownload> {
  const [download] = await Promise.all([page.waitForEvent('download'), action()]);
  return readDownload(download);
}

export async function readDownload(download: Download): Promise<SavedDownload> {
  const filename = download.suggestedFilename();
  const failure = await download.failure();
  if (failure) throw new Error(`Download ${filename} failed: ${failure}`);
  const filePath = await download.path();
  if (!filePath) throw new Error(`Download ${filename} has no local path`);
  return { filename, bytes: await readFile(filePath) };
}

export function decodeQrFromPng(bytes: Buffer): string | null {
  const png = PNG.sync.read(bytes);
  const pixels = Uint8ClampedArray.from(png.data);
  return jsQR(pixels, png.width, png.height)?.data ?? null;
}

export interface ImageSample {
  width: number;
  height: number;
  alpha: number;
  pixel: [number, number, number, number];
}

/** Decode downloaded bytes in the browser and sample the top-left pixel. */
export async function inspectImage(
  page: Page,
  bytes: Buffer,
  mimeType: string,
): Promise<ImageSample> {
  return page.evaluate(
    async ({ dataUrl }) => {
      const response = await fetch(dataUrl);
      const bitmap = await createImageBitmap(await response.blob());
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) throw new Error('Canvas 2D unavailable');
      context.drawImage(bitmap, 0, 0);
      const data = context.getImageData(0, 0, 1, 1).data;
      const pixel: [number, number, number, number] = [data[0]!, data[1]!, data[2]!, data[3]!];
      const result = { width: bitmap.width, height: bitmap.height, alpha: data[3]!, pixel };
      bitmap.close();
      return result;
    },
    { dataUrl: `data:${mimeType};base64,${bytes.toString('base64')}` },
  );
}

export async function expectNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(
    Math.max(metrics.document, metrics.body),
    `horizontal overflow at ${metrics.viewport}px: ${JSON.stringify(metrics)}`,
  ).toBeLessThanOrEqual(metrics.viewport + 1);
}

/** Wait until a server-rendered React island has attached handlers to a control. */
export async function waitForIslandHydration(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((target) => {
    const element = document.querySelector(target);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__react'));
  }, selector);
}

/** Set a controlled input through React's native value tracker. */
export async function setNativeInputValue(
  locator: Locator,
  value: string | number,
): Promise<void> {
  await locator.evaluate((element, next) => {
    const input = element as HTMLInputElement;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    setter?.call(input, String(next));
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
}

export interface LayoutOffender {
  tag: string;
  className: string;
  id: string;
  text: string;
  left: number;
  right: number;
}

/**
 * Find visible text, controls, and images that extend outside the viewport without a clipping ancestor.
 * This catches content that `overflow-x: clip` on body would otherwise hide silently.
 */
export async function findLayoutOffenders(page: Page): Promise<LayoutOffender[]> {
  return page.evaluate(() => {
    const viewport = window.innerWidth;
    const interactive = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'IMG']);
    const offenders: LayoutOffender[] = [];
    for (const element of document.querySelectorAll('body *')) {
      if (element.classList.contains('ambient') || element.classList.contains('skip-link')) continue;
      const style = getComputedStyle(element);
      if (style.display === 'none' || style.visibility === 'hidden' || Number(style.opacity) === 0) {
        continue;
      }
      const hasText = Array.from(element.childNodes).some(
        (node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim().length > 0,
      );
      if (!hasText && !interactive.has(element.tagName)) continue;
      if (element.closest('.sr-only') || element.closest('[aria-hidden="true"]')) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      if (rect.right <= viewport + 1 && rect.left >= -1) continue;
      let clippedByAncestor = false;
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
        const overflow = getComputedStyle(parent).overflowX;
        if (overflow === 'hidden' || overflow === 'clip' || overflow === 'auto' || overflow === 'scroll') {
          clippedByAncestor = true;
          break;
        }
      }
      if (clippedByAncestor) continue;
      offenders.push({
        tag: element.tagName.toLowerCase(),
        className: typeof element.className === 'string' ? element.className : '',
        id: element.id,
        text: (element.textContent ?? '').trim().slice(0, 48),
        left: Math.round(rect.left),
        right: Math.round(rect.right),
      });
    }
    return offenders;
  });
}

export async function expectLayoutFits(page: Page): Promise<void> {
  await expectNoHorizontalOverflow(page);
  const offenders = await findLayoutOffenders(page);
  expect(offenders, `clipped or off-screen content at ${await page.evaluate(() => innerWidth)}px`).toEqual([]);
}
