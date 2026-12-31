import { detectImageFormat } from '@/lib/image/format';
import {
  ImageError,
  decodeImageFile,
  drawRaster,
  encodeCanvasToBlob,
  safeFileStem,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage } from '@/lib/image/io';

export type PdfPageSize = 'a4' | 'letter';
export type PdfOrientation = 'auto' | 'portrait' | 'landscape';

export const PDF_PAGE_SIZES: readonly PdfPageSize[] = ['a4', 'letter'];
export const PDF_ORIENTATIONS: readonly PdfOrientation[] = ['auto', 'portrait', 'landscape'];

/** MediaBox dimensions in PDF points (1/72 inch). */
export const PDF_PAGE_DIMENSIONS: Record<PdfPageSize, { width: number; height: number }> = {
  a4: { width: 595.28, height: 841.89 },
  letter: { width: 612, height: 792 },
};

export const PDF_MIN_IMAGES = 1;
export const PDF_MAX_IMAGES = 20;
export const PDF_MARGIN_MIN_MM = 0;
export const PDF_MARGIN_MAX_MM = 40;
export const PDF_MARGIN_DEFAULT_MM = 10;
export const PDF_MAX_EMBED_DIMENSION = 4096;
export const PDF_JPEG_QUALITY = 88;
export const PDF_MAX_JPEG_BYTES = 50 * 1024 * 1024;
export const PDF_MAX_TOTAL_BYTES = 250 * 1024 * 1024;
export const PDF_POINTS_PER_MM = 72 / 25.4;

export type PdfErrorCode =
  | 'count'
  | 'type'
  | 'size'
  | 'invalid'
  | 'decode'
  | 'encode'
  | 'empty';

export class PdfError extends Error {
  readonly code: PdfErrorCode;

  constructor(code: PdfErrorCode, message?: string) {
    super(message ?? `PDF failed: ${code}`);
    this.name = 'PdfError';
    this.code = code;
  }
}

export interface PdfOptions {
  pageSize: PdfPageSize;
  orientation: PdfOrientation;
  marginMm: number;
}

export const PDF_DEFAULT_OPTIONS: PdfOptions = {
  pageSize: 'a4',
  orientation: 'auto',
  marginMm: PDF_MARGIN_DEFAULT_MM,
};

export interface PdfImagePage {
  jpeg: Uint8Array;
  width: number;
  height: number;
}

export interface PdfRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfResult {
  blob: Blob;
  filename: string;
  pageCount: number;
  outputBytes: number;
}

function finiteOr(value: number, fallback: number): number {
  return Number.isFinite(value) ? value : fallback;
}

/** Normalize options into safe bounds; unknown values fall back to defaults. */
export function normalizePdfOptions(input?: Partial<PdfOptions> | null): PdfOptions {
  const source = input ?? {};
  const margin =
    typeof source.marginMm === 'number' && Number.isFinite(source.marginMm)
      ? Math.min(PDF_MARGIN_MAX_MM, Math.max(PDF_MARGIN_MIN_MM, Math.round(source.marginMm)))
      : PDF_MARGIN_DEFAULT_MM;
  return {
    pageSize: source.pageSize === 'letter' ? 'letter' : 'a4',
    orientation:
      source.orientation === 'portrait' || source.orientation === 'landscape'
        ? source.orientation
        : 'auto',
    marginMm: margin,
  };
}

/** Resolve page dimensions in points; auto orientation follows each image's aspect. */
export function resolvePageDimensions(
  pageSize: PdfPageSize,
  orientation: PdfOrientation,
  imageWidth: number,
  imageHeight: number,
): { width: number; height: number } {
  const base = PDF_PAGE_DIMENSIONS[pageSize] ?? PDF_PAGE_DIMENSIONS.a4;
  const shortSide = Math.min(base.width, base.height);
  const longSide = Math.max(base.width, base.height);
  const landscape =
    orientation === 'landscape' || (orientation !== 'portrait' && imageWidth > imageHeight);
  return landscape ? { width: longSide, height: shortSide } : { width: shortSide, height: longSide };
}

/** Fit an image inside the page margins while preserving its aspect ratio, centered. */
export function fitImageInPage(
  imageWidth: number,
  imageHeight: number,
  pageWidth: number,
  pageHeight: number,
  marginMm: number,
): PdfRect {
  const imgWidth = Math.max(1, finiteOr(imageWidth, 1));
  const imgHeight = Math.max(1, finiteOr(imageHeight, 1));
  const pageW = Math.max(1, finiteOr(pageWidth, 1));
  const pageH = Math.max(1, finiteOr(pageHeight, 1));
  const marginPt = Math.max(0, finiteOr(marginMm, 0)) * PDF_POINTS_PER_MM;
  const safeMargin = Math.min(marginPt, Math.max(0, Math.min(pageW, pageH) / 2 - 1));
  const availableWidth = Math.max(1, pageW - safeMargin * 2);
  const availableHeight = Math.max(1, pageH - safeMargin * 2);
  const scale = Math.min(availableWidth / imgWidth, availableHeight / imgHeight);
  const width = imgWidth * scale;
  const height = imgHeight * scale;
  return {
    x: (pageW - width) / 2,
    y: (pageH - height) / 2,
    width,
    height,
  };
}

/** Cap the embedded JPEG dimensions so huge photos stay within browser canvas limits. */
export function fitEmbedSize(
  width: number,
  height: number,
  maxDimension = PDF_MAX_EMBED_DIMENSION,
): { width: number; height: number } {
  const w = Math.max(1, Math.round(finiteOr(width, 1)));
  const h = Math.max(1, Math.round(finiteOr(height, 1)));
  const max = Math.max(1, Math.round(finiteOr(maxDimension, PDF_MAX_EMBED_DIMENSION)));
  if (w <= max && h <= max) return { width: w, height: h };
  const scale = max / Math.max(w, h);
  return {
    width: Math.max(1, Math.round(w * scale)),
    height: Math.max(1, Math.round(h * scale)),
  };
}

export function pdfFilename(originalName: string): string {
  return `${safeFileStem(originalName)}.pdf`;
}

/** Validate embedded JPEG pages and their bounds before writing a PDF. */
export function validatePdfImages(pages: readonly PdfImagePage[]): void {
  if (!Array.isArray(pages) || pages.length < PDF_MIN_IMAGES || pages.length > PDF_MAX_IMAGES) {
    throw new PdfError('count');
  }
  let total = 0;
  for (const page of pages) {
    if (
      !page ||
      !Number.isInteger(page.width) ||
      !Number.isInteger(page.height) ||
      page.width < 1 ||
      page.height < 1 ||
      page.width > 100000 ||
      page.height > 100000
    ) {
      throw new PdfError('invalid');
    }
    const jpeg = page.jpeg;
    if (!(jpeg instanceof Uint8Array) || jpeg.length < 4 || jpeg[0] !== 0xff || jpeg[1] !== 0xd8) {
      throw new PdfError('invalid');
    }
    if (jpeg.length > PDF_MAX_JPEG_BYTES) throw new PdfError('size');
    total += jpeg.length;
  }
  if (total > PDF_MAX_TOTAL_BYTES) throw new PdfError('size');
}

function formatNumber(value: number): string {
  return String(Math.round(value * 100) / 100);
}

function ascii(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  return bytes;
}

/**
 * Assemble a valid multi-page PDF 1.4 document from JPEG bytes.
 * One image per page: Catalog + Pages + 3 objects per page (Page, Contents, Image XObject).
 */
export function buildPdf(
  pages: readonly PdfImagePage[],
  options?: Partial<PdfOptions> | null,
): Uint8Array<ArrayBuffer> {
  validatePdfImages(pages);
  const resolved = normalizePdfOptions(options);
  const objectCount = 2 + pages.length * 3;
  const chunks: Uint8Array[] = [];
  const offsets: number[] = new Array<number>(objectCount + 1).fill(0);
  let offset = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? ascii(part) : part;
    chunks.push(bytes);
    offset += bytes.length;
  };
  const begin = (id: number) => {
    offsets[id] = offset;
    push(`${id} 0 obj\n`);
  };
  const end = () => push('endobj\n');

  push('%PDF-1.4\n');
  push(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  begin(1);
  push('<< /Type /Catalog /Pages 2 0 R >>\n');
  end();

  begin(2);
  push(`<< /Type /Pages /Count ${pages.length} /Kids [`);
  push(pages.map((_, index) => `${3 + index * 3} 0 R`).join(' '));
  push('] >>\n');
  end();

  for (let index = 0; index < pages.length; index += 1) {
    const page = pages[index]!;
    const pageId = 3 + index * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;
    const dimensions = resolvePageDimensions(
      resolved.pageSize,
      resolved.orientation,
      page.width,
      page.height,
    );
    const rect = fitImageInPage(
      page.width,
      page.height,
      dimensions.width,
      dimensions.height,
      resolved.marginMm,
    );
    const content = `q\n${formatNumber(rect.width)} 0 0 ${formatNumber(rect.height)} ${formatNumber(rect.x)} ${formatNumber(rect.y)} cm\n/Im0 Do\nQ\n`;
    const contentBytes = ascii(content);

    begin(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatNumber(dimensions.width)} ${formatNumber(dimensions.height)}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>\n`,
    );
    end();

    begin(contentId);
    push(`<< /Length ${contentBytes.length} >>\nstream\n`);
    push(contentBytes);
    push('endstream\n');
    end();

    begin(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
    );
    push(page.jpeg);
    push('\nendstream\n');
    end();
  }

  const xrefOffset = offset;
  push(`xref\n0 ${objectCount + 1}\n`);
  push('0000000000 65535 f \n');
  for (let id = 1; id <= objectCount; id += 1) {
    push(`${String(offsets[id]).padStart(10, '0')} 00000 n \n`);
  }
  push(
    `trailer\n<< /Size ${objectCount + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  const output = new Uint8Array(offset);
  let position = 0;
  for (const chunk of chunks) {
    output.set(chunk, position);
    position += chunk.length;
  }
  return output;
}

function mapImageError(error: unknown, fallback: 'decode' | 'encode'): PdfError {
  if (error instanceof PdfError) return error;
  if (error instanceof ImageError) {
    if (error.code === 'decode') return new PdfError('decode');
    if (error.code === 'read') return new PdfError('decode');
    return new PdfError('encode');
  }
  return new PdfError(fallback);
}

/**
 * Re-encode each local raster to JPEG (bounded dimensions) and build a real PDF Blob.
 * Decoded bitmaps are released after each page so only JPEG bytes are retained.
 */
export async function buildPdfFromFiles(
  files: readonly File[],
  options?: Partial<PdfOptions> | null,
): Promise<PdfResult> {
  if (files.length < PDF_MIN_IMAGES || files.length > PDF_MAX_IMAGES) {
    throw new PdfError('count');
  }
  for (const file of files) {
    const check = validateRasterFile(file);
    if (check === 'type' || !detectImageFormat(file)) throw new PdfError('type');
    if (check === 'size') throw new PdfError('size');
  }
  const resolved = normalizePdfOptions(options);
  const pages: PdfImagePage[] = [];
  let total = 0;

  for (const file of files) {
    let decoded: DecodedImage | null = null;
    try {
      try {
        decoded = await decodeImageFile(file);
      } catch (error) {
        throw mapImageError(error, 'decode');
      }
      const embed = fitEmbedSize(decoded.width, decoded.height);
      const canvas = drawRaster(decoded, {
        targetWidth: embed.width,
        targetHeight: embed.height,
        format: 'jpeg',
      });
      try {
        const blob = await encodeCanvasToBlob(canvas, 'jpeg', PDF_JPEG_QUALITY);
        if (blob.size === 0) throw new PdfError('empty');
        const bytes = new Uint8Array(await blob.arrayBuffer());
        total += bytes.length;
        if (bytes.length > PDF_MAX_JPEG_BYTES || total > PDF_MAX_TOTAL_BYTES) {
          throw new PdfError('size');
        }
        pages.push({ jpeg: bytes, width: embed.width, height: embed.height });
      } catch (error) {
        throw mapImageError(error, 'encode');
      }
    } finally {
      decoded?.release();
    }
  }

  const bytes = buildPdf(pages, resolved);
  const blob = new Blob([bytes], { type: 'application/pdf' });
  return {
    blob,
    filename: pdfFilename(files[0]!.name),
    pageCount: pages.length,
    outputBytes: blob.size,
  };
}
