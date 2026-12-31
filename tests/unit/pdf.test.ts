import { PDFDocument, degrees } from 'pdf-lib';
import { describe, expect, it } from 'vitest';
import {
  PDF_MAX_FILES,
  PDF_MAX_FILE_BYTES,
  PDF_MAX_PAGES,
  PdfToolkitError,
  deletePdfPages,
  extractPdfPages,
  getPdfPageCount,
  mergePdfs,
  parsePdfPageRanges,
  reorderPdfPages,
  rotatePdfPages,
} from '@/lib/pdf/pdf';
import type { PdfToolkitErrorCode } from '@/lib/pdf/pdf';

interface PageSummary {
  width: number;
  height: number;
  rotation: number;
}

const cached = new Map<string, Promise<Uint8Array>>();

async function makePdf(
  widths: readonly number[],
  rotations: readonly (number | undefined)[] = [],
): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  widths.forEach((width, index) => {
    const page = doc.addPage([width, 200 + index]);
    const rotation = rotations[index];
    if (rotation !== undefined) page.setRotation(degrees(rotation));
  });
  return doc.save({ useObjectStreams: false });
}

function pdfOf(count: number, startWidth = 100): Promise<Uint8Array> {
  const key = `${count}:${startWidth}`;
  let pdf = cached.get(key);
  if (!pdf) {
    pdf = makePdf(Array.from({ length: count }, (_, index) => startWidth + index));
    cached.set(key, pdf);
  }
  return pdf;
}

async function summarize(pdf: Uint8Array): Promise<PageSummary[]> {
  const doc = await PDFDocument.load(pdf);
  return doc.getPages().map((page) => {
    const { width, height } = page.getSize();
    return { width, height, rotation: page.getRotation().angle };
  });
}

async function widthsOf(pdf: Uint8Array): Promise<number[]> {
  return (await summarize(pdf)).map((page) => page.width);
}

async function expectPdfError(
  promise: Promise<unknown>,
  code: PdfToolkitErrorCode,
): Promise<PdfToolkitError> {
  let caught: unknown;
  try {
    await promise;
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PdfToolkitError);
  const pdfError = caught as PdfToolkitError;
  expect(pdfError.name).toBe('PdfToolkitError');
  expect(pdfError.code).toBe(code);
  expect(pdfError.message.length).toBeGreaterThan(0);
  return pdfError;
}

function expectSelectionError(run: () => unknown, code: PdfToolkitErrorCode): PdfToolkitError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(PdfToolkitError);
  const pdfError = caught as PdfToolkitError;
  expect(pdfError.code).toBe(code);
  return pdfError;
}

function withEncryptedTrailer(pdf: Uint8Array): Uint8Array {
  let text = '';
  for (const byte of pdf) text += String.fromCharCode(byte);
  const marker = 'trailer\n<<';
  const index = text.indexOf(marker);
  if (index < 0) throw new Error('test fixture has no classic trailer');
  const updated = `${text.slice(0, index + marker.length)} /Encrypt << /Filter /Standard /V 1 /R 2 >>${text.slice(index + marker.length)}`;
  const output = new Uint8Array(updated.length);
  for (let offset = 0; offset < updated.length; offset += 1) {
    output[offset] = updated.charCodeAt(offset);
  }
  return output;
}

describe('PDF toolkit limits and input validation', () => {
  it('exposes bounded limits and reads valid page counts', async () => {
    expect(PDF_MAX_FILES).toBe(20);
    expect(PDF_MAX_FILE_BYTES).toBe(25 * 1024 * 1024);
    expect(PDF_MAX_PAGES).toBe(500);
    expect(await getPdfPageCount(await pdfOf(3))).toBe(3);
  });

  it('rejects missing files and too many files', async () => {
    await expectPdfError(mergePdfs([]), 'no-files');
    const single = await pdfOf(1);
    const files = Array.from({ length: PDF_MAX_FILES + 1 }, () => single);
    await expectPdfError(mergePdfs(files), 'too-many-files');
  });

  it('rejects empty, non-PDF, truncated, oversized and encrypted input', async () => {
    await expectPdfError(getPdfPageCount(new Uint8Array(0)), 'empty-file');
    await expectPdfError(getPdfPageCount(new TextEncoder().encode('not a pdf')), 'invalid-pdf');
    await expectPdfError(
      getPdfPageCount(new TextEncoder().encode('%PDF-1.7\n')),
      'invalid-pdf',
    );
    await expectPdfError(getPdfPageCount(new Uint8Array(PDF_MAX_FILE_BYTES + 1)), 'file-too-large');
    await expectPdfError(
      getPdfPageCount(withEncryptedTrailer(await pdfOf(1, 300))),
      'encrypted-pdf',
    );
    await expectPdfError(
      getPdfPageCount('not bytes' as unknown as Uint8Array),
      'invalid-pdf',
    );
  });

  it('rejects a single PDF and merged totals over the page budget', async () => {
    const large = await pdfOf(PDF_MAX_PAGES + 1);
    await expectPdfError(getPdfPageCount(large), 'too-many-pages');
    await expectPdfError(mergePdfs([large]), 'too-many-pages');
    await expectPdfError(rotatePdfPages(large, 90), 'too-many-pages');
    const half = await pdfOf(251, 700);
    await expectPdfError(mergePdfs([half, half]), 'too-many-pages');
  });

  it('allows exactly the page budget', async () => {
    const maxPages = await pdfOf(PDF_MAX_PAGES, 1300);
    expect(await getPdfPageCount(maxPages)).toBe(PDF_MAX_PAGES);
  });
});

describe('mergePdfs', () => {
  it('merges PDFs in order and preserves geometry and rotation', async () => {
    const first = await makePdf([101, 102], [0, 90]);
    const second = await makePdf([201, 202, 203], [undefined, 180, 270]);
    const merged = await mergePdfs([first, second]);
    expect(merged).toBeInstanceOf(Uint8Array);
    expect(await widthsOf(merged)).toEqual([101, 102, 201, 202, 203]);
    expect((await summarize(merged)).map((page) => page.rotation)).toEqual([
      0, 90, 0, 180, 270,
    ]);
    expect(await getPdfPageCount(merged)).toBe(5);
  });

  it('accepts one PDF and the maximum file count', async () => {
    const single = await makePdf([120]);
    expect(await widthsOf(await mergePdfs([single]))).toEqual([120]);
    const repeated = await makePdf([130]);
    const merged = await mergePdfs(Array.from({ length: PDF_MAX_FILES }, () => repeated));
    expect(await getPdfPageCount(merged)).toBe(PDF_MAX_FILES);
  });

  it('rejects an invalid file inside the list with a file-specific message', async () => {
    const good = await pdfOf(2);
    const error = await expectPdfError(mergePdfs([good, new Uint8Array(0)]), 'empty-file');
    expect(error.message).toContain('File 2');
  });
});

describe('parsePdfPageRanges', () => {
  it('expands ranges and single pages in the given order', () => {
    expect(parsePdfPageRanges('1-3, 5, 8-10', 10)).toEqual([1, 2, 3, 5, 8, 9, 10]);
    expect(parsePdfPageRanges(' 4 , 1 - 2 ', 4)).toEqual([4, 1, 2]);
    expect(parsePdfPageRanges('3-3', 3)).toEqual([3]);
    expect(parsePdfPageRanges('1-5', 5)).toEqual([1, 2, 3, 4, 5]);
  });

  it('rejects empty, malformed, reversed, duplicate and out-of-range selections', () => {
    expectSelectionError(() => parsePdfPageRanges('', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('   ', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('1,,2', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('1,', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('one', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('1-3-5', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('4-2', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('1-3, 2-4', 5), 'invalid-selection');
    expectSelectionError(() => parsePdfPageRanges('0', 5), 'invalid-page');
    expectSelectionError(() => parsePdfPageRanges('6', 5), 'invalid-page');
    expectSelectionError(() => parsePdfPageRanges('3-6', 5), 'invalid-page');
    expectSelectionError(() => parsePdfPageRanges('1', 0), 'invalid-selection');
    expectSelectionError(
      () => parsePdfPageRanges('1', PDF_MAX_PAGES + 1),
      'invalid-selection',
    );
    expectSelectionError(
      () => parsePdfPageRanges(null as unknown as string, 5),
      'invalid-selection',
    );
  });
});

describe('extractPdfPages', () => {
  it('extracts string and structured ranges into one PDF in selection order', async () => {
    const source = await makePdf([101, 102, 103, 104, 105]);
    const fromString = await extractPdfPages(source, '4, 1-2');
    expect(fromString).toBeInstanceOf(Uint8Array);
    expect(await widthsOf(fromString)).toEqual([104, 101, 102]);
    expect(await getPdfPageCount(fromString)).toBe(3);
    const fromRanges = await extractPdfPages(source, [
      { start: 2, end: 3 },
      { start: 5, end: 5 },
    ]);
    expect(await widthsOf(fromRanges)).toEqual([102, 103, 105]);
  });

  it('keeps rotation and can extract every page', async () => {
    const source = await makePdf([110, 120, 130], [90, 180, 270]);
    const all = await extractPdfPages(source, [{ start: 1, end: 3 }]);
    expect(await widthsOf(all)).toEqual([110, 120, 130]);
    expect((await summarize(all)).map((page) => page.rotation)).toEqual([90, 180, 270]);
  });

  it('rejects bad selections without changing the source', async () => {
    const source = await makePdf([101, 102, 103]);
    const snapshot = source.slice();
    await expectPdfError(extractPdfPages(source, ''), 'invalid-selection');
    await expectPdfError(extractPdfPages(source, '4'), 'invalid-page');
    await expectPdfError(extractPdfPages(source, []), 'invalid-selection');
    await expectPdfError(extractPdfPages(source, [{ start: 2, end: 1 }]), 'invalid-selection');
    await expectPdfError(
      extractPdfPages(source, [
        { start: 1, end: 2 },
        { start: 2, end: 3 },
      ]),
      'invalid-selection',
    );
    await expectPdfError(extractPdfPages(source, [{ start: 1, end: 4 }]), 'invalid-page');
    await expectPdfError(extractPdfPages(source, [{ start: 0, end: 2 }]), 'invalid-page');
    await expectPdfError(extractPdfPages(source, [{ start: 1.5, end: 2 }]), 'invalid-selection');
    await expectPdfError(
      extractPdfPages(source, [null] as unknown as { start: number; end: number }[]),
      'invalid-selection',
    );
    expect(source).toEqual(snapshot);
  });
});

describe('reorderPdfPages', () => {
  it('reorders every page and preserves rotation', async () => {
    const source = await makePdf([101, 102, 103, 104], [0, 90, 180, 270]);
    const reordered = await reorderPdfPages(source, [4, 2, 1, 3]);
    expect(reordered).toBeInstanceOf(Uint8Array);
    expect(await widthsOf(reordered)).toEqual([104, 102, 101, 103]);
    expect((await summarize(reordered)).map((page) => page.rotation)).toEqual([
      270, 90, 0, 180,
    ]);
    expect(await widthsOf(await reorderPdfPages(source, [1, 2, 3, 4]))).toEqual([
      101, 102, 103, 104,
    ]);
  });

  it('rejects incomplete, duplicate, empty and out-of-range orders', async () => {
    const source = await makePdf([101, 102, 103]);
    await expectPdfError(reorderPdfPages(source, []), 'invalid-selection');
    await expectPdfError(reorderPdfPages(source, [1, 2]), 'invalid-selection');
    await expectPdfError(reorderPdfPages(source, [1, 1, 2]), 'invalid-selection');
    await expectPdfError(reorderPdfPages(source, [1, 2, 3, 4]), 'invalid-page');
    await expectPdfError(reorderPdfPages(source, [0, 1, 2]), 'invalid-page');
    await expectPdfError(reorderPdfPages(source, [1, 2.5, 3]), 'invalid-page');
  });
});

describe('deletePdfPages', () => {
  it('deletes selected pages and keeps the rest in order', async () => {
    const source = await makePdf([101, 102, 103, 104, 105], [0, 90, 180, 270, 0]);
    const deleted = await deletePdfPages(source, [2, 4]);
    expect(deleted).toBeInstanceOf(Uint8Array);
    expect(await widthsOf(deleted)).toEqual([101, 103, 105]);
    expect((await summarize(deleted)).map((page) => page.rotation)).toEqual([0, 180, 0]);
  });

  it('rejects deleting every page and invalid page lists', async () => {
    const source = await makePdf([101, 102]);
    await expectPdfError(deletePdfPages(source, [1, 2]), 'invalid-selection');
    await expectPdfError(deletePdfPages(source, []), 'invalid-selection');
    await expectPdfError(deletePdfPages(source, [1, 1]), 'invalid-selection');
    await expectPdfError(deletePdfPages(source, [3]), 'invalid-page');
    await expectPdfError(deletePdfPages(source, [0]), 'invalid-page');
    await expectPdfError(deletePdfPages(await makePdf([101]), [1]), 'invalid-selection');
  });
});

describe('rotatePdfPages', () => {
  it('rotates all pages by default and preserves page size', async () => {
    const source = await makePdf([101, 102, 103]);
    const rotated = await rotatePdfPages(source, 90);
    expect(rotated).toBeInstanceOf(Uint8Array);
    expect(await widthsOf(rotated)).toEqual([101, 102, 103]);
    expect((await summarize(rotated)).map((page) => page.rotation)).toEqual([90, 90, 90]);
    const by180 = await rotatePdfPages(source, 180);
    expect((await summarize(by180)).map((page) => page.rotation)).toEqual([180, 180, 180]);
    const by270 = await rotatePdfPages(source, 270);
    expect((await summarize(by270)).map((page) => page.rotation)).toEqual([270, 270, 270]);
  });

  it('rotates only selected pages and accumulates existing rotation', async () => {
    const source = await makePdf([101, 102, 103, 104], [90, 180, 270, 0]);
    const rotated = await rotatePdfPages(source, 90, [1, 3, 4]);
    expect((await summarize(rotated)).map((page) => page.rotation)).toEqual([
      180, 180, 0, 90,
    ]);
    const full = await rotatePdfPages(source, 270, [1]);
    expect((await summarize(full)).map((page) => page.rotation)).toEqual([0, 180, 270, 0]);
  });

  it('rejects invalid rotations and page lists', async () => {
    const source = await makePdf([101, 102]);
    for (const rotation of [0, 45, 360, -90, 450, Number.NaN]) {
      await expectPdfError(rotatePdfPages(source, rotation as 90), 'invalid-rotation');
    }
    await expectPdfError(rotatePdfPages(source, 90, []), 'invalid-selection');
    await expectPdfError(rotatePdfPages(source, 90, [1, 1]), 'invalid-selection');
    await expectPdfError(rotatePdfPages(source, 90, [3]), 'invalid-page');
    await expectPdfError(rotatePdfPages(source, 90, [0]), 'invalid-page');
  });

  it('does not mutate the input bytes', async () => {
    const source = await makePdf([101, 102], [90, 0]);
    const snapshot = source.slice();
    await rotatePdfPages(source, 180);
    expect(source).toEqual(snapshot);
  });
});
