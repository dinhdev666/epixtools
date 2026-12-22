import { downloadBlob } from '@/lib/download';
import { alignmentPatternOrigins, isInAlignmentBody } from './patterns';
import { QrRenderError, createQrScene, getLogoMetrics, renderQrSvgFromScene } from './render';
import type { QrRenderOptions, QrScene } from './render';

export const QR_PNG_FILENAME = 'epixtools-qr-code.png';
export const QR_SVG_FILENAME = 'epixtools-qr-code.svg';

function traceRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  ctx.beginPath();
  if (r === 0) {
    ctx.rect(x, y, width, height);
    return;
  }
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function loadLogoImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new QrRenderError('generation', 'Could not decode the logo image.'));
    image.src = dataUrl;
  });
}

function isInsideFinder(row: number, col: number, moduleCount: number): boolean {
  const last = moduleCount - 7;
  const origins: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0, last],
    [last, 0],
  ];
  return origins.some(
    ([r, c]) => row >= r && row < r + 7 && col >= c && col < c + 7,
  );
}

function isInsideCutout(scene: QrScene, row: number, col: number): boolean {
  const { cutout } = scene;
  if (!cutout) return false;
  return (
    row >= cutout.startRow &&
    row < cutout.startRow + cutout.size &&
    col >= cutout.startCol &&
    col < cutout.startCol + cutout.size
  );
}

/** Draw a scene at export resolution for crisp, origin-clean PNG downloads. */
export function drawQrScene(
  scene: QrScene,
  ctx: CanvasRenderingContext2D,
  logo: HTMLImageElement | null,
): void {
  const { moduleCount, totalModules, quietZone, foreground, background, shape, exportSize } =
    scene;
  const unit = exportSize / totalModules;
  const origin = quietZone * unit;

  ctx.save();
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, exportSize, exportSize);
  ctx.fillStyle = foreground;
  const alignments = alignmentPatternOrigins(scene.version, moduleCount);

  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (scene.matrix[row * moduleCount + col] !== 1) continue;
      if (isInsideFinder(row, col, moduleCount) || isInsideCutout(scene, row, col)) continue;
      if (shape === 'dots' && isInAlignmentBody(row, col, alignments)) continue;
      const x = origin + col * unit;
      const y = origin + row * unit;
      if (shape === 'dots') {
        ctx.beginPath();
        ctx.arc(x + unit / 2, y + unit / 2, unit * 0.45, 0, Math.PI * 2);
        ctx.fill();
      } else if (shape === 'rounded') {
        traceRoundedRect(ctx, x, y, unit, unit, unit * 0.28);
        ctx.fill();
      } else {
        const left = Math.round(x);
        const top = Math.round(y);
        ctx.fillRect(
          left,
          top,
          Math.round(x + unit) - left,
          Math.round(y + unit) - top,
        );
      }
    }
  }

  const last = moduleCount - 7;
  const eyes: ReadonlyArray<readonly [number, number]> = [
    [0, 0],
    [0, last],
    [last, 0],
  ];
  for (const [row, col] of eyes) {
    const x = origin + col * unit;
    const y = origin + row * unit;
    // Keep rounded-square eyes for dots as well: they survive optical scans far better than rings.
    const radii =
      shape === 'square'
        ? { outer: 0.25, inner: 0.18, center: 0.12 }
        : { outer: 1.9, inner: 1.15, center: 0.8 };
    ctx.fillStyle = foreground;
    traceRoundedRect(ctx, x, y, 7 * unit, 7 * unit, radii.outer * unit);
    ctx.fill();
    ctx.fillStyle = background;
    traceRoundedRect(ctx, x + unit, y + unit, 5 * unit, 5 * unit, radii.inner * unit);
    ctx.fill();
    ctx.fillStyle = foreground;
    traceRoundedRect(ctx, x + 2 * unit, y + 2 * unit, 3 * unit, 3 * unit, radii.center * unit);
    ctx.fill();
  }

  if (shape === 'dots') {
    for (const alignment of alignments) {
      const x = origin + (alignment.col - 2) * unit;
      const y = origin + (alignment.row - 2) * unit;
      ctx.fillStyle = foreground;
      traceRoundedRect(ctx, x, y, 5 * unit, 5 * unit, 1.4 * unit);
      ctx.fill();
      ctx.fillStyle = background;
      traceRoundedRect(ctx, x + unit, y + unit, 3 * unit, 3 * unit, 0.9 * unit);
      ctx.fill();
      ctx.fillStyle = foreground;
      traceRoundedRect(ctx, x + 2 * unit, y + 2 * unit, unit, unit, 0.3 * unit);
      ctx.fill();
    }
  }

  const metrics = getLogoMetrics(scene);
  if (metrics && logo) {
    const { plate, image } = metrics;
    ctx.fillStyle = background;
    traceRoundedRect(
      ctx,
      origin + plate.x * unit,
      origin + plate.y * unit,
      plate.size * unit,
      plate.size * unit,
      plate.radius * unit,
    );
    ctx.fill();
    ctx.strokeStyle = foreground;
    ctx.globalAlpha = 0.14;
    ctx.lineWidth = 0.12 * unit;
    ctx.stroke();
    ctx.globalAlpha = 1;

    const boxX = origin + image.x * unit;
    const boxY = origin + image.y * unit;
    const boxSize = image.size * unit;
    const naturalWidth = logo.naturalWidth || logo.width || 1;
    const naturalHeight = logo.naturalHeight || logo.height || 1;
    const scale = Math.min(boxSize / naturalWidth, boxSize / naturalHeight);
    const drawWidth = naturalWidth * scale;
    const drawHeight = naturalHeight * scale;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      logo,
      boxX + (boxSize - drawWidth) / 2,
      boxY + (boxSize - drawHeight) / 2,
      drawWidth,
      drawHeight,
    );
  }
  ctx.restore();
}

function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    try {
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new QrRenderError('generation', 'PNG encoding returned no data.'));
      }, 'image/png');
    } catch (error) {
      reject(
        error instanceof QrRenderError
          ? error
          : new QrRenderError('generation', 'PNG encoding failed.'),
      );
    }
  });
}

export async function renderQrPngBlob(options: QrRenderOptions): Promise<Blob> {
  const scene = createQrScene(options);
  const logo = scene.hasLogo && scene.logoDataUrl ? await loadLogoImage(scene.logoDataUrl) : null;
  const canvas = document.createElement('canvas');
  canvas.width = scene.exportSize;
  canvas.height = scene.exportSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new QrRenderError('generation', 'Canvas 2D is not available.');
  drawQrScene(scene, ctx, logo);
  return canvasToPngBlob(canvas);
}

export async function downloadQrPng(options: QrRenderOptions): Promise<void> {
  const blob = await renderQrPngBlob(options);
  downloadBlob(blob, QR_PNG_FILENAME);
}

export function downloadQrSvg(options: QrRenderOptions): void {
  const scene = createQrScene(options);
  const svg = renderQrSvgFromScene(scene);
  const blob = new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], {
    type: 'image/svg+xml;charset=utf-8',
  });
  downloadBlob(blob, QR_SVG_FILENAME);
}
