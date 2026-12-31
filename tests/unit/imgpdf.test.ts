import { describe, expect, it } from 'vitest';
import {
  PDF_DEFAULT_OPTIONS,
  PDF_PAGE_DIMENSIONS,
  PdfError,
  buildPdf,
  buildPdfFromFiles,
  fitEmbedSize,
  fitImageInPage,
  normalizePdfOptions,
  pdfFilename,
  resolvePageDimensions,
  validatePdfImages,
} from '@/lib/imgpdf/imgpdf';
import type { PdfImagePage } from '@/lib/imgpdf/imgpdf';

function fakeFile(name: string, type: string, size = 64): File {
  return { name, type, size } as File;
}

function fakeJpeg(length = 16, seed = 1): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(Math.max(4, length));
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes[2] = 0xff;
  bytes[3] = 0xe0;
  for (let index = 4; index < bytes.length; index += 1) bytes[index] = (index + seed) & 0xff;
  return bytes;
}

function latin1(bytes: Uint8Array): string {
  let out = '';
  for (let index = 0; index < bytes.length; index += 1) out += String.fromCharCode(bytes[index]!);
  return out;
}

function countOccurrences(haystack: string, needle: string): number {
  let count = 0;
  let position = haystack.indexOf(needle);
  while (position >= 0) {
    count += 1;
    position = haystack.indexOf(needle, position + needle.length);
  }
  return count;
}

describe('pdf options and page geometry', () => {
  it('normalizes options into safe bounds', () => {
    expect(normalizePdfOptions({ pageSize: 'letter', orientation: 'landscape', marginMm: 999 })).toEqual({
      pageSize: 'letter',
      orientation: 'landscape',
      marginMm: 40,
    });
    expect(normalizePdfOptions({ marginMm: -3 })).toEqual({
      pageSize: 'a4',
      orientation: 'auto',
      marginMm: 0,
    });
    expect(normalizePdfOptions({ pageSize: 'tabloid' as 'a4', marginMm: Number.NaN })).toEqual(
      PDF_DEFAULT_OPTIONS,
    );
    expect(normalizePdfOptions()).toEqual(PDF_DEFAULT_OPTIONS);
  });

  it('resolves A4 and Letter dimensions with orientation', () => {
    expect(resolvePageDimensions('a4', 'portrait', 100, 500)).toEqual({
      width: PDF_PAGE_DIMENSIONS.a4.width,
      height: PDF_PAGE_DIMENSIONS.a4.height,
    });
    expect(resolvePageDimensions('a4', 'landscape', 100, 500)).toEqual({
      width: PDF_PAGE_DIMENSIONS.a4.height,
      height: PDF_PAGE_DIMENSIONS.a4.width,
    });
    expect(resolvePageDimensions('letter', 'auto', 1200, 600)).toEqual({ width: 792, height: 612 });
    expect(resolvePageDimensions('letter', 'auto', 600, 1200)).toEqual({ width: 612, height: 792 });
    expect(resolvePageDimensions('letter', 'portrait', 1200, 600)).toEqual({ width: 612, height: 792 });
  });

  it('fits images inside margins while keeping aspect and centering', () => {
    const rect = fitImageInPage(1000, 500, 595.28, 841.89, 10);
    const margin = 10 * (72 / 25.4);
    expect(rect.width).toBeCloseTo(595.28 - margin * 2, 5);
    expect(rect.height).toBeCloseTo((595.28 - margin * 2) / 2, 5);
    expect(rect.x).toBeCloseTo(margin, 5);
    expect(rect.y).toBeCloseTo((841.89 - rect.height) / 2, 5);
    expect(rect.x).toBeGreaterThanOrEqual(margin - 1e-9);
    expect(rect.x + rect.width).toBeLessThanOrEqual(595.28 - margin + 1e-9);

    const tall = fitImageInPage(500, 1000, 595.28, 841.89, 0);
    expect(tall.height).toBeCloseTo(841.89, 5);
    expect(tall.width).toBeCloseTo(420.945, 3);
    expect(tall.y).toBeCloseTo(0, 5);

    const greedy = fitImageInPage(100, 100, 595.28, 841.89, 40);
    expect(greedy.x).toBeGreaterThanOrEqual(0);
    expect(greedy.y).toBeGreaterThanOrEqual(0);
    expect(greedy.width).toBeLessThanOrEqual(595.28);
  });

  it('caps embedded JPEG dimensions without upscaling', () => {
    expect(fitEmbedSize(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitEmbedSize(8000, 4000)).toEqual({ width: 4096, height: 2048 });
    expect(fitEmbedSize(1000, 8000)).toEqual({ width: 512, height: 4096 });
    expect(fitEmbedSize(3000, 1500, 1000)).toEqual({ width: 1000, height: 500 });
  });

  it('sanitizes the output file name', () => {
    expect(pdfFilename('holiday photo.png')).toBe('holiday photo.pdf');
    expect(pdfFilename('   ')).toBe('image.pdf');
    expect(pdfFilename('../a/b.jpeg')).toBe('..-a-b.pdf');
  });
});

describe('pdf image validation', () => {
  it('rejects wrong counts, malformed JPEG bytes and bad dimensions', () => {
    expect(() => validatePdfImages([])).toThrow(PdfError);
    expect(() =>
      validatePdfImages(
        Array.from({ length: 21 }, () => ({ jpeg: fakeJpeg(), width: 10, height: 10 })),
      ),
    ).toThrow(PdfError);
    expect(() =>
      validatePdfImages([{ jpeg: new Uint8Array([1, 2, 3, 4]), width: 10, height: 10 }]),
    ).toThrow(PdfError);
    expect(() => validatePdfImages([{ jpeg: fakeJpeg(), width: 0, height: 10 }])).toThrow(PdfError);
    expect(() =>
      validatePdfImages([{ jpeg: fakeJpeg(), width: 10.5, height: 10 }]),
    ).toThrow(PdfError);
    expect(() => validatePdfImages([{ jpeg: fakeJpeg(), width: 10, height: 10 }])).not.toThrow();
  });
});

describe('buildPdf', () => {
  const pages: PdfImagePage[] = [
    { jpeg: fakeJpeg(40, 1), width: 800, height: 600 },
    { jpeg: fakeJpeg(60, 2), width: 600, height: 1200 },
    { jpeg: fakeJpeg(32, 3), width: 400, height: 400 },
  ];

  it('writes a PDF header, page tree and DCTDecode image streams', () => {
    const bytes = buildPdf(pages, { pageSize: 'a4', orientation: 'auto', marginMm: 10 });
    const text = latin1(bytes);
    expect(text.startsWith('%PDF-1.4\n')).toBe(true);
    expect(bytes[0]).toBe(0x25);
    expect(text).toContain('/Type /Catalog /Pages 2 0 R');
    expect(text).toContain('/Type /Pages /Count 3 /Kids [3 0 R 6 0 R 9 0 R]');
    expect(countOccurrences(text, '/Type /Page ')).toBe(3);
    expect(countOccurrences(text, '/Filter /DCTDecode')).toBe(3);
    expect(text).toContain('/MediaBox [0 0 595.28 841.89]');
    expect(text).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(text).toContain('/Width 800 /Height 600');
    expect(text).toContain('/Width 600 /Height 1200');
    expect(text.endsWith('%%EOF\n')).toBe(true);
    expect(text).toContain('trailer\n<< /Size 12 /Root 1 0 R >>');
  });

  it('embeds the exact JPEG bytes and correct stream lengths', () => {
    const bytes = buildPdf(pages);
    const text = latin1(bytes);
    for (const page of pages) {
      expect(text).toContain(`/Length ${page.jpeg.length} >>\nstream\n`);
    }
    for (const page of pages) {
      const start = bytes.indexOf(page.jpeg[0]!);
      expect(start).toBeGreaterThan(0);
      let found = false;
      for (let index = 0; index <= bytes.length - page.jpeg.length; index += 1) {
        let matches = true;
        for (let offset = 0; offset < page.jpeg.length; offset += 1) {
          if (bytes[index + offset] !== page.jpeg[offset]) {
            matches = false;
            break;
          }
        }
        if (matches) {
          found = true;
          break;
        }
      }
      expect(found).toBe(true);
    }
  });

  it('writes a valid xref table and trailer', () => {
    const bytes = buildPdf(pages);
    const text = latin1(bytes);
    const startxrefMatch = /startxref\n(\d+)\n%%EOF\n$/.exec(text);
    expect(startxrefMatch).not.toBeNull();
    const xrefOffset = Number(startxrefMatch![1]);
    expect(text.slice(xrefOffset, xrefOffset + 5)).toBe('xref\n');
    const header = /^xref\n0 (\d+)\n/.exec(text.slice(xrefOffset));
    expect(header).not.toBeNull();
    const xrefSize = Number(header![1]);
    expect(xrefSize).toBe(1 + 2 + pages.length * 3);

    let cursor = xrefOffset + header![0].length;
    const freeEntry = text.slice(cursor, cursor + 20);
    expect(freeEntry).toBe('0000000000 65535 f \n');
    cursor += 20;
    for (let id = 1; id < xrefSize; id += 1) {
      const entry = text.slice(cursor, cursor + 20);
      expect(entry).toMatch(/^\d{10} 00000 n \n$/);
      const entryOffset = Number(entry.slice(0, 10));
      expect(text.slice(entryOffset, entryOffset + `${id} 0 obj\n`.length)).toBe(`${id} 0 obj\n`);
      cursor += 20;
    }
    expect(text.slice(cursor).startsWith('trailer\n')).toBe(true);
    expect(text).toContain(`/Size ${xrefSize} /Root 1 0 R`);
  });

  it('stays valid for a single page and for mixed orientations', () => {
    const single = buildPdf([{ jpeg: fakeJpeg(), width: 100, height: 200 }], {
      pageSize: 'letter',
      orientation: 'auto',
    });
    const singleText = latin1(single);
    expect(singleText).toContain('/Count 1');
    expect(singleText).toContain('/MediaBox [0 0 612 792]');
    expect(singleText).toContain('/Size 6 /Root 1 0 R');

    const mixed = latin1(buildPdf(pages, { orientation: 'auto' }));
    expect(mixed).toContain('/MediaBox [0 0 841.89 595.28]');
    expect(mixed).toContain('/MediaBox [0 0 595.28 841.89]');
  });

  it('rejects invalid pages', () => {
    expect(() => buildPdf([])).toThrow(PdfError);
    expect(() =>
      buildPdf([{ jpeg: new Uint8Array(8), width: 10, height: 10 }]),
    ).toThrow(PdfError);
  });
});

describe('buildPdfFromFiles validation', () => {
  it('validates image count, type and size before decoding', async () => {
    await expect(buildPdfFromFiles([])).rejects.toMatchObject({ code: 'count' });
    await expect(
      buildPdfFromFiles(Array.from({ length: 21 }, (_, i) => fakeFile(`${i}.png`, 'image/png'))),
    ).rejects.toMatchObject({ code: 'count' });
    await expect(buildPdfFromFiles([fakeFile('a.gif', 'image/gif')])).rejects.toMatchObject({
      code: 'type',
    });
    await expect(
      buildPdfFromFiles([fakeFile('a.png', 'image/png', 26 * 1024 * 1024)]),
    ).rejects.toMatchObject({ code: 'size' });
  });
});
