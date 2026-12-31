import { PDFDocument, degrees } from 'pdf-lib';

export const PDF_MAX_FILES = 20;
export const PDF_MAX_FILE_BYTES = 25 * 1024 * 1024;
export const PDF_MAX_PAGES = 500;

export type PdfToolkitErrorCode =
  | 'no-files'
  | 'too-many-files'
  | 'empty-file'
  | 'file-too-large'
  | 'invalid-pdf'
  | 'encrypted-pdf'
  | 'too-many-pages'
  | 'invalid-page'
  | 'invalid-selection'
  | 'invalid-rotation'
  | 'save-failed';

const ERROR_MESSAGES: Record<PdfToolkitErrorCode, string> = {
  'no-files': 'Select at least one PDF.',
  'too-many-files': `Combine at most ${PDF_MAX_FILES} PDFs.`,
  'empty-file': 'The PDF file is empty.',
  'file-too-large': `Each PDF must be ${PDF_MAX_FILE_BYTES / (1024 * 1024)} MiB or smaller.`,
  'invalid-pdf': 'The file is not a valid PDF.',
  'encrypted-pdf': 'Encrypted PDFs are not supported.',
  'too-many-pages': `PDFs may contain at most ${PDF_MAX_PAGES} pages in total.`,
  'invalid-page': 'Page number is out of range.',
  'invalid-selection': 'The page selection is invalid.',
  'invalid-rotation': 'Rotation must be 90, 180, or 270 degrees.',
  'save-failed': 'Could not write the PDF.',
};

export class PdfToolkitError extends Error {
  readonly code: PdfToolkitErrorCode;

  constructor(code: PdfToolkitErrorCode, message?: string) {
    super(message ?? ERROR_MESSAGES[code]);
    this.name = 'PdfToolkitError';
    this.code = code;
  }
}

/** Inclusive, 1-based page range. */
export interface PdfPageRange {
  start: number;
  end: number;
}

export type PdfRotation = 90 | 180 | 270;

const PDF_HEADER = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;

function hasPdfHeader(bytes: Uint8Array): boolean {
  // Readers accept the header within the first 1024 bytes.
  const end = Math.min(bytes.length, 1024);
  for (let offset = 0; offset <= end - PDF_HEADER.length; offset += 1) {
    let matches = true;
    for (let index = 0; index < PDF_HEADER.length; index += 1) {
      if (bytes[offset + index] !== PDF_HEADER[index]) {
        matches = false;
        break;
      }
    }
    if (matches) return true;
  }
  return false;
}

function validatePdfBytes(input: unknown, label = 'The file'): Uint8Array {
  if (!(input instanceof Uint8Array)) {
    throw new PdfToolkitError('invalid-pdf', `${label} is not PDF data.`);
  }
  if (input.byteLength === 0) throw new PdfToolkitError('empty-file', `${label} is empty.`);
  if (input.byteLength > PDF_MAX_FILE_BYTES) {
    throw new PdfToolkitError('file-too-large', `${label} is larger than 25 MiB.`);
  }
  if (!hasPdfHeader(input)) throw new PdfToolkitError('invalid-pdf', `${label} is not a valid PDF.`);
  return input;
}

async function parsePdf(bytes: Uint8Array): Promise<PDFDocument> {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    if (doc.isEncrypted) throw new PdfToolkitError('encrypted-pdf');
    if (doc.getPageCount() === 0) {
      throw new PdfToolkitError('invalid-pdf', 'The PDF contains no pages.');
    }
    return doc;
  } catch (error) {
    if (error instanceof PdfToolkitError) throw error;
    throw new PdfToolkitError('invalid-pdf');
  }
}

function assertPageBudget(pageCount: number): void {
  if (pageCount > PDF_MAX_PAGES) {
    throw new PdfToolkitError(
      'too-many-pages',
      `The PDF has ${pageCount} pages; the maximum is ${PDF_MAX_PAGES}.`,
    );
  }
}

async function loadPdf(input: unknown, label?: string): Promise<PDFDocument> {
  const bytes = validatePdfBytes(input, label);
  const doc = await parsePdf(bytes);
  assertPageBudget(doc.getPageCount());
  return doc;
}

function validatePageNumbers(pages: unknown, pageCount: number): number[] {
  if (!Array.isArray(pages) || pages.length === 0) {
    throw new PdfToolkitError('invalid-selection', 'Select at least one page.');
  }
  const seen = new Set<number>();
  const result: number[] = [];
  for (const page of pages as unknown[]) {
    if (typeof page !== 'number' || !Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new PdfToolkitError(
        'invalid-page',
        `Page ${String(page)} is outside 1-${pageCount}.`,
      );
    }
    if (seen.has(page)) {
      throw new PdfToolkitError('invalid-selection', `Page ${page} is selected more than once.`);
    }
    seen.add(page);
    result.push(page);
  }
  return result;
}

/** Parse UI-style ranges such as `1-3, 5` into ordered, unique 1-based page numbers. */
export function parsePdfPageRanges(spec: string, pageCount: number): number[] {
  if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > PDF_MAX_PAGES) {
    throw new PdfToolkitError('invalid-selection', 'Page count is out of range.');
  }
  if (typeof spec !== 'string' || spec.trim() === '') {
    throw new PdfToolkitError('invalid-selection', 'Enter page ranges such as 1-3, 5.');
  }
  const selected: number[] = [];
  const seen = new Set<number>();
  for (const raw of spec.split(',')) {
    const token = raw.trim();
    if (token === '') {
      throw new PdfToolkitError('invalid-selection', 'Page ranges must not be empty.');
    }
    const match = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(token);
    if (!match) {
      throw new PdfToolkitError('invalid-selection', `Invalid page range: ${token}.`);
    }
    const start = Number(match[1]);
    const end = match[2] === undefined ? start : Number(match[2]);
    if (start > end) {
      throw new PdfToolkitError('invalid-selection', `Page range ${token} is reversed.`);
    }
    if (start < 1 || end > pageCount) {
      throw new PdfToolkitError('invalid-page', `Page range ${token} is outside 1-${pageCount}.`);
    }
    for (let page = start; page <= end; page += 1) {
      if (seen.has(page)) {
        throw new PdfToolkitError('invalid-selection', `Page ${page} is selected more than once.`);
      }
      seen.add(page);
      selected.push(page);
    }
  }
  return selected;
}

function expandRanges(ranges: unknown, pageCount: number): number[] {
  if (!Array.isArray(ranges) || ranges.length === 0) {
    throw new PdfToolkitError('invalid-selection', 'Select at least one page range.');
  }
  const selected: number[] = [];
  const seen = new Set<number>();
  for (const range of ranges as unknown[]) {
    if (range === null || typeof range !== 'object') {
      throw new PdfToolkitError('invalid-selection', 'Page ranges need a start and an end.');
    }
    const { start, end } = range as { start?: unknown; end?: unknown };
    if (
      typeof start !== 'number' ||
      typeof end !== 'number' ||
      !Number.isInteger(start) ||
      !Number.isInteger(end)
    ) {
      throw new PdfToolkitError(
        'invalid-selection',
        'Page range start and end must be whole numbers.',
      );
    }
    if (start > end) {
      throw new PdfToolkitError('invalid-selection', `Page range ${start}-${end} is reversed.`);
    }
    if (start < 1 || end > pageCount) {
      throw new PdfToolkitError(
        'invalid-page',
        `Page range ${start}-${end} is outside 1-${pageCount}.`,
      );
    }
    for (let page = start; page <= end; page += 1) {
      if (seen.has(page)) {
        throw new PdfToolkitError('invalid-selection', `Page ${page} is selected more than once.`);
      }
      seen.add(page);
      selected.push(page);
    }
  }
  return selected;
}

async function copyInto(
  target: PDFDocument,
  source: PDFDocument,
  indices: readonly number[],
): Promise<void> {
  try {
    const pages = await target.copyPages(source, [...indices]);
    for (const page of pages) target.addPage(page);
  } catch (error) {
    if (error instanceof PdfToolkitError) throw error;
    throw new PdfToolkitError('invalid-pdf', 'Could not copy pages from the PDF.');
  }
}

async function savePdf(doc: PDFDocument): Promise<Uint8Array> {
  try {
    // Classic xref tables keep output readable by older PDF viewers too.
    const bytes = await doc.save({
      useObjectStreams: false,
      addDefaultPage: false,
      updateFieldAppearances: false,
    });
    if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
      throw new Error('empty PDF output');
    }
    return bytes;
  } catch {
    throw new PdfToolkitError('save-failed');
  }
}

async function writeSelectedPages(
  source: PDFDocument,
  pageNumbers: readonly number[],
): Promise<Uint8Array> {
  const output = await PDFDocument.create({ updateMetadata: false });
  await copyInto(
    output,
    source,
    pageNumbers.map((page) => page - 1),
  );
  return savePdf(output);
}

/** Read a PDF and return its page count, enforcing file and page limits. */
export async function getPdfPageCount(file: Uint8Array): Promise<number> {
  const doc = await loadPdf(file);
  return doc.getPageCount();
}

/** Concatenate PDFs in input order. */
export async function mergePdfs(files: readonly Uint8Array[]): Promise<Uint8Array> {
  if (!Array.isArray(files) || files.length === 0) {
    throw new PdfToolkitError('no-files');
  }
  if (files.length > PDF_MAX_FILES) {
    throw new PdfToolkitError(
      'too-many-files',
      `Select at most ${PDF_MAX_FILES} PDFs; got ${files.length}.`,
    );
  }
  // Validate every file before parsing any of them.
  const bytesList = files.map((file, index) => validatePdfBytes(file, `File ${index + 1}`));
  const docs: PDFDocument[] = [];
  let totalPages = 0;
  for (const bytes of bytesList) {
    const doc = await parsePdf(bytes);
    totalPages += doc.getPageCount();
    if (totalPages > PDF_MAX_PAGES) {
      throw new PdfToolkitError(
        'too-many-pages',
        `Combined PDFs have ${totalPages} pages; the maximum is ${PDF_MAX_PAGES}.`,
      );
    }
    docs.push(doc);
  }
  const output = await PDFDocument.create({ updateMetadata: false });
  for (const doc of docs) {
    await copyInto(output, doc, doc.getPageIndices());
  }
  return savePdf(output);
}

/** Extract selected 1-based pages (string ranges or inclusive ranges) into one new PDF, in selection order. */
export async function extractPdfPages(
  file: Uint8Array,
  selection: string | readonly PdfPageRange[],
): Promise<Uint8Array> {
  const doc = await loadPdf(file);
  const pageCount = doc.getPageCount();
  const pageNumbers =
    typeof selection === 'string'
      ? parsePdfPageRanges(selection, pageCount)
      : expandRanges(selection, pageCount);
  return writeSelectedPages(doc, pageNumbers);
}

/** Reorder pages; `order` must list every 1-based page exactly once. */
export async function reorderPdfPages(file: Uint8Array, order: readonly number[]): Promise<Uint8Array> {
  const doc = await loadPdf(file);
  const pageCount = doc.getPageCount();
  const pageNumbers = validatePageNumbers(order, pageCount);
  if (pageNumbers.length !== pageCount) {
    throw new PdfToolkitError(
      'invalid-selection',
      `Reorder must include every page from 1-${pageCount} exactly once.`,
    );
  }
  return writeSelectedPages(doc, pageNumbers);
}

/** Delete selected 1-based pages; at least one page must remain. */
export async function deletePdfPages(file: Uint8Array, pages: readonly number[]): Promise<Uint8Array> {
  const doc = await loadPdf(file);
  const pageCount = doc.getPageCount();
  const toDelete = validatePageNumbers(pages, pageCount);
  if (toDelete.length >= pageCount) {
    throw new PdfToolkitError('invalid-selection', 'At least one page must remain.');
  }
  const removed = new Set(toDelete);
  const remaining: number[] = [];
  for (let page = 1; page <= pageCount; page += 1) {
    if (!removed.has(page)) remaining.push(page);
  }
  return writeSelectedPages(doc, remaining);
}

function assertRotation(rotation: unknown): asserts rotation is PdfRotation {
  if (rotation !== 90 && rotation !== 180 && rotation !== 270) {
    throw new PdfToolkitError('invalid-rotation');
  }
}

/** Add a 90-degree-increment rotation to selected pages (all pages by default). */
export async function rotatePdfPages(
  file: Uint8Array,
  rotation: PdfRotation,
  pages: readonly number[] | 'all' = 'all',
): Promise<Uint8Array> {
  assertRotation(rotation);
  const doc = await loadPdf(file);
  const pageCount = doc.getPageCount();
  const selected =
    pages === 'all'
      ? Array.from({ length: pageCount }, (_, index) => index + 1)
      : validatePageNumbers(pages, pageCount);
  const docPages = doc.getPages();
  const quarterTurns = rotation / 90;
  for (const pageNumber of selected) {
    const page = docPages[pageNumber - 1];
    if (!page) throw new PdfToolkitError('invalid-page');
    const current = page.getRotation().angle;
    // Rounding absorbs malformed /Rotate values that are not multiples of 90.
    const next = ((((Math.round(current / 90) + quarterTurns) % 4) + 4) % 4) * 90;
    page.setRotation(degrees(next));
  }
  return savePdf(doc);
}
