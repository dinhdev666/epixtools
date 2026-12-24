/**
 * Pure favicon pack geometry and container builders.
 * No DOM or browser APIs live here so every rule can run under Vitest in Node.
 */

export const FAVICON_SIZES = [16, 32, 48, 180, 192, 512] as const;
export type FaviconSize = (typeof FAVICON_SIZES)[number];

/** PNG sizes embedded in the multi-image favicon.ico container. */
export const FAVICON_ICO_SIZES = [16, 32, 48] as const satisfies readonly FaviconSize[];
export type FaviconIcoSize = (typeof FAVICON_ICO_SIZES)[number];

export type FaviconFit = 'contain' | 'cover';

export const FAVICON_PNG_MIME = 'image/png';
export const FAVICON_ICO_MIME = 'image/x-icon';
export const FAVICON_ZIP_FILENAME = 'epixtools-favicons.zip';
export const FAVICON_SNIPPET_FILENAME = 'snippet.txt';

export const FAVICON_FILE_NAMES = {
  16: 'favicon-16x16.png',
  32: 'favicon-32x32.png',
  48: 'favicon-48x48.png',
  180: 'apple-touch-icon.png',
  192: 'icon-192.png',
  512: 'icon-512.png',
  ico: 'favicon.ico',
} as const satisfies Record<FaviconSize | 'ico', string>;

/** Plan spelling kept as an alias for the exported filename map. */
export const faviconFileNames = FAVICON_FILE_NAMES;

export interface FaviconFileSpec {
  filename: string;
  kind: 'png' | 'ico';
  mimeType: typeof FAVICON_PNG_MIME | typeof FAVICON_ICO_MIME;
  sizes: readonly FaviconSize[];
}

/** All files described by the pack, PNGs ascending then the multi-size ICO. */
export function faviconFiles(): FaviconFileSpec[] {
  return [
    ...FAVICON_SIZES.map((size): FaviconFileSpec => ({
      filename: FAVICON_FILE_NAMES[size],
      kind: 'png',
      mimeType: FAVICON_PNG_MIME,
      sizes: [size],
    })),
    {
      filename: FAVICON_FILE_NAMES.ico,
      kind: 'ico',
      mimeType: FAVICON_ICO_MIME,
      sizes: [...FAVICON_ICO_SIZES],
    },
  ];
}

export interface SquareDrawPlan {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  dx: number;
  dy: number;
  dw: number;
  dh: number;
}

function assertPositiveFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${label} must be a positive finite number.`);
  }
}

/**
 * Compute source and destination rectangles for drawing a raster into a square icon.
 * - contain: the whole source is scaled to fit; the shorter side gets transparent padding.
 * - cover: the source is center-cropped to a square that fills the destination.
 */
export function planSquareDraw(
  width: number,
  height: number,
  size: number,
  fit: FaviconFit,
): SquareDrawPlan {
  assertPositiveFinite(width, 'width');
  assertPositiveFinite(height, 'height');
  assertPositiveFinite(size, 'size');
  if (fit !== 'contain' && fit !== 'cover') {
    throw new RangeError('fit must be "contain" or "cover".');
  }

  if (fit === 'cover') {
    const side = Math.min(width, height);
    return {
      sx: (width - side) / 2,
      sy: (height - side) / 2,
      sw: side,
      sh: side,
      dx: 0,
      dy: 0,
      dw: size,
      dh: size,
    };
  }

  let dw: number;
  let dh: number;
  if (width >= height) {
    dw = size;
    dh = Math.min(size, Math.max(1, Math.round((height * size) / width)));
  } else {
    dh = size;
    dw = Math.min(size, Math.max(1, Math.round((width * size) / height)));
  }
  return {
    sx: 0,
    sy: 0,
    sw: width,
    sh: height,
    dx: Math.round((size - dw) / 2),
    dy: Math.round((size - dh) / 2),
    dw,
    dh,
  };
}

export interface IcoEntry {
  size: number;
  png: Uint8Array;
}

const ICO_HEADER_BYTES = 6;
const ICO_ENTRY_BYTES = 16;
const MAX_UINT32 = 0xffffffff;

/**
 * Build a Windows ICO container whose directory entries point at embedded PNG payloads.
 * Width/height bytes use 0 for 256 px, as required by the ICO format.
 */
export function buildIco(entries: ReadonlyArray<IcoEntry>): Uint8Array {
  if (!Array.isArray(entries) || entries.length === 0) {
    throw new RangeError('ICO needs at least one image entry.');
  }
  if (entries.length > 0xffff) {
    throw new RangeError('ICO cannot contain more than 65535 images.');
  }

  const normalized: { size: number; png: Uint8Array }[] = [];
  let totalBytes = ICO_HEADER_BYTES + entries.length * ICO_ENTRY_BYTES;
  for (const entry of entries) {
    if (!entry || typeof entry !== 'object') {
      throw new RangeError('ICO entry is invalid.');
    }
    const { size, png } = entry;
    if (!Number.isInteger(size) || size < 1 || size > 256) {
      throw new RangeError('ICO entry size must be an integer between 1 and 256.');
    }
    if (!(png instanceof Uint8Array)) {
      throw new RangeError('ICO entry payload must be a Uint8Array.');
    }
    if (png.byteLength === 0) {
      throw new RangeError('ICO entry payload cannot be empty.');
    }
    if (png.byteLength > MAX_UINT32) {
      throw new RangeError('ICO entry payload is too large.');
    }
    totalBytes += png.byteLength;
    if (totalBytes > MAX_UINT32) {
      throw new RangeError('ICO container is too large.');
    }
    normalized.push({ size, png });
  }

  const output = new Uint8Array(totalBytes);
  const view = new DataView(output.buffer, output.byteOffset, output.byteLength);
  view.setUint16(0, 0, true); // reserved
  view.setUint16(2, 1, true); // type: icon
  view.setUint16(4, normalized.length, true);

  let imageOffset = ICO_HEADER_BYTES + normalized.length * ICO_ENTRY_BYTES;
  normalized.forEach((entry, index) => {
    const at = ICO_HEADER_BYTES + index * ICO_ENTRY_BYTES;
    const dimensionByte = entry.size === 256 ? 0 : entry.size;
    output[at] = dimensionByte;
    output[at + 1] = dimensionByte;
    output[at + 2] = 0; // color count
    output[at + 3] = 0; // reserved
    view.setUint16(at + 4, 1, true); // color planes
    view.setUint16(at + 6, 32, true); // bits per pixel
    view.setUint32(at + 8, entry.png.byteLength, true);
    view.setUint32(at + 12, imageOffset, true);
    output.set(entry.png, imageOffset);
    imageOffset += entry.png.byteLength;
  });

  return output;
}

/**
 * Static HTML for the document head. Uses only generated file names and fixed markup.
 * Returns the link tags themselves so they can be pasted inside an existing <head>.
 */
export function buildFaviconSnippet(): string {
  const lines: string[] = ['<link rel="icon" href="/favicon.ico" sizes="any" />'];
  for (const size of FAVICON_SIZES) {
    const filename = FAVICON_FILE_NAMES[size];
    if (size === 180) {
      lines.push(`<link rel="apple-touch-icon" sizes="180x180" href="/${filename}" />`);
    } else {
      lines.push(
        `<link rel="icon" type="image/png" sizes="${size}x${size}" href="/${filename}" />`,
      );
    }
  }
  return lines.join('\n');
}
