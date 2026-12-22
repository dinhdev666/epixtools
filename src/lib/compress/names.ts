import type { OutputFormat } from './types';

const MIME_BY_FORMAT: Record<OutputFormat, string> = {
  webp: 'image/webp',
  jpeg: 'image/jpeg',
  png: 'image/png',
};

const EXTENSION_BY_FORMAT: Record<OutputFormat, string> = {
  webp: 'webp',
  jpeg: 'jpg',
  png: 'png',
};

export function mimeTypeForFormat(format: OutputFormat): string {
  return MIME_BY_FORMAT[format];
}

export function extensionForFormat(format: OutputFormat): string {
  return EXTENSION_BY_FORMAT[format];
}

/** Build a safe output filename with the right extension for the chosen format. */
export function outputFilename(originalName: string, format: OutputFormat): string {
  const sanitized = originalName
    .replace(/\p{Cc}/gu, '')
    .replace(/[\\/]+/g, '-')
    .trim();
  const lastDot = sanitized.lastIndexOf('.');
  let base = (lastDot > 0 ? sanitized.slice(0, lastDot) : sanitized).trim();
  if (!base || base === '.' || base === '..') base = 'image';
  return `${base}.${extensionForFormat(format)}`;
}

/** Make ZIP/output names unique in input order: photo.webp, photo-2.webp, … */
export function dedupeFilenames(names: readonly string[]): string[] {
  const used = new Set<string>();
  return names.map((name) => {
    if (!used.has(name)) {
      used.add(name);
      return name;
    }
    const lastDot = name.lastIndexOf('.');
    const base = lastDot > 0 ? name.slice(0, lastDot) : name;
    const extension = lastDot > 0 ? name.slice(lastDot) : '';
    let suffix = 2;
    let candidate = `${base}-${suffix}${extension}`;
    while (used.has(candidate)) {
      suffix += 1;
      candidate = `${base}-${suffix}${extension}`;
    }
    used.add(candidate);
    return candidate;
  });
}
