import { downloadBlob } from '@/lib/download';
import { BarcodeError, barRuns, createBarcodeScene, renderBarcodeSvg } from './barcode';
import type { BarcodeOptions, BarcodeScene } from './barcode';

export const BARCODE_PNG_FILENAME = 'epixtools-barcode.png';
export const BARCODE_SVG_FILENAME = 'epixtools-barcode.svg';
export const BARCODE_FONT = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob && blob.type === 'image/png') resolve(blob);
        else reject(new BarcodeError('size', 'PNG encoding returned no data.'));
      }, 'image/png');
    } catch {
      reject(new BarcodeError('size', 'PNG encoding failed.'));
    }
  });
}

/** Draw the same scene geometry used by the SVG renderer at export resolution. */
export function drawBarcodeScene(scene: BarcodeScene, ctx: CanvasRenderingContext2D): void {
  const {
    bits,
    quietZone,
    scale,
    barHeight,
    paddingY,
    foreground,
    background,
    showText,
    fontSize,
    textGap,
    humanText,
    widthPx,
    heightPx,
  } = scene;

  ctx.save();
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, widthPx, heightPx);
  ctx.fillStyle = foreground;
  for (const run of barRuns(bits)) {
    ctx.fillRect((quietZone + run.start) * scale, paddingY, run.length * scale, barHeight);
  }
  if (showText) {
    ctx.font = `600 ${fontSize}px ${BARCODE_FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(humanText, widthPx / 2, paddingY + barHeight + textGap + fontSize * 0.8);
  }
  ctx.restore();
}

export async function renderBarcodePngBlob(options: BarcodeOptions): Promise<Blob> {
  const scene = createBarcodeScene(options);
  const canvas = document.createElement('canvas');
  canvas.width = scene.widthPx;
  canvas.height = scene.heightPx;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new BarcodeError('size', 'Canvas 2D is not available.');
  drawBarcodeScene(scene, ctx);
  return canvasToPngBlob(canvas);
}

export async function downloadBarcodePng(options: BarcodeOptions): Promise<void> {
  const blob = await renderBarcodePngBlob(options);
  downloadBlob(blob, BARCODE_PNG_FILENAME);
}

export function downloadBarcodeSvg(options: BarcodeOptions): void {
  const svg = renderBarcodeSvg(options);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], {
    type: 'image/svg+xml;charset=utf-8',
  });
  downloadBlob(blob, BARCODE_SVG_FILENAME);
}
