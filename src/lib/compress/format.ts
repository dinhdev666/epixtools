export const QUALITY_MIN = 40;
export const QUALITY_MAX = 95;
export const DEFAULT_QUALITY = 82;

export interface Savings {
  savedBytes: number;
  savedRatio: number;
  savedPercent: number;
}

/** Format bytes with binary units and locale-aware digits. */
export function formatBytes(bytes: number, locale = 'en'): string {
  if (!Number.isFinite(bytes)) return '0 B';
  const negative = bytes < 0 ? '-' : '';
  const absolute = Math.abs(bytes);
  if (absolute < 1024) {
    return `${negative}${new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(absolute)} B`;
  }
  const units = ['KB', 'MB', 'GB', 'TB'] as const;
  let value = absolute / 1024;
  let unitIndex = 0;
  while (value >= 1024 && unitIndex < units.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }
  const maximumFractionDigits = value >= 100 ? 0 : 1;
  const formatted = new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
  return `${negative}${formatted} ${units[unitIndex]}`;
}

/** Format a 0–1 ratio as a whole percentage for the active locale. */
export function formatPercent(ratio: number, locale = 'en'): string {
  const safe = Number.isFinite(ratio) ? Math.max(0, ratio) : 0;
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    maximumFractionDigits: 0,
  }).format(safe);
}

export function computeSavings(originalBytes: number, outputBytes: number): Savings {
  if (!Number.isFinite(originalBytes) || originalBytes <= 0) {
    return { savedBytes: 0, savedRatio: 0, savedPercent: 0 };
  }
  const savedBytes = Math.max(0, originalBytes - Math.max(0, outputBytes));
  const savedRatio = savedBytes / originalBytes;
  return {
    savedBytes,
    savedRatio,
    savedPercent: Math.round(savedRatio * 100),
  };
}

export function clampQuality(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_QUALITY;
  return Math.min(QUALITY_MAX, Math.max(QUALITY_MIN, Math.round(value)));
}
