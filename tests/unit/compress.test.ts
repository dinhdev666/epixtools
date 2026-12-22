import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import {
  MAX_FILE_BYTES,
  MAX_IMAGES,
  formatBytes,
  formatPercent,
  clampQuality,
  computeSavings,
  dedupeFilenames,
  isAcceptedImage,
  outputFilename,
  targetDimensions,
  validateIncomingFiles,
} from '@/lib/compress';
import {
  DEFAULT_COMPRESS_SETTINGS,
  ZIPPED_IMAGES_FILENAME,
  buildResultsZip,
  extensionForFormat,
  mimeTypeForFormat,
} from '@/lib/compress/core';

const file = (name: string, type: string, size: number) => ({ name, type, size });

describe('image validation', () => {
  it('accepts only JPEG, PNG, and WebP by MIME type', () => {
    expect(isAcceptedImage(file('a.jpg', 'image/jpeg', 10))).toBe(true);
    expect(isAcceptedImage(file('a.png', 'image/png', 10))).toBe(true);
    expect(isAcceptedImage(file('a.webp', 'image/webp', 10))).toBe(true);
    expect(isAcceptedImage(file('a.gif', 'image/gif', 10))).toBe(false);
    expect(isAcceptedImage(file('a.svg', 'image/svg+xml', 10))).toBe(false);
    expect(isAcceptedImage(file('a.pdf', 'application/pdf', 10))).toBe(false);
  });

  it('falls back to the extension only when the browser gives no MIME type', () => {
    expect(isAcceptedImage(file('photo.JPG', '', 10))).toBe(true);
    expect(isAcceptedImage(file('photo.webp', '', 10))).toBe(true);
    expect(isAcceptedImage(file('photo.bmp', '', 10))).toBe(false);
    expect(isAcceptedImage(file('photo.png', 'image/gif', 10))).toBe(false);
  });

  it('reports type, size, and per-batch limit reasons in priority order', () => {
    const existing = 18;
    const incoming = [
      file('ok1.jpg', 'image/jpeg', 100),
      file('ok2.png', 'image/png', 100),
      file('over-limit.webp', 'image/webp', 100),
      file('notes.txt', 'text/plain', 100),
      file('huge.jpg', 'image/jpeg', MAX_FILE_BYTES + 1),
      file('huge.txt', 'text/plain', MAX_FILE_BYTES + 1),
    ];
    const result = validateIncomingFiles(existing, incoming);
    expect(result.accepted.map((item) => item.name)).toEqual(['ok1.jpg', 'ok2.png']);
    expect(result.rejected.map((item) => [item.file.name, item.reason])).toEqual([
      ['over-limit.webp', 'limit'],
      ['notes.txt', 'type'],
      ['huge.jpg', 'size'],
      ['huge.txt', 'type'],
    ]);
  });

  it('allows files exactly at the size limit and exactly twenty total', () => {
    const incoming = Array.from({ length: 21 }, (_, index) =>
      file(`photo-${index + 1}.jpg`, 'image/jpeg', MAX_IMAGES > 0 ? MAX_FILE_BYTES : 0),
    );
    const result = validateIncomingFiles(0, incoming);
    expect(result.accepted).toHaveLength(MAX_IMAGES);
    expect(result.rejected).toEqual([{ file: incoming[20], reason: 'limit' }]);
  });

  it('rejects everything once the batch is already full', () => {
    const result = validateIncomingFiles(20, [file('extra.jpg', 'image/jpeg', 10)]);
    expect(result.accepted).toHaveLength(0);
    expect(result.rejected[0]?.reason).toBe('limit');
  });
});

describe('size and percent formatting', () => {
  it('formats readable binary file sizes', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1024 * 1024)).toBe('1 MB');
    expect(formatBytes(2_516_582)).toBe('2.4 MB');
    expect(formatBytes(100 * 1024)).toBe('100 KB');
  });

  it('respects locale number formatting', () => {
    expect(formatBytes(1536, 'de')).toBe('1,5 KB');
    expect(formatBytes(1536, 'vi')).toBe('1,5 KB');
    expect(formatPercent(0.72, 'en')).toBe('72%');
    expect(formatPercent(0.755, 'en')).toBe('76%');
  });

  it('calculates savings without reporting negative reductions', () => {
    expect(computeSavings(1000, 250)).toEqual({
      savedBytes: 750,
      savedRatio: 0.75,
      savedPercent: 75,
    });
    expect(computeSavings(1000, 1400)).toEqual({
      savedBytes: 0,
      savedRatio: 0,
      savedPercent: 0,
    });
    expect(computeSavings(0, 0)).toEqual({ savedBytes: 0, savedRatio: 0, savedPercent: 0 });
  });

  it('clamps quality to the supported range', () => {
    expect(clampQuality(10)).toBe(40);
    expect(clampQuality(100)).toBe(95);
    expect(clampQuality(80.6)).toBe(81);
    expect(clampQuality(Number.NaN)).toBe(DEFAULT_COMPRESS_SETTINGS.quality);
  });
});

describe('resize and output names', () => {
  it('scales down to the target width without changing aspect ratio', () => {
    expect(targetDimensions(4000, 3000, 1920)).toEqual({ width: 1920, height: 1440 });
    expect(targetDimensions(1000, 1500, 640)).toEqual({ width: 640, height: 960 });
    expect(targetDimensions(4000, 2000, 1280)).toEqual({ width: 1280, height: 640 });
  });

  it('never enlarges smaller images and never collapses a dimension to zero', () => {
    expect(targetDimensions(800, 600, 1920)).toEqual({ width: 800, height: 600 });
    expect(targetDimensions(3000, 2000, null)).toEqual({ width: 3000, height: 2000 });
    expect(targetDimensions(5000, 1, 640)).toEqual({ width: 640, height: 1 });
    expect(targetDimensions(300, 300, 1280)).toEqual({ width: 300, height: 300 });
  });

  it('maps formats to MIME types and extensions', () => {
    expect(mimeTypeForFormat('webp')).toBe('image/webp');
    expect(mimeTypeForFormat('jpeg')).toBe('image/jpeg');
    expect(mimeTypeForFormat('png')).toBe('image/png');
    expect(extensionForFormat('webp')).toBe('webp');
    expect(extensionForFormat('jpeg')).toBe('jpg');
    expect(extensionForFormat('png')).toBe('png');
  });

  it('replaces the extension and sanitizes path characters', () => {
    expect(outputFilename('Holiday.JPG', 'webp')).toBe('Holiday.webp');
    expect(outputFilename('photo.final.png', 'jpeg')).toBe('photo.final.jpg');
    expect(outputFilename('archive.tar.gz', 'webp')).toBe('archive.tar.webp');
    expect(outputFilename('team/photo\\one.jpeg', 'png')).toBe('team-photo-one.png');
    expect(outputFilename('  ', 'webp')).toBe('image.webp');
  });

  it('deduplicates converted names deterministically', () => {
    expect(dedupeFilenames(['a.webp', 'a.webp', 'a-2.webp', 'b.png'])).toEqual([
      'a.webp',
      'a-2.webp',
      'a-2-2.webp',
      'b.png',
    ]);
    expect(dedupeFilenames(['x.webp', 'x-2.webp', 'x.webp'])).toEqual([
      'x.webp',
      'x-2.webp',
      'x-3.webp',
    ]);
  });
});

describe('ZIP archive', () => {
  it('stores each finished image under its deduplicated filename', async () => {
    const first = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/webp' });
    const second = new Blob([new Uint8Array([5, 6, 7])], { type: 'image/webp' });
    const zip = await buildResultsZip([
      { filename: 'photo.webp', blob: first },
      { filename: 'photo.webp', blob: second },
    ]);
    expect(zip.type).toBe('application/zip');
    expect(ZIPPED_IMAGES_FILENAME).toBe('epixtools-compressed-images.zip');
    const bytes = new Uint8Array(await zip.arrayBuffer());
    const entries = unzipSync(bytes);
    expect(Object.keys(entries).sort()).toEqual(['photo-2.webp', 'photo.webp']);
    expect([...entries['photo.webp']!]).toEqual([1, 2, 3, 4]);
    expect([...entries['photo-2.webp']!]).toEqual([5, 6, 7]);
  });

  it('rejects an empty archive', async () => {
    await expect(buildResultsZip([])).rejects.toThrow(/empty/i);
  });
});
