import { zipSync } from 'fflate';
import { dedupeFilenames } from './names';

export const ZIPPED_IMAGES_FILENAME = 'epixtools-compressed-images.zip';

export interface ZipEntry {
  filename: string;
  blob: Blob;
}

/** Bundle finished images locally. Images are already compressed, so store them without re-deflating. */
export async function buildResultsZip(entries: readonly ZipEntry[]): Promise<Blob> {
  if (entries.length === 0) {
    throw new Error('Cannot build an empty ZIP archive.');
  }
  const names = dedupeFilenames(entries.map((entry) => entry.filename));
  const files: Record<string, Uint8Array> = {};
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]!;
    const bytes = new Uint8Array(await entry.blob.arrayBuffer());
    files[names[index]!] = bytes;
  }
  const compressed = zipSync(files, { level: 0 });
  const buffer = new ArrayBuffer(compressed.byteLength);
  new Uint8Array(buffer).set(compressed);
  return new Blob([buffer], { type: 'application/zip' });
}
