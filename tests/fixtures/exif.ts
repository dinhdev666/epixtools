/** Test-only JPEG/TIFF builders for EXIF parser and browser tests. */
export type Endian = 'II' | 'MM';

export interface TestEntry {
  tag: number;
  type: number;
  count: number;
  data: Uint8Array;
}

export const EXIF_TYPES = {
  BYTE: 1,
  ASCII: 2,
  SHORT: 3,
  LONG: 4,
  RATIONAL: 5,
  UNDEFINED: 7,
  SLONG: 9,
  SRATIONAL: 10,
} as const;

function writeU16(view: DataView, offset: number, value: number, endian: Endian): void {
  view.setUint16(offset, value, endian === 'II');
}

function writeU32(view: DataView, offset: number, value: number, endian: Endian): void {
  view.setUint32(offset, value >>> 0, endian === 'II');
}

function bytesFromNumbers(values: readonly number[]): Uint8Array {
  return Uint8Array.from(values, (value) => value & 0xff);
}

export function asciiEntry(tag: number, text: string): TestEntry {
  const data = Uint8Array.from([...text].map((char) => char.charCodeAt(0) & 0xff));
  return { tag, type: EXIF_TYPES.ASCII, count: data.length + 1, data: Uint8Array.from([...data, 0]) };
}

export function shortEntry(tag: number, values: readonly number[], endian: Endian): TestEntry {
  const data = new Uint8Array(values.length * 2);
  const view = new DataView(data.buffer);
  values.forEach((value, index) => writeU16(view, index * 2, value, endian));
  return { tag, type: EXIF_TYPES.SHORT, count: values.length, data };
}

export function longEntry(tag: number, values: readonly number[], endian: Endian): TestEntry {
  const data = new Uint8Array(values.length * 4);
  const view = new DataView(data.buffer);
  values.forEach((value, index) => writeU32(view, index * 4, value, endian));
  return { tag, type: EXIF_TYPES.LONG, count: values.length, data };
}

export function rationalEntry(
  tag: number,
  pairs: ReadonlyArray<readonly [number, number]>,
  endian: Endian,
  signed = false,
): TestEntry {
  const data = new Uint8Array(pairs.length * 8);
  const view = new DataView(data.buffer);
  pairs.forEach(([numerator, denominator], index) => {
    const offset = index * 8;
    if (signed) {
      view.setInt32(offset, numerator, endian === 'II');
      view.setInt32(offset + 4, denominator, endian === 'II');
    } else {
      writeU32(view, offset, numerator, endian);
      writeU32(view, offset + 4, denominator, endian);
    }
  });
  return {
    tag,
    type: signed ? EXIF_TYPES.SRATIONAL : EXIF_TYPES.RATIONAL,
    count: pairs.length,
    data,
  };
}

export function rawEntry(tag: number, type: number, count: number, data: readonly number[]): TestEntry {
  return { tag, type, count, data: bytesFromNumbers(data) };
}

/**
 * Build a TIFF stream with IFD0, optional Exif and GPS sub-IFDs, and automatic
 * pointer entries. Extra data is placed after all directory blocks.
 */
export function buildTiff(
  endian: Endian,
  ifd0: readonly TestEntry[],
  exif: readonly TestEntry[] = [],
  gps: readonly TestEntry[] = [],
): Uint8Array {
  const hasExif = exif.length > 0;
  const hasGps = gps.length > 0;
  const rootCount = ifd0.length + (hasExif ? 1 : 0) + (hasGps ? 1 : 0);
  const rootSize = 2 + rootCount * 12 + 4;
  const exifOffset = hasExif ? 8 + rootSize : 0;
  const exifSize = hasExif ? 2 + exif.length * 12 + 4 : 0;
  const gpsOffset = hasGps ? 8 + rootSize + exifSize : 0;
  const gpsSize = hasGps ? 2 + gps.length * 12 + 4 : 0;
  let extraCursor = 8 + rootSize + exifSize + gpsSize;

  const pointer = (tag: number, target: number): TestEntry => ({
    tag,
    type: EXIF_TYPES.LONG,
    count: 1,
    data: Uint8Array.from([
      ...new Uint8Array(
        (() => {
          const buffer = new Uint8Array(4);
          writeU32(new DataView(buffer.buffer), 0, target, endian);
          return buffer;
        })(),
      ),
    ]),
  });
  const root = [...ifd0];
  if (hasExif) root.push(pointer(0x8769, exifOffset));
  if (hasGps) root.push(pointer(0x8825, gpsOffset));

  const dataOffsets = new Map<TestEntry, number>();
  for (const entry of [...root, ...exif, ...gps]) {
    if (entry.data.length <= 4) continue;
    if (extraCursor % 2 !== 0) extraCursor += 1;
    dataOffsets.set(entry, extraCursor);
    extraCursor += entry.data.length;
  }

  const tiff = new Uint8Array(extraCursor);
  const view = new DataView(tiff.buffer);
  tiff[0] = endian === 'II' ? 0x49 : 0x4d;
  tiff[1] = endian === 'II' ? 0x49 : 0x4d;
  writeU16(view, 2, 42, endian);
  writeU32(view, 4, 8, endian);

  const writeIfd = (offset: number, entries: readonly TestEntry[]) => {
    writeU16(view, offset, entries.length, endian);
    entries.forEach((entry, index) => {
      const entryOffset = offset + 2 + index * 12;
      writeU16(view, entryOffset, entry.tag, endian);
      writeU16(view, entryOffset + 2, entry.type, endian);
      writeU32(view, entryOffset + 4, entry.count, endian);
      if (entry.data.length <= 4) {
        tiff.set(entry.data, entryOffset + 8);
      } else {
        const dataOffset = dataOffsets.get(entry)!;
        writeU32(view, entryOffset + 8, dataOffset, endian);
        tiff.set(entry.data, dataOffset);
      }
    });
    writeU32(view, offset + 2 + entries.length * 12, 0, endian);
  };

  writeIfd(8, root);
  if (hasExif) writeIfd(exifOffset, exif);
  if (hasGps) writeIfd(gpsOffset, gps);
  return tiff;
}

export function sampleExifTiff(endian: Endian = 'II'): Uint8Array {
  const ifd0 = [
    asciiEntry(0x010f, 'Acme'),
    asciiEntry(0x0110, 'X100'),
    asciiEntry(0x0131, 'Photo Editor 1.2'),
    asciiEntry(0x0132, '2026:12:25 08:30:00'),
  ];
  const exif = [
    rationalEntry(0x829a, [[1, 250]], endian),
    rationalEntry(0x829d, [[28, 10]], endian),
    shortEntry(0x8827, [400], endian),
    asciiEntry(0x9003, '2026:12:24 18:45:30'),
    rationalEntry(0x920a, [[500, 10]], endian),
    asciiEntry(0xa434, 'Acme 50mm f/2.8'),
  ];
  const gps = [
    asciiEntry(0x0001, 'N'),
    rationalEntry(0x0002, [[37, 1], [46, 1], [2994, 100]], endian),
    asciiEntry(0x0003, 'W'),
    rationalEntry(0x0004, [[122, 1], [25, 1], [984, 100]], endian),
  ];
  return buildTiff(endian, ifd0, exif, gps);
}

export function buildApp1Segment(tiff: Uint8Array): Uint8Array {
  const header = [0x45, 0x78, 0x69, 0x66, 0x00, 0x00];
  const length = tiff.length + header.length + 2;
  return Uint8Array.from([
    0xff,
    0xe1,
    (length >> 8) & 0xff,
    length & 0xff,
    ...header,
    ...tiff,
  ]);
}

export function buildExifJpeg(tiff: Uint8Array): Uint8Array {
  return Uint8Array.from([0xff, 0xd8, ...buildApp1Segment(tiff), 0xff, 0xd9]);
}

/** Insert an APP1 EXIF segment immediately after a real JPEG's SOI marker. */
export function injectExifSegment(jpeg: Uint8Array, tiff: Uint8Array): Uint8Array {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('Expected JPEG SOI');
  return Uint8Array.from([jpeg[0], jpeg[1], ...buildApp1Segment(tiff), ...jpeg.subarray(2)]);
}
