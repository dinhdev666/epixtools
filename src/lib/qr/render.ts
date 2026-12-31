import QRCode from 'qrcode';
import {
  QR_DEFAULT_PALETTE,
  QR_STRONG_CONTRAST,
  contrastRatio,
  normalizeHexColor,
} from './colors';
import { alignmentPatternOrigins, isInAlignmentBody } from './patterns';

export type QrErrorCorrectionLevel = 'L' | 'M' | 'Q' | 'H';
export type QrShape = 'square' | 'rounded' | 'dots';
export type QrErrorCode = 'empty' | 'too-long' | 'invalid' | 'generation';

export class QrRenderError extends Error {
  readonly code: QrErrorCode;

  constructor(code: QrErrorCode, message: string) {
    super(message);
    this.name = 'QrRenderError';
    this.code = code;
  }
}

export interface QrRenderOptions {
  content: string;
  foreground?: string;
  background?: string;
  shape?: QrShape;
  errorCorrectionLevel?: QrErrorCorrectionLevel;
  quietZone?: number;
  exportSize?: number;
  logoDataUrl?: string | null;
  label?: string;
}

export interface QrCutout {
  startRow: number;
  startCol: number;
  size: number;
}

export interface QrScene {
  matrix: Uint8Array;
  moduleCount: number;
  totalModules: number;
  version: number;
  errorCorrectionLevel: QrErrorCorrectionLevel;
  foreground: string;
  background: string;
  shape: QrShape;
  quietZone: number;
  exportSize: number;
  contrastRatio: number;
  strongContrast: boolean;
  hasLogo: boolean;
  logoDataUrl: string | null;
  cutout: QrCutout | null;
  label: string;
}

export interface QrRenderResult extends Omit<QrScene, 'logoDataUrl' | 'cutout' | 'label'> {
  svg: string;
}

const ERROR_LEVELS: readonly QrErrorCorrectionLevel[] = ['L', 'M', 'Q', 'H'];
const SHAPES: readonly QrShape[] = ['square', 'rounded', 'dots'];
const LOGO_DATA_URL = /^data:image\/(?:png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export function isValidLogoDataUrl(value: string): boolean {
  if (typeof value !== 'string' || !LOGO_DATA_URL.test(value)) return false;
  const payload = value.slice(value.indexOf(',') + 1);
  if (payload.length % 4 !== 0) return false;
  const padding = payload.endsWith('==') ? 2 : payload.endsWith('=') ? 1 : 0;
  return (payload.length / 4) * 3 - padding <= MAX_LOGO_BYTES;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function num(value: number): string {
  return Number(value.toFixed(3)).toString();
}

function invalid(message: string): never {
  throw new QrRenderError('invalid', message);
}

/**
 * Validate inputs, build the real QR matrix, and resolve styling choices.
 * Shared by the SVG renderer and the PNG exporter so both always match.
 */
export function createQrScene(options: QrRenderOptions): QrScene {
  if (typeof options.content !== 'string' || options.content.trim().length === 0) {
    throw new QrRenderError('empty', 'QR content is empty.');
  }

  const foreground = normalizeHexColor(options.foreground ?? QR_DEFAULT_PALETTE.foreground);
  const background = normalizeHexColor(options.background ?? QR_DEFAULT_PALETTE.background);
  if (!foreground || !background) invalid('QR colors must be valid hex values.');

  const shape = options.shape ?? 'rounded';
  if (!SHAPES.includes(shape)) invalid('Unsupported QR module shape.');

  const requestedLevel = options.errorCorrectionLevel ?? 'M';
  if (!ERROR_LEVELS.includes(requestedLevel)) invalid('Unsupported error correction level.');

  const logoDataUrl = options.logoDataUrl || null;
  if (logoDataUrl && !isValidLogoDataUrl(logoDataUrl)) {
    invalid('Logo must be a PNG, JPEG, or WebP data URL up to 2 MB.');
  }
  const hasLogo = logoDataUrl !== null;
  // A center logo covers modules, so always give scanners the maximum recovery budget.
  const errorCorrectionLevel: QrErrorCorrectionLevel = hasLogo ? 'H' : requestedLevel;

  const quietZone = options.quietZone ?? 4;
  if (!Number.isInteger(quietZone) || quietZone < 0 || quietZone > 16) {
    invalid('Quiet zone must be an integer between 0 and 16.');
  }

  const exportSize = options.exportSize ?? 1024;
  if (!Number.isInteger(exportSize) || exportSize < 64 || exportSize > 8192) {
    invalid('Export size must be an integer between 64 and 8192 pixels.');
  }

  const label = options.label ?? 'QR code';

  let qr: QRCode.QRCode;
  try {
    qr = QRCode.create(options.content, { errorCorrectionLevel });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/too big|overflow|too long|amount of data/i.test(message)) {
      throw new QrRenderError('too-long', message);
    }
    throw new QrRenderError('generation', message);
  }

  const moduleCount = qr.modules.size;
  if (moduleCount < 21 || moduleCount % 4 !== 1) {
    throw new QrRenderError('generation', 'Unexpected QR matrix size.');
  }
  const matrix = Uint8Array.from(qr.modules.data, (value) => (value ? 1 : 0));
  const totalModules = moduleCount + quietZone * 2;

  let cutout: QrCutout | null = null;
  if (hasLogo) {
    const size = Math.max(5, Math.round(moduleCount * 0.22));
    const start = Math.floor((moduleCount - size) / 2);
    cutout = { startRow: start, startCol: start, size };
  }

  const ratio = contrastRatio(foreground, background);

  return {
    matrix,
    moduleCount,
    totalModules,
    version: qr.version,
    errorCorrectionLevel,
    foreground,
    background,
    shape,
    quietZone,
    exportSize,
    contrastRatio: ratio,
    strongContrast: ratio >= QR_STRONG_CONTRAST,
    hasLogo,
    logoDataUrl,
    cutout,
    label,
  };
}

function finderOrigins(moduleCount: number): ReadonlyArray<readonly [number, number]> {
  return [
    [0, 0],
    [0, moduleCount - 7],
    [moduleCount - 7, 0],
  ];
}

function inFinder(row: number, col: number, moduleCount: number): boolean {
  return finderOrigins(moduleCount).some(
    ([originRow, originCol]) =>
      row >= originRow && row < originRow + 7 && col >= originCol && col < originCol + 7,
  );
}

function inCutout(row: number, col: number, cutout: QrCutout | null): boolean {
  if (!cutout) return false;
  return (
    row >= cutout.startRow &&
    row < cutout.startRow + cutout.size &&
    col >= cutout.startCol &&
    col < cutout.startCol + cutout.size
  );
}

/**
 * Dots keep the alignment pattern as a solid concentric rounded-square target.
 * Scanners use it to correct perspective; isolated dots there defeat that check.
 */
function renderAlignmentPattern(x: number, y: number, background: string): string {
  return (
    `<rect x="${num(x)}" y="${num(y)}" width="5" height="5" rx="1.4"/>` +
    `<rect x="${num(x + 1)}" y="${num(y + 1)}" width="3" height="3" rx="0.9" fill="${background}"/>` +
    `<rect x="${num(x + 2)}" y="${num(y + 2)}" width="1" height="1" rx="0.3"/>`
  );
}

/** Returns all four cutout dimensions so SVG and Canvas agree on logo placement. */
export function getLogoMetrics(scene: QrScene): {
  plate: { x: number; y: number; size: number; radius: number };
  image: { x: number; y: number; size: number };
} | null {
  if (!scene.cutout) return null;
  const { startRow, startCol, size } = scene.cutout;
  const startX = scene.quietZone + startCol;
  const startY = scene.quietZone + startRow;
  return {
    plate: {
      x: startX + 0.35,
      y: startY + 0.35,
      size: size - 0.7,
      radius: Math.min(1.6, (size - 0.7) * 0.27),
    },
    image: {
      x: startX + 1,
      y: startY + 1,
      size: size - 2,
    },
  };
}

function renderFinder(
  shape: QrShape,
  x: number,
  y: number,
  background: string,
): string {
  // Finder patterns stay solid, rounded-square eyes in every shape, including dots.
  // Circular eyes make the 1:1:3:1:1 finder signature harder for scanners to detect.
  const radii =
    shape === 'square'
      ? { outer: 0.25, inner: 0.18, center: 0.12 }
      : { outer: 1.9, inner: 1.15, center: 0.8 };
  return (
    `<rect x="${num(x)}" y="${num(y)}" width="7" height="7" rx="${radii.outer}"/>` +
    `<rect x="${num(x + 1)}" y="${num(y + 1)}" width="5" height="5" rx="${radii.inner}" fill="${background}"/>` +
    `<rect x="${num(x + 2)}" y="${num(y + 2)}" width="3" height="3" rx="${radii.center}"/>`
  );
}

export function renderQrSvgFromScene(scene: QrScene): string {
  const {
    matrix,
    moduleCount,
    totalModules,
    quietZone,
    foreground,
    background,
    shape,
    exportSize,
    label,
    hasLogo,
    logoDataUrl,
  } = scene;

  const parts: string[] = [];
  const alignments = alignmentPatternOrigins(scene.version, moduleCount);
  for (let row = 0; row < moduleCount; row += 1) {
    for (let col = 0; col < moduleCount; col += 1) {
      if (matrix[row * moduleCount + col] !== 1) continue;
      if (inFinder(row, col, moduleCount) || inCutout(row, col, scene.cutout)) continue;
      if (shape === 'dots' && isInAlignmentBody(row, col, alignments)) continue;

      const x = quietZone + col;
      const y = quietZone + row;
      if (shape === 'dots') {
        parts.push(`<circle cx="${num(x + 0.5)}" cy="${num(y + 0.5)}" r="0.45"/>`);
      } else if (shape === 'rounded') {
        parts.push(`<rect x="${x}" y="${y}" width="1" height="1" rx="0.28"/>`);
      } else {
        parts.push(`<rect x="${x}" y="${y}" width="1" height="1"/>`);
      }
    }
  }
  for (const [originRow, originCol] of finderOrigins(moduleCount)) {
    parts.push(
      renderFinder(shape, quietZone + originCol, quietZone + originRow, background),
    );
  }
  if (shape === 'dots') {
    for (const origin of alignments) {
      parts.push(
        renderAlignmentPattern(quietZone + origin.col - 2, quietZone + origin.row - 2, background),
      );
    }
  }

  let logoMarkup = '';
  const metrics = getLogoMetrics(scene);
  if (hasLogo && logoDataUrl && metrics) {
    const { plate, image } = metrics;
    logoMarkup =
      `<rect x="${num(plate.x)}" y="${num(plate.y)}" width="${num(plate.size)}" height="${num(plate.size)}" rx="${num(plate.radius)}" fill="${background}" stroke="${foreground}" stroke-opacity="0.14" stroke-width="0.12"/>` +
      `<image href="${escapeXml(logoDataUrl)}" x="${num(image.x)}" y="${num(image.y)}" width="${num(image.size)}" height="${num(image.size)}" preserveAspectRatio="xMidYMid meet"/>`;
  }

  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${exportSize}" height="${exportSize}" viewBox="0 0 ${totalModules} ${totalModules}" role="img" aria-label="${escapeXml(label)}">` +
    `<rect width="${totalModules}" height="${totalModules}" fill="${background}"/>` +
    `<g fill="${foreground}">${parts.join('')}</g>` +
    logoMarkup +
    `</svg>`
  );
}

export function renderQrSvg(options: QrRenderOptions): QrRenderResult {
  const scene = createQrScene(options);
  const svg = renderQrSvgFromScene(scene);
  return {
    svg,
    matrix: scene.matrix,
    moduleCount: scene.moduleCount,
    totalModules: scene.totalModules,
    version: scene.version,
    errorCorrectionLevel: scene.errorCorrectionLevel,
    foreground: scene.foreground,
    background: scene.background,
    shape: scene.shape,
    quietZone: scene.quietZone,
    exportSize: scene.exportSize,
    contrastRatio: scene.contrastRatio,
    strongContrast: scene.strongContrast,
    hasLogo: scene.hasLogo,
  };
}
