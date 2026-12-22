export type QrPaletteId = 'ink' | 'forest' | 'ember' | 'ocean';

export interface QrPalette {
  id: QrPaletteId;
  foreground: string;
  background: string;
}

export const QR_PALETTES: readonly QrPalette[] = [
  { id: 'ink', foreground: '#10241f', background: '#ffffff' },
  { id: 'forest', foreground: '#0c4a36', background: '#eff8f1' },
  { id: 'ember', foreground: '#8a2f12', background: '#fff3e9' },
  { id: 'ocean', foreground: '#0b3b5c', background: '#ecf6ff' },
];

export const QR_DEFAULT_PALETTE = QR_PALETTES[0]!;
export const QR_STRONG_CONTRAST = 4.5;

/** Accept #rgb, #rrggbb, or the same without a hash; return lowercase #rrggbb. */
export function normalizeHexColor(input: string): string | null {
  if (typeof input !== 'string') return null;
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(input.trim());
  if (!match) return null;
  const raw = match[1]!.toLowerCase();
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((channel) => channel + channel)
          .join('')
      : raw;
  return `#${full}`;
}

function toRgb(hex: string): [number, number, number] | null {
  const normalized = normalizeHexColor(hex);
  if (!normalized) return null;
  return [
    Number.parseInt(normalized.slice(1, 3), 16),
    Number.parseInt(normalized.slice(3, 5), 16),
    Number.parseInt(normalized.slice(5, 7), 16),
  ];
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const rgb = toRgb(hex);
  if (!rgb) return 0;
  const [r, g, b] = rgb;
  return (
    0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b)
  );
}

/** WCAG contrast ratio. Invalid colors deliberately yield the worst ratio (1). */
export function contrastRatio(foreground: string, background: string): number {
  if (!toRgb(foreground) || !toRgb(background)) return 1;
  const first = relativeLuminance(foreground);
  const second = relativeLuminance(background);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function hasStrongContrast(foreground: string, background: string): boolean {
  return contrastRatio(foreground, background) >= QR_STRONG_CONTRAST;
}

/** Choose the brand ink or white for text placed on a colored surface. */
export function getReadableTextColor(background: string): '#10241f' | '#ffffff' {
  return contrastRatio(background, '#10241f') >= contrastRatio(background, '#ffffff')
    ? '#10241f'
    : '#ffffff';
}
