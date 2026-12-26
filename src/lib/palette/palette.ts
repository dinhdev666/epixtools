import { rgbToHex, rgbToHsl } from '@/lib/color/color';
import type { Hsl, Rgb } from '@/lib/color/color';
import { decodeImageFile, ImageError, validateRasterFile } from '@/lib/image/io';
import type { DecodedImage } from '@/lib/image/io';

export const MIN_PALETTE_COLORS = 2;
export const MAX_PALETTE_COLORS = 8;
export const DEFAULT_PALETTE_COLORS = 5;
export const PALETTE_MAX_SAMPLE_SIDE = 256;

const DEFAULT_MAX_SAMPLES = 20_000;

export type PaletteErrorCode =
  | 'empty'
  | 'invalid'
  | 'type'
  | 'size'
  | 'decode'
  | 'read'
  | 'encode';

export class PaletteError extends Error {
  readonly code: PaletteErrorCode;

  constructor(code: PaletteErrorCode, message?: string) {
    super(message ?? `Palette extraction failed: ${code}`);
    this.name = 'PaletteError';
    this.code = code;
  }
}

export interface RgbaImage {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface PaletteColor {
  hex: string;
  rgb: Rgb;
  hsl: Hsl;
  share: number;
}

export interface ExtractPaletteOptions {
  count?: number;
  maxSamples?: number;
}

export interface PaletteFileResult {
  colors: PaletteColor[];
  width: number;
  height: number;
}

type Channel = 'r' | 'g' | 'b';

interface ColorBox {
  pixels: Rgb[];
}

interface SplitCandidate {
  channel: Channel;
  range: number;
}

export function clampPaletteCount(value?: number): number {
  if (value === undefined || !Number.isFinite(value)) return DEFAULT_PALETTE_COLORS;
  return Math.min(MAX_PALETTE_COLORS, Math.max(MIN_PALETTE_COLORS, Math.round(value)));
}

function resolveExtractOptions(options?: ExtractPaletteOptions): {
  count: number;
  maxSamples: number;
} {
  if (options === undefined) {
    return { count: DEFAULT_PALETTE_COLORS, maxSamples: DEFAULT_MAX_SAMPLES };
  }
  const candidate: unknown = options;
  if (typeof candidate !== 'object' || candidate === null) throw new PaletteError('invalid');
  const {
    count = DEFAULT_PALETTE_COLORS,
    maxSamples = DEFAULT_MAX_SAMPLES,
  } = candidate as ExtractPaletteOptions;
  if (
    typeof count !== 'number' ||
    !Number.isInteger(count) ||
    count < MIN_PALETTE_COLORS ||
    count > MAX_PALETTE_COLORS
  ) {
    throw new PaletteError('invalid');
  }
  if (
    typeof maxSamples !== 'number' ||
    !Number.isInteger(maxSamples) ||
    maxSamples < 1
  ) {
    throw new PaletteError('invalid');
  }
  return { count, maxSamples };
}

function validateRgbaImage(image: RgbaImage): void {
  const candidate: unknown = image;
  if (typeof candidate !== 'object' || candidate === null) throw new PaletteError('invalid');
  const { width, height, data } = candidate as RgbaImage;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new PaletteError('invalid');
  }
  if (!(data instanceof Uint8ClampedArray)) throw new PaletteError('invalid');
  const required = width * height * 4;
  if (!Number.isSafeInteger(required) || data.length < required) {
    throw new PaletteError('invalid');
  }
}

function collectSamples(image: RgbaImage, maxSamples: number): Rgb[] {
  const { width, height, data } = image;
  const totalPixels = width * height;
  const step = Math.max(1, Math.ceil(totalPixels / maxSamples));
  const samples: Rgb[] = [];
  for (let index = 0; index < totalPixels; index += step) {
    const offset = index * 4;
    if (data[offset + 3]! >= 128) {
      samples.push({ r: data[offset]!, g: data[offset + 1]!, b: data[offset + 2]! });
    }
  }
  // A sparse opaque region can fall entirely between stride positions; scan for it.
  if (samples.length === 0) {
    for (let index = 0; index < totalPixels && samples.length < maxSamples; index += 1) {
      const offset = index * 4;
      if (data[offset + 3]! >= 128) {
        samples.push({ r: data[offset]!, g: data[offset + 1]!, b: data[offset + 2]! });
      }
    }
  }
  return samples;
}

function channelRange(pixels: readonly Rgb[], channel: Channel): number {
  let min = 255;
  let max = 0;
  for (const pixel of pixels) {
    const value = pixel[channel];
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return max - min;
}

/** Widest channel, with r winning ties over g and g over b. */
function widestChannel(pixels: readonly Rgb[]): SplitCandidate {
  let channel: Channel = 'r';
  let range = channelRange(pixels, 'r');
  for (const candidate of ['g', 'b'] as const) {
    const candidateRange = channelRange(pixels, candidate);
    if (candidateRange > range) {
      channel = candidate;
      range = candidateRange;
    }
  }
  return { channel, range };
}

function splitBox(box: ColorBox, channel: Channel): [ColorBox, ColorBox] {
  const sorted = [...box.pixels].sort(
    (a, b) =>
      a[channel] - b[channel] ||
      a.r - b.r ||
      a.g - b.g ||
      a.b - b.b,
  );
  const middle = Math.floor(sorted.length / 2);
  return [{ pixels: sorted.slice(0, middle) }, { pixels: sorted.slice(middle) }];
}

/**
 * Deterministic median-cut quantization over opaque sampled pixels. Boxes are
 * split along their widest channel at the median until `count` boxes exist or
 * no box has more than one distinct color. Colors are ordered by share.
 */
export function extractPalette(
  image: RgbaImage,
  options?: ExtractPaletteOptions,
): PaletteColor[] {
  validateRgbaImage(image);
  const { count, maxSamples } = resolveExtractOptions(options);
  const samples = collectSamples(image, maxSamples);
  if (samples.length === 0) throw new PaletteError('empty');

  const boxes: ColorBox[] = [{ pixels: samples }];
  while (boxes.length < count) {
    let bestIndex = -1;
    let bestRange = 0;
    let bestPopulation = 0;
    let bestChannel: Channel = 'r';
    for (let index = 0; index < boxes.length; index += 1) {
      const box = boxes[index]!;
      if (box.pixels.length < 2) continue;
      const { channel, range } = widestChannel(box.pixels);
      if (range === 0) continue;
      if (
        range > bestRange ||
        (range === bestRange && box.pixels.length > bestPopulation)
      ) {
        bestIndex = index;
        bestRange = range;
        bestPopulation = box.pixels.length;
        bestChannel = channel;
      }
    }
    if (bestIndex < 0) break;
    const [left, right] = splitBox(boxes[bestIndex]!, bestChannel);
    boxes.splice(bestIndex, 1, left, right);
  }

  const totalSamples = samples.length;
  const merged = new Map<string, { rgb: Rgb; population: number }>();
  for (const box of boxes) {
    let r = 0;
    let g = 0;
    let b = 0;
    for (const pixel of box.pixels) {
      r += pixel.r;
      g += pixel.g;
      b += pixel.b;
    }
    const population = box.pixels.length;
    const rgb: Rgb = {
      r: Math.round(r / population),
      g: Math.round(g / population),
      b: Math.round(b / population),
    };
    const hex = rgbToHex(rgb);
    const existing = merged.get(hex);
    if (existing) existing.population += population;
    else merged.set(hex, { rgb, population });
  }

  const colors: PaletteColor[] = [];
  for (const [hex, entry] of merged) {
    colors.push({
      hex,
      rgb: entry.rgb,
      hsl: rgbToHsl(entry.rgb),
      share: entry.population / totalSamples,
    });
  }
  colors.sort(
    (a, b) =>
      b.share - a.share ||
      (a.hex < b.hex ? -1 : a.hex > b.hex ? 1 : 0),
  );
  return colors;
}

function paletteSampleDimensions(
  width: number,
  height: number,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= PALETTE_MAX_SAMPLE_SIDE) return { width, height };
  const scale = PALETTE_MAX_SAMPLE_SIDE / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function mapPaletteError(error: unknown): PaletteError {
  if (error instanceof PaletteError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'read') return new PaletteError('read');
    if (error.code === 'encode') return new PaletteError('encode');
    return new PaletteError('decode');
  }
  if (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotReadableError'
  ) {
    return new PaletteError('read');
  }
  return new PaletteError('decode');
}

/**
 * Decode one local raster, downsample it to at most 256 pixels per side, read
 * the pixels back from a local canvas, and extract a deterministic palette.
 */
export async function extractPaletteFromFile(
  file: File,
  count?: number,
): Promise<PaletteFileResult> {
  const check = validateRasterFile(file);
  if (check === 'type') throw new PaletteError('type');
  if (check === 'size') throw new PaletteError('size');

  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    throw mapPaletteError(error);
  }

  try {
    const sample = paletteSampleDimensions(decoded.width, decoded.height);
    const canvas = document.createElement('canvas');
    canvas.width = sample.width;
    canvas.height = sample.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new PaletteError('decode', 'Canvas 2D is not available.');
    context.drawImage(decoded.source, 0, 0, sample.width, sample.height);
    const imageData = context.getImageData(0, 0, sample.width, sample.height);
    const colors = extractPalette(imageData, { count });
    return { colors, width: decoded.width, height: decoded.height };
  } catch (error) {
    throw mapPaletteError(error);
  } finally {
    decoded.release();
  }
}
