export type ExifFieldId =
  | 'camera'
  | 'lens'
  | 'dateTaken'
  | 'exposure'
  | 'aperture'
  | 'iso'
  | 'focalLength'
  | 'software'
  | 'gps';

export interface ExifGps {
  latitude: number;
  longitude: number;
}

export interface ExifMetadata {
  camera?: string;
  lens?: string;
  dateTaken?: string;
  exposure?: string;
  aperture?: string;
  iso?: string;
  focalLength?: string;
  software?: string;
  gps?: ExifGps;
  /** Number of directory entries covered by the parsed EXIF structure. */
  tagCount: number;
}

export interface ExifField {
  id: ExifFieldId;
  value: string;
}

interface ExifBlock {
  start: number;
  end: number;
}

type DecodedEntry =
  | { kind: 'ascii'; text: string }
  | { kind: 'numbers'; values: number[]; fractions?: Array<[number, number]> };

const MAX_IFD_ENTRIES = 512;
const MAX_VALUE_BYTES = 4096;
const TYPE_SIZES: Record<number, number> = {
  1: 1,
  2: 1,
  3: 2,
  4: 4,
  5: 8,
  7: 1,
  9: 4,
  10: 8,
};

/** Walk JPEG markers up to SOS/EOI and return the first APP1 EXIF TIFF range. */
function findExifBlock(bytes: Uint8Array): ExifBlock | null {
  const length = bytes.length;
  if (length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let position = 2;
  while (position + 1 < length) {
    if (bytes[position] !== 0xff) return null;
    while (position < length && bytes[position] === 0xff) position += 1;
    if (position >= length) return null;
    const marker = bytes[position]!;
    position += 1;
    if (marker === 0xd9 || marker === 0xda) return null;
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
    if (position + 2 > length) return null;
    const segmentLength = (bytes[position]! << 8) | bytes[position + 1]!;
    if (segmentLength < 2 || position + segmentLength > length) return null;
    const payloadStart = position + 2;
    const payloadEnd = position + segmentLength;
    if (
      marker === 0xe1 &&
      payloadEnd - payloadStart >= 6 &&
      bytes[payloadStart] === 0x45 &&
      bytes[payloadStart + 1] === 0x78 &&
      bytes[payloadStart + 2] === 0x69 &&
      bytes[payloadStart + 3] === 0x66 &&
      bytes[payloadStart + 4] === 0x00 &&
      bytes[payloadStart + 5] === 0x00
    ) {
      return { start: payloadStart + 6, end: payloadEnd };
    }
    position = payloadEnd;
  }
  return null;
}

function formatDecimal(value: number, maxFractionDigits: number): string {
  const rounded = Number(value.toFixed(maxFractionDigits));
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function normalizeDate(raw: string): string {
  const match = /^(\d{4}):(\d{2}):(\d{2})[ T](\d{2}:\d{2}:\d{2})/.exec(raw.trim());
  if (!match) return raw.trim();
  return `${match[1]}-${match[2]}-${match[3]} ${match[4]}`;
}

function gpsDegrees(
  values: number[] | undefined,
  reference: string | undefined,
  positive: string,
  negative: string,
  maximum: number,
): number | null {
  const direction = reference?.trim().toUpperCase();
  if (direction !== positive && direction !== negative) return null;
  if (!values || values.length < 3) return null;
  const [degrees, minutes, seconds] = values as [number, number, number, ...number[]];
  if (![degrees, minutes, seconds].every(Number.isFinite)) return null;
  if (degrees < 0 || minutes < 0 || seconds < 0) return null;
  if (minutes >= 60 || seconds >= 60 || degrees > maximum) return null;
  const absolute = degrees + minutes / 60 + seconds / 3600;
  if (!Number.isFinite(absolute) || absolute > maximum) return null;
  const signed = direction === negative ? -absolute : absolute;
  const rounded = Math.round(signed * 1_000_000) / 1_000_000;
  return Object.is(rounded, -0) ? -0 : rounded;
}

/**
 * Parse camera, exposure, software, and GPS fields from a JPEG's first APP1
 * EXIF block. Every offset and count is bounds-checked; malformed input yields
 * empty metadata rather than throwing.
 */
export function parseExif(bytes: Uint8Array): ExifMetadata {
  const empty: ExifMetadata = { tagCount: 0 };
  const block = findExifBlock(bytes);
  if (!block) return empty;
  const length = block.end - block.start;
  if (length < 8) return empty;
  const view = new DataView(bytes.buffer, bytes.byteOffset + block.start, length);
  const byteOrder = view.getUint16(0, false);
  if (byteOrder !== 0x4949 && byteOrder !== 0x4d4d) return empty;
  const little = byteOrder === 0x4949;

  const u16 = (offset: number): number | null =>
    offset >= 0 && offset + 2 <= length ? view.getUint16(offset, little) : null;
  const u32 = (offset: number): number | null =>
    offset >= 0 && offset + 4 <= length ? view.getUint32(offset, little) : null;
  const i32 = (offset: number): number | null =>
    offset >= 0 && offset + 4 <= length ? view.getInt32(offset, little) : null;

  if (u16(2) !== 42) return empty;
  const ifd0Offset = u32(4);
  if (ifd0Offset === null) return empty;

  let tagCount = 0;
  const visited = new Set<number>();

  const decodeEntry = (entryOffset: number): DecodedEntry | null => {
    const tagType = u16(entryOffset + 2);
    const count = u32(entryOffset + 4);
    if (tagType === null || count === null || count === 0) return null;
    const unitSize = TYPE_SIZES[tagType];
    if (!unitSize) return null;
    const totalBytes = count * unitSize;
    if (!Number.isSafeInteger(totalBytes) || totalBytes <= 0 || totalBytes > MAX_VALUE_BYTES) {
      return null;
    }
    let dataOffset: number;
    if (totalBytes <= 4) {
      dataOffset = entryOffset + 8;
    } else {
      const externalOffset = u32(entryOffset + 8);
      if (externalOffset === null) return null;
      dataOffset = externalOffset;
    }
    if (dataOffset < 0 || dataOffset + totalBytes > length) return null;

    if (tagType === 2) {
      let text = '';
      for (let index = 0; index < count; index += 1) {
        const byte = view.getUint8(dataOffset + index);
        if (byte === 0) break;
        text += String.fromCharCode(byte);
      }
      let cleaned = '';
      for (const char of text) {
        const code = char.charCodeAt(0);
        cleaned += code < 0x20 || code === 0x7f ? ' ' : char;
      }
      return { kind: 'ascii', text: cleaned.trim() };
    }
    if (tagType === 1) {
      const values: number[] = [];
      for (let index = 0; index < count; index += 1) values.push(view.getUint8(dataOffset + index));
      return { kind: 'numbers', values };
    }
    if (tagType === 3) {
      const values: number[] = [];
      for (let index = 0; index < count; index += 1) values.push(view.getUint16(dataOffset + index * 2, little));
      return { kind: 'numbers', values };
    }
    if (tagType === 4) {
      const values: number[] = [];
      for (let index = 0; index < count; index += 1) values.push(view.getUint32(dataOffset + index * 4, little));
      return { kind: 'numbers', values };
    }
    if (tagType === 9) {
      const values: number[] = [];
      for (let index = 0; index < count; index += 1) values.push(view.getInt32(dataOffset + index * 4, little));
      return { kind: 'numbers', values };
    }
    if (tagType === 5 || tagType === 10) {
      const values: number[] = [];
      const fractions: Array<[number, number]> = [];
      for (let index = 0; index < count; index += 1) {
        const offset = dataOffset + index * 8;
        const numerator = tagType === 5 ? view.getUint32(offset, little) : i32(offset);
        const denominator = tagType === 5 ? view.getUint32(offset + 4, little) : i32(offset + 4);
        if (numerator === null || denominator === null || denominator === 0) return null;
        values.push(numerator / denominator);
        fractions.push([numerator, denominator]);
      }
      return { kind: 'numbers', values, fractions };
    }
    return null;
  };

  const readIfd = (offset: number): Map<number, DecodedEntry> | null => {
    if (!Number.isInteger(offset) || offset < 8 || visited.has(offset)) return null;
    const count = u16(offset);
    if (count === null || count === 0 || count > MAX_IFD_ENTRIES) return null;
    if (offset + 2 + count * 12 > length) return null;
    visited.add(offset);
    tagCount += count;
    const entries = new Map<number, DecodedEntry>();
    for (let index = 0; index < count; index += 1) {
      const entryOffset = offset + 2 + index * 12;
      const tag = u16(entryOffset);
      if (tag === null) continue;
      const decoded = decodeEntry(entryOffset);
      if (decoded) entries.set(tag, decoded);
    }
    return entries;
  };

  const text = (entries: Map<number, DecodedEntry> | null, tag: number): string | undefined => {
    const value = entries?.get(tag);
    return value?.kind === 'ascii' && value.text.length > 0 ? value.text : undefined;
  };
  const numbers = (entries: Map<number, DecodedEntry> | null, tag: number): number[] | undefined => {
    const value = entries?.get(tag);
    return value?.kind === 'numbers' && value.values.length > 0 ? value.values : undefined;
  };
  const pointer = (entries: Map<number, DecodedEntry> | null, tag: number): number | null => {
    const value = numbers(entries, tag)?.[0];
    return value !== undefined && Number.isInteger(value) && value >= 8 ? value : null;
  };

  const ifd0 = readIfd(ifd0Offset);
  if (!ifd0) return empty;
  const exifPointer = pointer(ifd0, 0x8769);
  const gpsPointer = pointer(ifd0, 0x8825);
  const exif = exifPointer === null ? null : readIfd(exifPointer);
  const gps = gpsPointer === null ? null : readIfd(gpsPointer);

  const metadata: ExifMetadata = { tagCount };
  const make = text(ifd0, 0x010f);
  const model = text(ifd0, 0x0110);
  if (make || model) {
    metadata.camera =
      make && model
        ? model.toLowerCase().startsWith(make.toLowerCase())
          ? model
          : `${make} ${model}`
        : (make ?? model);
  }
  const lens = text(exif, 0xa434);
  if (lens) metadata.lens = lens;
  const rawDate =
    text(exif, 0x9003) ?? text(exif, 0x9004) ?? text(ifd0, 0x0132);
  if (rawDate) metadata.dateTaken = normalizeDate(rawDate);
  const software = text(ifd0, 0x0131);
  if (software) metadata.software = software;

  const exposureEntry = exif?.get(0x829a);
  const exposureFraction = exposureEntry?.kind === 'numbers' ? exposureEntry.fractions?.[0] : undefined;
  if (exposureFraction) {
    const [numerator, denominator] = exposureFraction;
    if (numerator >= 0 && denominator > 0) {
      metadata.exposure =
        numerator === 1 && denominator > 1
          ? `1/${denominator} s`
          : `${formatDecimal(numerator / denominator, 3)} s`;
    }
  }
  const aperture = numbers(exif, 0x829d)?.[0];
  if (aperture !== undefined && Number.isFinite(aperture) && aperture > 0) {
    metadata.aperture = `f/${formatDecimal(aperture, 2)}`;
  }
  const iso = numbers(exif, 0x8827)?.[0];
  if (iso !== undefined && Number.isFinite(iso) && iso > 0) {
    metadata.iso = String(Math.round(iso));
  }
  const focalLength = numbers(exif, 0x920a)?.[0];
  if (focalLength !== undefined && Number.isFinite(focalLength) && focalLength > 0) {
    metadata.focalLength = `${formatDecimal(focalLength, 2)} mm`;
  }

  const latitude = gpsDegrees(numbers(gps, 0x0002), text(gps, 0x0001), 'N', 'S', 90);
  const longitude = gpsDegrees(numbers(gps, 0x0004), text(gps, 0x0003), 'E', 'W', 180);
  if (latitude !== null && longitude !== null) metadata.gps = { latitude, longitude };
  return metadata;
}

/** Convert parsed metadata into ordered, display-ready rows. */
export function readExifFields(bytes: Uint8Array): ExifField[] {
  const metadata = parseExif(bytes);
  const fields: ExifField[] = [];
  const push = (id: ExifFieldId, value: string | undefined) => {
    if (value) fields.push({ id, value });
  };
  push('camera', metadata.camera);
  push('lens', metadata.lens);
  push('dateTaken', metadata.dateTaken);
  push('exposure', metadata.exposure);
  push('aperture', metadata.aperture);
  push('iso', metadata.iso);
  push('focalLength', metadata.focalLength);
  push('software', metadata.software);
  if (metadata.gps) {
    const { latitude, longitude } = metadata.gps;
    const latDirection = latitude < 0 || Object.is(latitude, -0) ? 'S' : 'N';
    const lonDirection = longitude < 0 || Object.is(longitude, -0) ? 'W' : 'E';
    push(
      'gps',
      `${Math.abs(latitude).toFixed(6)}° ${latDirection}, ${Math.abs(longitude).toFixed(6)}° ${lonDirection}`,
    );
  }
  return fields;
}
