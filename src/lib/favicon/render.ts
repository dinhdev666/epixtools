import { buildResultsZip } from '@/lib/compress/zip';
import {
  FAVICON_FILE_NAMES,
  FAVICON_ICO_MIME,
  FAVICON_ICO_SIZES,
  FAVICON_PNG_MIME,
  FAVICON_SIZES,
  FAVICON_SNIPPET_FILENAME,
  FAVICON_ZIP_FILENAME,
  buildFaviconSnippet,
  buildIco,
  planSquareDraw,
} from '@/lib/favicon/favicon';
import type { FaviconFit, FaviconSize } from '@/lib/favicon/favicon';
import {
  ImageError,
  decodeImageFile,
  encodeCanvasToBlob,
  validateRasterFile,
} from '@/lib/image/io';
import type { DecodedImage } from '@/lib/image/io';

export type FaviconRenderErrorCode =
  | 'type'
  | 'size'
  | 'decode'
  | 'read'
  | 'build'
  | 'cancelled';

/** Expected, user-actionable failures from the favicon pipeline. */
export class FaviconRenderError extends Error {
  readonly code: FaviconRenderErrorCode;

  constructor(code: FaviconRenderErrorCode, message?: string) {
    super(message ?? `Favicon rendering failed: ${code}`);
    this.name = 'FaviconRenderError';
    this.code = code;
  }
}

export interface FaviconBinary {
  filename: string;
  mimeType: string;
  blob: Blob;
  bytes: Uint8Array;
}

export interface FaviconPngOutput extends FaviconBinary {
  size: FaviconSize;
  mimeType: typeof FAVICON_PNG_MIME;
}

export interface FaviconIcoOutput extends FaviconBinary {
  mimeType: typeof FAVICON_ICO_MIME;
  sizes: readonly FaviconSize[];
}

export interface FaviconZipOutput extends FaviconBinary {
  mimeType: 'application/zip';
}

export interface FaviconPreview {
  size: FaviconSize;
  filename: string;
  url: string;
}

export interface FaviconSet {
  pngs: FaviconPngOutput[];
  ico: FaviconIcoOutput;
  zip: FaviconZipOutput;
  snippet: string;
  snippetFilename: string;
  previews: FaviconPreview[];
  /** Number of files stored inside the ZIP archive. */
  fileCount: number;
  /** Revoke every preview object URL; safe to call more than once. */
  release: () => void;
}

export interface RenderFaviconOptions {
  signal?: AbortSignal;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new FaviconRenderError('cancelled');
}

function reportProgress(
  onProgress: ((done: number, total: number) => void) | undefined,
  done: number,
  total: number,
): void {
  if (!onProgress) return;
  try {
    onProgress(done, total);
  } catch {
    // A progress listener must never break icon generation.
  }
}

function mapDecodeError(error: unknown): FaviconRenderError {
  if (error instanceof ImageError && error.code === 'read') {
    return new FaviconRenderError('read');
  }
  if (
    typeof DOMException !== 'undefined' &&
    error instanceof DOMException &&
    error.name === 'NotReadableError'
  ) {
    return new FaviconRenderError('read');
  }
  return new FaviconRenderError('decode');
}

function blobFromBytes(bytes: Uint8Array, type: string): Blob {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return new Blob([buffer], { type });
}

function drawIconCanvas(
  decoded: DecodedImage,
  size: FaviconSize,
  fit: FaviconFit,
): HTMLCanvasElement {
  const plan = planSquareDraw(decoded.width, decoded.height, size, fit);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d', { alpha: true });
  if (!context) throw new FaviconRenderError('build');
  // A fresh canvas is transparent; clear explicitly so contain padding stays transparent.
  context.clearRect(0, 0, size, size);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    decoded.source,
    plan.sx,
    plan.sy,
    plan.sw,
    plan.sh,
    plan.dx,
    plan.dy,
    plan.dw,
    plan.dh,
  );
  return canvas;
}

/**
 * Render one source image into the complete favicon pack in the browser.
 * Decodes once, draws each icon locally, then bundles PNGs, ICO, snippet, and ZIP.
 * Preview object URLs live until `release()` is called; all other resources are
 * released before the promise settles, including on failure, abort, or stale runs.
 */
export async function renderFaviconSet(
  file: File,
  fit: FaviconFit,
  onProgress?: (done: number, total: number) => void,
  options?: RenderFaviconOptions,
): Promise<FaviconSet> {
  const signal = options?.signal;
  throwIfAborted(signal);

  const check = validateRasterFile(file);
  if (check !== 'ok') throw new FaviconRenderError(check);

  let decoded: DecodedImage;
  try {
    decoded = await decodeImageFile(file);
  } catch (error) {
    throw mapDecodeError(error);
  }

  const createdUrls: string[] = [];
  let released = false;
  const release = (): void => {
    if (released) return;
    released = true;
    for (const url of createdUrls.splice(0)) URL.revokeObjectURL(url);
  };

  try {
    throwIfAborted(signal);

    const total = FAVICON_SIZES.length;
    reportProgress(onProgress, 0, total);
    const pngs: FaviconPngOutput[] = [];

    for (const size of FAVICON_SIZES) {
      throwIfAborted(signal);
      const canvas = drawIconCanvas(decoded, size, fit);
      let blob: Blob;
      try {
        blob = await encodeCanvasToBlob(canvas, 'png');
      } catch (error) {
        throw new FaviconRenderError('build', error instanceof Error ? error.message : undefined);
      }
      throwIfAborted(signal);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      if (bytes.byteLength === 0) throw new FaviconRenderError('build');
      pngs.push({
        size,
        filename: FAVICON_FILE_NAMES[size],
        mimeType: FAVICON_PNG_MIME,
        blob,
        bytes,
      });
      reportProgress(onProgress, pngs.length, total);
    }

    throwIfAborted(signal);
    const pngBySize = new Map<FaviconSize, FaviconPngOutput>(
      pngs.map((png) => [png.size, png]),
    );
    const icoEntries = FAVICON_ICO_SIZES.map((size) => {
      const png = pngBySize.get(size);
      if (!png) throw new FaviconRenderError('build');
      return { size, png: png.bytes };
    });
    const icoBytes = buildIco(icoEntries);
    const ico: FaviconIcoOutput = {
      filename: FAVICON_FILE_NAMES.ico,
      mimeType: FAVICON_ICO_MIME,
      blob: blobFromBytes(icoBytes, FAVICON_ICO_MIME),
      bytes: icoBytes,
      sizes: [...FAVICON_ICO_SIZES],
    };

    const snippet = buildFaviconSnippet();
    const snippetBlob = new Blob([snippet], { type: 'text/plain;charset=utf-8' });
    const zipEntries = [
      ...pngs.map((png) => ({ filename: png.filename, blob: png.blob })),
      { filename: ico.filename, blob: ico.blob },
      { filename: FAVICON_SNIPPET_FILENAME, blob: snippetBlob },
    ];
    const zipBlob = await buildResultsZip(zipEntries);
    throwIfAborted(signal);
    const zipBytes = new Uint8Array(await zipBlob.arrayBuffer());
    if (zipBytes.byteLength === 0 || zipBlob.type !== 'application/zip') {
      throw new FaviconRenderError('build');
    }
    const zip: FaviconZipOutput = {
      filename: FAVICON_ZIP_FILENAME,
      mimeType: 'application/zip',
      blob: zipBlob,
      bytes: zipBytes,
    };

    const previews: FaviconPreview[] = pngs.map((png) => {
      const url = URL.createObjectURL(png.blob);
      createdUrls.push(url);
      return { size: png.size, filename: png.filename, url };
    });

    return {
      pngs,
      ico,
      zip,
      snippet,
      snippetFilename: FAVICON_SNIPPET_FILENAME,
      previews,
      fileCount: zipEntries.length,
      release,
    };
  } catch (error) {
    release();
    if (error instanceof FaviconRenderError) throw error;
    throw new FaviconRenderError('build', error instanceof Error ? error.message : undefined);
  } finally {
    decoded.release();
  }
}
