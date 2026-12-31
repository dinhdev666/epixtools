import { parseHex, rgbToHex } from '@/lib/color/color';
import { detectImageFormat } from '@/lib/image/format';
import {
  ImageError,
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  extensionForImageFormat,
  safeFileStem,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage, ImageFormat } from '@/lib/image/io';

export type WatermarkPosition =
  | 'top-left'
  | 'top-center'
  | 'top-right'
  | 'middle-left'
  | 'center'
  | 'middle-right'
  | 'bottom-left'
  | 'bottom-center'
  | 'bottom-right';

export const WATERMARK_POSITIONS: readonly WatermarkPosition[] = [
  'top-left',
  'top-center',
  'top-right',
  'middle-left',
  'center',
  'middle-right',
  'bottom-left',
  'bottom-center',
  'bottom-right',
];

export const WATERMARK_TEXT_MAX_LENGTH = 200;
export const WATERMARK_FONT_MIN = 1;
export const WATERMARK_FONT_MAX = 30;
export const WATERMARK_FONT_DEFAULT = 8;
export const WATERMARK_OPACITY_DEFAULT = 70;
export const WATERMARK_LOGO_SCALE_MIN = 5;
export const WATERMARK_LOGO_SCALE_MAX = 60;
export const WATERMARK_LOGO_SCALE_DEFAULT = 18;
export const WATERMARK_LOGO_OPACITY_DEFAULT = 90;
export const WATERMARK_MARGIN_PERCENT = 4;
export const WATERMARK_GAP_PERCENT = 2;
export const WATERMARK_QUALITY_MIN = 40;
export const WATERMARK_QUALITY_MAX = 100;
export const WATERMARK_QUALITY_DEFAULT = 90;

export const WATERMARK_DEFAULT_COLOR = '#FFFFFF';
export const WATERMARK_DEFAULT_POSITION: WatermarkPosition = 'bottom-right';

export type WatermarkErrorCode =
  | 'type'
  | 'size'
  | 'text'
  | 'color'
  | 'empty'
  | 'logoType'
  | 'logoSize'
  | 'logoDecode'
  | 'decode'
  | 'encode'
  | 'format'
  | 'read';

export class WatermarkError extends Error {
  readonly code: WatermarkErrorCode;

  constructor(code: WatermarkErrorCode, message?: string) {
    super(message ?? `Watermark failed: ${code}`);
    this.name = 'WatermarkError';
    this.code = code;
  }
}

export interface WatermarkSettings {
  text: string;
  color: string;
  /** Text opacity, 0-100. */
  opacity: number;
  /** Font size as a percentage of the shorter image side. */
  fontSize: number;
  position: WatermarkPosition;
  /** Logo width as a percentage of the image width. */
  logoScale: number;
  /** Logo opacity, 0-100. */
  logoOpacity: number;
}

export const WATERMARK_DEFAULT_SETTINGS: WatermarkSettings = {
  text: '',
  color: WATERMARK_DEFAULT_COLOR,
  opacity: WATERMARK_OPACITY_DEFAULT,
  fontSize: WATERMARK_FONT_DEFAULT,
  position: WATERMARK_DEFAULT_POSITION,
  logoScale: WATERMARK_LOGO_SCALE_DEFAULT,
  logoOpacity: WATERMARK_LOGO_OPACITY_DEFAULT,
};

export interface WatermarkSize {
  width: number;
  height: number;
}

export interface WatermarkBox extends WatermarkSize {
  x: number;
  y: number;
}

export interface WatermarkLayoutInput {
  imageWidth: number;
  imageHeight: number;
  position: WatermarkPosition;
  /** Distance from the image edge in pixels. */
  margin: number;
  /** Vertical space between the logo and the text in pixels. */
  gap: number;
  text: WatermarkSize | null;
  logo: WatermarkSize | null;
}

export interface WatermarkLayout {
  text: WatermarkBox | null;
  logo: WatermarkBox | null;
}

export interface WatermarkOptions {
  settings: Partial<WatermarkSettings>;
  logo?: File | null;
  format: ImageFormat;
  quality?: number;
}

export interface WatermarkResult {
  blob: Blob;
  filename: string;
  format: ImageFormat;
  width: number;
  height: number;
  outputBytes: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

function clampPercent(value: unknown, fallback: number, min = 0, max = 100): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, Math.round(value)));
}

export function isWatermarkPosition(value: unknown): value is WatermarkPosition {
  return (WATERMARK_POSITIONS as readonly unknown[]).includes(value);
}

/** Normalize arbitrary settings into safe, rounded bounds. Invalid fields fall back to defaults. */
export function normalizeWatermarkSettings(
  input?: Partial<WatermarkSettings> | null,
): WatermarkSettings {
  const source = input ?? {};
  const text =
    typeof source.text === 'string'
      ? source.text.trim().slice(0, WATERMARK_TEXT_MAX_LENGTH + 1)
      : '';
  const parsedColor = typeof source.color === 'string' ? parseHex(source.color) : null;
  return {
    text,
    color: parsedColor ? rgbToHex(parsedColor) : WATERMARK_DEFAULT_COLOR,
    opacity: clampPercent(source.opacity, WATERMARK_OPACITY_DEFAULT),
    fontSize: clampPercent(
      source.fontSize,
      WATERMARK_FONT_DEFAULT,
      WATERMARK_FONT_MIN,
      WATERMARK_FONT_MAX,
    ),
    position: isWatermarkPosition(source.position) ? source.position : WATERMARK_DEFAULT_POSITION,
    logoScale: clampPercent(
      source.logoScale,
      WATERMARK_LOGO_SCALE_DEFAULT,
      WATERMARK_LOGO_SCALE_MIN,
      WATERMARK_LOGO_SCALE_MAX,
    ),
    logoOpacity: clampPercent(source.logoOpacity, WATERMARK_LOGO_OPACITY_DEFAULT),
  };
}

/** Validate text/color presence before rendering; returns null when usable. */
export function validateWatermarkSettings(
  settings: WatermarkSettings,
  hasLogo: boolean,
): WatermarkErrorCode | null {
  if (settings.text.length > WATERMARK_TEXT_MAX_LENGTH) return 'text';
  if (!settings.text && !hasLogo) return 'empty';
  if (!parseHex(settings.color)) return 'color';
  return null;
}

export function assertWatermarkSettings(settings: WatermarkSettings, hasLogo: boolean): void {
  const problem = validateWatermarkSettings(settings, hasLogo);
  if (problem) throw new WatermarkError(problem);
}

export function clampWatermarkQuality(value?: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return WATERMARK_QUALITY_DEFAULT;
  return clampPercent(value, WATERMARK_QUALITY_DEFAULT, WATERMARK_QUALITY_MIN, WATERMARK_QUALITY_MAX);
}

/** Font pixel size for a percentage of the shorter image side. */
export function fontSizePixels(imageWidth: number, imageHeight: number, fontSize: number): number {
  const width = Math.max(1, Math.round(finiteOr(imageWidth, 1)));
  const height = Math.max(1, Math.round(finiteOr(imageHeight, 1)));
  const percent = clampPercent(fontSize, WATERMARK_FONT_DEFAULT, WATERMARK_FONT_MIN, WATERMARK_FONT_MAX);
  return Math.max(1, Math.round((Math.min(width, height) * percent) / 100));
}

export function watermarkFontCss(pixelSize: number): string {
  const size = Math.max(1, Math.round(finiteOr(pixelSize, 16)));
  return `600 ${size}px "Inter Variable", "Noto Sans", system-ui, -apple-system, "Segoe UI", sans-serif`;
}

/** Scale a logo proportionally to a percentage of the image width, capped to the image bounds. */
export function logoDisplaySize(
  imageWidth: number,
  imageHeight: number,
  logoWidth: number,
  logoHeight: number,
  logoScale: number,
): WatermarkSize {
  const width = Math.max(1, Math.round(finiteOr(imageWidth, 1)));
  const height = Math.max(1, Math.round(finiteOr(imageHeight, 1)));
  const sourceWidth = Math.max(1, finiteOr(logoWidth, 1));
  const sourceHeight = Math.max(1, finiteOr(logoHeight, 1));
  const percent = clampPercent(
    logoScale,
    WATERMARK_LOGO_SCALE_DEFAULT,
    WATERMARK_LOGO_SCALE_MIN,
    WATERMARK_LOGO_SCALE_MAX,
  );
  let targetWidth = Math.min(width, Math.max(1, Math.round((width * percent) / 100)));
  let targetHeight = Math.max(1, Math.round((targetWidth * sourceHeight) / sourceWidth));
  if (targetHeight > height) {
    targetHeight = height;
    targetWidth = Math.min(width, Math.max(1, Math.round((targetHeight * sourceWidth) / sourceHeight)));
  }
  return { width: targetWidth, height: targetHeight };
}

/**
 * Anchor the optional logo + text group in one of nine positions.
 * Logo sits above text; every box is kept inside the image bounds.
 */
export function layoutWatermark(input: WatermarkLayoutInput): WatermarkLayout {
  const width = Math.max(1, Math.round(finiteOr(input.imageWidth, 1)));
  const height = Math.max(1, Math.round(finiteOr(input.imageHeight, 1)));
  const margin = Math.max(0, Math.round(finiteOr(input.margin, 0)));
  const position = isWatermarkPosition(input.position) ? input.position : WATERMARK_DEFAULT_POSITION;
  const toSize = (size: WatermarkSize | null): WatermarkSize | null =>
    size
      ? {
          width: Math.max(1, Math.round(finiteOr(size.width, 1))),
          height: Math.max(1, Math.round(finiteOr(size.height, 1))),
        }
      : null;
  const text = toSize(input.text);
  const logo = toSize(input.logo);
  const gap = text && logo ? Math.max(0, Math.round(finiteOr(input.gap, 0))) : 0;
  const groupWidth = Math.max(text?.width ?? 0, logo?.width ?? 0);
  const groupHeight = (logo?.height ?? 0) + gap + (text?.height ?? 0);
  const vertical = position.startsWith('top')
    ? 'start'
    : position.startsWith('bottom')
      ? 'end'
      : 'center';
  const horizontal = position.endsWith('left')
    ? 'start'
    : position.endsWith('right')
      ? 'end'
      : 'center';
  const groupX =
    horizontal === 'start'
      ? margin
      : horizontal === 'end'
        ? width - margin - groupWidth
        : (width - groupWidth) / 2;
  const groupY =
    vertical === 'start'
      ? margin
      : vertical === 'end'
        ? height - margin - groupHeight
        : (height - groupHeight) / 2;
  const place = (size: WatermarkSize, offsetY: number): WatermarkBox => {
    const rawX = Math.round(groupX + (groupWidth - size.width) / 2);
    const rawY = Math.round(groupY + offsetY);
    return {
      x: Math.min(Math.max(0, width - size.width), Math.max(0, rawX)),
      y: Math.min(Math.max(0, height - size.height), Math.max(0, rawY)),
      width: size.width,
      height: size.height,
    };
  };
  let cursor = 0;
  const logoBox = logo ? place(logo, cursor) : null;
  if (logo) cursor += logo.height + gap;
  const textBox = text ? place(text, cursor) : null;
  return { text: textBox, logo: logoBox };
}

export function watermarkFilename(originalName: string, format: ImageFormat): string {
  return `${safeFileStem(originalName)}-watermark.${extensionForImageFormat(format)}`;
}

function mapImageError(error: unknown, fallback: 'decode' | 'encode'): WatermarkError {
  if (error instanceof WatermarkError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new WatermarkError('decode');
    if (error.code === 'format') return new WatermarkError('format');
    if (error.code === 'read') return new WatermarkError('read');
    return new WatermarkError('encode');
  }
  return new WatermarkError(fallback);
}

function checkRaster(file: File, kind: 'image' | 'logo'): void {
  const check = validateRasterFile(file);
  if (check === 'type' || !detectImageFormat(file)) {
    throw new WatermarkError(kind === 'logo' ? 'logoType' : 'type');
  }
  if (check === 'size') {
    throw new WatermarkError(kind === 'logo' ? 'logoSize' : 'size');
  }
}

/**
 * Draw text and an optional logo onto a local raster and encode a real PNG or JPEG Blob.
 */
export async function watermarkImageFile(
  file: File,
  options: WatermarkOptions,
): Promise<WatermarkResult> {
  checkRaster(file, 'image');
  const format = options.format;
  if (format !== 'png' && format !== 'jpeg') throw new WatermarkError('format');
  const settings = normalizeWatermarkSettings(options.settings);
  const hasLogo = Boolean(options.logo);
  assertWatermarkSettings(settings, hasLogo);
  if (options.logo) checkRaster(options.logo, 'logo');

  let decoded: DecodedImage | null = null;
  let logoDecoded: DecodedImage | null = null;
  try {
    try {
      decoded = await decodeImageFile(file);
    } catch (error) {
      throw mapImageError(error, 'decode');
    }
    if (options.logo) {
      try {
        logoDecoded = await decodeImageFile(options.logo);
      } catch {
        throw new WatermarkError('logoDecode');
      }
    }
    const width = decoded.width;
    const height = decoded.height;
    const canvas = drawRaster(decoded, { targetWidth: width, targetHeight: height, format });
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new WatermarkError('encode');

    const shortSide = Math.min(width, height);
    const marginPx = Math.round((shortSide * WATERMARK_MARGIN_PERCENT) / 100);
    const gapPx = Math.max(1, Math.round((shortSide * WATERMARK_GAP_PERCENT) / 100));

    let fontPx = 0;
    let textSize: WatermarkSize | null = null;
    if (settings.text) {
      fontPx = fontSizePixels(width, height, settings.fontSize);
      ctx.font = watermarkFontCss(fontPx);
      ctx.textBaseline = 'top';
      let textWidth = ctx.measureText(settings.text).width;
      const maxTextWidth = Math.max(1, width - marginPx * 2);
      if (textWidth > maxTextWidth) {
        fontPx = Math.max(1, Math.floor(fontPx * (maxTextWidth / textWidth)));
        ctx.font = watermarkFontCss(fontPx);
        textWidth = ctx.measureText(settings.text).width;
      }
      textSize = {
        width: Math.max(1, Math.ceil(textWidth)),
        height: Math.max(1, Math.ceil(fontPx * 1.25)),
      };
    }

    const logoSize = logoDecoded
      ? logoDisplaySize(width, height, logoDecoded.width, logoDecoded.height, settings.logoScale)
      : null;

    const layout = layoutWatermark({
      imageWidth: width,
      imageHeight: height,
      position: settings.position,
      margin: marginPx,
      gap: gapPx,
      text: textSize,
      logo: logoSize,
    });

    if (logoDecoded && layout.logo) {
      ctx.save();
      ctx.globalAlpha = settings.logoOpacity / 100;
      ctx.drawImage(
        logoDecoded.source,
        layout.logo.x,
        layout.logo.y,
        layout.logo.width,
        layout.logo.height,
      );
      ctx.restore();
    }

    if (settings.text && layout.text) {
      ctx.save();
      ctx.globalAlpha = settings.opacity / 100;
      ctx.fillStyle = settings.color;
      ctx.font = watermarkFontCss(fontPx);
      ctx.textBaseline = 'top';
      ctx.fillText(settings.text, layout.text.x, layout.text.y);
      ctx.restore();
    }

    const blob = await encodeCanvasToBlob(canvas, format, clampWatermarkQuality(options.quality));
    if (blob.size === 0) throw new WatermarkError('empty');
    return {
      blob,
      filename: watermarkFilename(file.name, format),
      format,
      width,
      height,
      outputBytes: blob.size,
    };
  } catch (error) {
    throw mapImageError(error, 'encode');
  } finally {
    decoded?.release();
    logoDecoded?.release();
  }
}
