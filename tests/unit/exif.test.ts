import { describe, expect, it } from 'vitest';
import { parseExif, readExifFields } from '@/lib/exif/exif';
import { STRIP_QUALITY, StripError, stripImageMetadata, stripMetadataFilename } from '@/lib/exif/strip';
import { MAX_RASTER_BYTES } from '@/lib/image/io';
import {
  EXIF_TYPES,
  asciiEntry,
  buildExifJpeg,
  buildTiff,
  rationalEntry,
  rawEntry,
  sampleExifTiff,
  shortEntry,
} from '../fixtures/exif';

const EMPTY = { tagCount: 0 };

describe('EXIF parsing', () => {
  it('reads camera, lens, capture settings and GPS from little-endian EXIF', () => {
    const jpeg = buildExifJpeg(sampleExifTiff('II'));
    const metadata = parseExif(jpeg);
    expect(metadata).toMatchObject({
      camera: 'Acme X100',
      lens: 'Acme 50mm f/2.8',
      dateTaken: '2026-12-24 18:45:30',
      exposure: '1/250 s',
      aperture: 'f/2.8',
      iso: '400',
      focalLength: '50 mm',
      software: 'Photo Editor 1.2',
    });
    expect(metadata.gps?.latitude).toBeCloseTo(37.774983, 5);
    expect(metadata.gps?.longitude).toBeCloseTo(-122.4194, 5);
    expect(metadata.tagCount).toBeGreaterThan(0);
    expect(readExifFields(jpeg)).toEqual([
      { id: 'camera', value: 'Acme X100' },
      { id: 'lens', value: 'Acme 50mm f/2.8' },
      { id: 'dateTaken', value: '2026-12-24 18:45:30' },
      { id: 'exposure', value: '1/250 s' },
      { id: 'aperture', value: 'f/2.8' },
      { id: 'iso', value: '400' },
      { id: 'focalLength', value: '50 mm' },
      { id: 'software', value: 'Photo Editor 1.2' },
      { id: 'gps', value: '37.774983° N, 122.419400° W' },
    ]);
  });

  it('parses the same fields from big-endian TIFF data', () => {
    const metadata = parseExif(buildExifJpeg(sampleExifTiff('MM')));
    expect(metadata).toMatchObject({
      camera: 'Acme X100',
      exposure: '1/250 s',
      aperture: 'f/2.8',
      iso: '400',
      focalLength: '50 mm',
    });
    expect(metadata.gps?.latitude).toBeCloseTo(37.774983, 5);
    expect(metadata.gps?.longitude).toBeCloseTo(-122.4194, 5);
  });

  it('combines make and model without duplicating the brand and falls back for dates', () => {
    const tiff = buildTiff(
      'II',
      [
        asciiEntry(0x010f, 'Canon'),
        asciiEntry(0x0110, 'Canon EOS R5'),
        asciiEntry(0x0132, '2026:01:02 03:04:05'),
      ],
      [asciiEntry(0x9004, '2026:02:03 04:05:06')],
    );
    expect(parseExif(buildExifJpeg(tiff))).toMatchObject({
      camera: 'Canon EOS R5',
      dateTaken: '2026-02-03 04:05:06',
    });
    const fallback = buildTiff('MM', [asciiEntry(0x0132, '2025:11:10 09:08:07')]);
    expect(parseExif(buildExifJpeg(fallback)).dateTaken).toBe('2025-11-10 09:08:07');
  });

  it('formats exposure, aperture, focal length and ISO variants', () => {
    const exif = [
      rationalEntry(0x829a, [[10, 4]], 'II'),
      rationalEntry(0x829d, [[4, 1]], 'II'),
      shortEntry(0x8827, [800], 'II'),
      rationalEntry(0x920a, [[35, 1]], 'II'),
    ];
    expect(parseExif(buildExifJpeg(buildTiff('II', [], exif)))).toMatchObject({
      exposure: '2.5 s',
      aperture: 'f/4',
      iso: '800',
      focalLength: '35 mm',
    });
    const whole = [rationalEntry(0x829a, [[1, 1]], 'II'), rationalEntry(0x829a, [[3, 1]], 'II')];
    expect(parseExif(buildExifJpeg(buildTiff('II', [], [whole[0]!]))).exposure).toBe('1 s');
    expect(parseExif(buildExifJpeg(buildTiff('II', [], [whole[1]!]))).exposure).toBe('3 s');
    const fractionalSecond = rationalEntry(0x829a, [[3, 10]], 'II');
    expect(parseExif(buildExifJpeg(buildTiff('II', [], [fractionalSecond]))).exposure).toBe(
      '0.3 s',
    );
  });

  it('omits zero-denominator or otherwise unusable values without losing other fields', () => {
    const exif = [
      rationalEntry(0x829a, [[1, 0]], 'II'),
      rationalEntry(0x829d, [[28, 0]], 'II'),
      rationalEntry(0x920a, [[0, 0]], 'II'),
      shortEntry(0x8827, [0], 'II'),
      asciiEntry(0xa434, 'Good Lens'),
    ];
    const metadata = parseExif(buildExifJpeg(buildTiff('II', [], exif)));
    expect(metadata.lens).toBe('Good Lens');
    expect(metadata.exposure).toBeUndefined();
    expect(metadata.aperture).toBeUndefined();
    expect(metadata.focalLength).toBeUndefined();
    expect(metadata.iso).toBeUndefined();
    expect(metadata.gps).toBeUndefined();
  });

  it('handles southern and eastern GPS hemispheres', () => {
    const gps = [
      asciiEntry(0x0001, 'S'),
      rationalEntry(0x0002, [[33, 1], [52, 1], [0, 1]], 'II'),
      asciiEntry(0x0003, 'E'),
      rationalEntry(0x0004, [[151, 1], [12, 1], [0, 1]], 'II'),
    ];
    const metadata = parseExif(buildExifJpeg(buildTiff('II', [], [], gps)));
    expect(metadata.gps?.latitude).toBeCloseTo(-33.866667, 5);
    expect(metadata.gps?.longitude).toBeCloseTo(151.2, 5);
    expect(readExifFields(buildExifJpeg(buildTiff('II', [], [], gps)))).toEqual([
      { id: 'gps', value: '33.866667° S, 151.200000° E' },
    ]);
  });

  it('rejects invalid GPS references, ranges, minute values, and denominators', () => {
    const validLat = rationalEntry(0x0002, [[37, 1], [46, 1], [0, 1]], 'II');
    const validLon = rationalEntry(0x0004, [[122, 1], [25, 1], [0, 1]], 'II');
    const variants = [
      [asciiEntry(0x0001, 'X'), validLat, asciiEntry(0x0003, 'W'), validLon],
      [asciiEntry(0x0001, 'N'), rationalEntry(0x0002, [[91, 1], [0, 1], [0, 1]], 'II'), asciiEntry(0x0003, 'W'), validLon],
      [asciiEntry(0x0001, 'N'), validLat, asciiEntry(0x0003, 'W'), rationalEntry(0x0004, [[181, 1], [0, 1], [0, 1]], 'II')],
      [asciiEntry(0x0001, 'N'), rationalEntry(0x0002, [[37, 1], [60, 1], [0, 1]], 'II'), asciiEntry(0x0003, 'W'), validLon],
      [asciiEntry(0x0001, 'N'), validLat, asciiEntry(0x0003, 'W')],
      [asciiEntry(0x0001, 'N'), rationalEntry(0x0002, [[37, 1], [46, 0], [0, 1]], 'II'), asciiEntry(0x0003, 'W'), validLon],
    ];
    for (const gps of variants) {
      expect(parseExif(buildExifJpeg(buildTiff('II', [], [], gps))).gps).toBeUndefined();
    }
  });

  it('returns empty metadata for non-JPEG, no-EXIF, and wrong-header inputs', () => {
    const pngSignature = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const noExif = Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]);
    const wrongHeader = Uint8Array.from([0xff, 0xd8, 0xff, 0xe1, 0x00, 0x10, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0, 0, 0, 0, 0, 0]);
    const badMagic = sampleExifTiff('II');
    badMagic[2] = 43;
    for (const input of [new Uint8Array(), pngSignature, noExif, wrongHeader, buildExifJpeg(badMagic)]) {
      expect(parseExif(input)).toEqual(EMPTY);
      expect(readExifFields(input)).toEqual([]);
    }
  });

  it('contains malformed IFD counts, bad offsets, unsupported types, and cyclic pointers', () => {
    const hugeCount = sampleExifTiff('II');
    hugeCount[8] = 0xff;
    hugeCount[9] = 0xff;
    expect(parseExif(buildExifJpeg(hugeCount))).toEqual(EMPTY);

    const badValue = buildTiff('II', [
      rawEntry(0x010f, EXIF_TYPES.ASCII, 100, [65, 66, 0]),
      rawEntry(0x0131, 99, 1, [65, 0, 0, 0]),
      asciiEntry(0x0110, 'Safe Model'),
    ]);
    expect(parseExif(buildExifJpeg(badValue))).toMatchObject({ camera: 'Safe Model' });

    const badPointer = buildTiff('II', [
      asciiEntry(0x010f, 'Keep'),
      rawEntry(0x8769, EXIF_TYPES.LONG, 1, [0xff, 0xff, 0x00, 0x00]),
      rawEntry(0x8825, EXIF_TYPES.LONG, 1, [0xfe, 0xff, 0x00, 0x00]),
    ]);
    expect(parseExif(buildExifJpeg(badPointer)).camera).toBe('Keep');

    const cyclic = buildTiff('II', [
      asciiEntry(0x010f, 'Cycle Safe'),
      rawEntry(0x8769, EXIF_TYPES.LONG, 1, [8, 0, 0, 0]),
      rawEntry(0x8825, EXIF_TYPES.LONG, 1, [8, 0, 0, 0]),
    ]);
    expect(parseExif(buildExifJpeg(cyclic)).camera).toBe('Cycle Safe');

    const badRootOffset = sampleExifTiff('II');
    badRootOffset[4] = 0xff;
    badRootOffset[5] = 0xff;
    badRootOffset[6] = 0xff;
    badRootOffset[7] = 0x7f;
    expect(parseExif(buildExifJpeg(badRootOffset))).toEqual(EMPTY);
  });

  it('never throws for truncated prefixes or malformed JPEG marker lengths', () => {
    const jpeg = buildExifJpeg(sampleExifTiff('II'));
    for (let length = 0; length <= jpeg.length; length += 1) {
      expect(() => parseExif(jpeg.slice(0, length))).not.toThrow();
    }
    const malformed = [
      [0xff, 0xd8, 0xff],
      [0xff, 0xd8, 0xff, 0xe1, 0xff, 0xff],
      [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x01],
      [0xff, 0xd8, 0xff, 0xe1, 0x00, 0x08, 0x45, 0x78],
      [0xff, 0xd8, 0x00, 0x00],
      [0xff, 0xd8, 0xff, 0xff, 0xff, 0xe1, 0x00, 0x02],
    ];
    for (const bytes of malformed) {
      expect(() => parseExif(Uint8Array.from(bytes))).not.toThrow();
    }
  });
});

describe('metadata stripping contract', () => {
  it('builds safe clean-copy filenames in the source format', () => {
    expect(stripMetadataFilename('photo.jpg', 'jpeg')).toBe('photo-no-exif.jpg');
    expect(stripMetadataFilename('folder/sub\\photo.PNG', 'png')).toBe('folder-sub-photo-no-exif.png');
    expect(stripMetadataFilename('bad\u0000name.webp', 'webp')).toBe('badname-no-exif.webp');
    expect(stripMetadataFilename('', 'jpeg')).toBe('image-no-exif.jpg');
    expect(STRIP_QUALITY).toBe(92);
  });

  it('rejects invalid inputs and maps decode failures to StripError', async () => {
    const fake = (name: string, type: string, size = 32) => ({ name, type, size }) as File;
    for (const [file, code] of [
      [fake('x.gif', 'image/gif'), 'type'],
      [fake('x.jpg', 'image/jpeg', MAX_RASTER_BYTES + 1), 'size'],
      [fake('broken.png', 'image/png'), 'decode'],
    ] as const) {
      await expect(stripImageMetadata(file)).rejects.toMatchObject({ name: 'StripError', code });
    }
    await expect(stripImageMetadata(fake('broken.png', 'image/png'))).rejects.toBeInstanceOf(StripError);
  });
});
