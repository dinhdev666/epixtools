import { parseHex, rgbToHex } from '@/lib/color/color';

export interface ShadowLayer {
  id: string;
  offsetX: number;
  offsetY: number;
  blur: number;
  spread: number;
  color: string;
  inset: boolean;
}

export interface ShadowConfig {
  layers: ShadowLayer[];
}

export type ShadowErrorCode = 'color' | 'layers';

const SHADOW_ERROR_MESSAGES: Record<ShadowErrorCode, string> = {
  color: 'Shadow colors must be opaque 3-digit or 6-digit HEX values.',
  layers: 'Shadow layers are invalid or outside the supported count.',
};

export class ShadowError extends Error {
  readonly code: ShadowErrorCode;

  constructor(code: ShadowErrorCode, message?: string) {
    super(message ?? SHADOW_ERROR_MESSAGES[code]);
    this.name = 'ShadowError';
    this.code = code;
  }
}

export const SHADOW_MIN_LAYERS = 1;
export const SHADOW_MAX_LAYERS = 6;

export const SHADOW_LIMITS = {
  offsetX: { min: -100, max: 100 },
  offsetY: { min: -100, max: 100 },
  blur: { min: 0, max: 200 },
  spread: { min: -100, max: 100 },
} as const;

export type ShadowMetric = keyof typeof SHADOW_LIMITS;
export type ShadowLayerPatch = Partial<Omit<ShadowLayer, 'id'>>;

export const SHADOW_METRICS: readonly ShadowMetric[] = ['offsetX', 'offsetY', 'blur', 'spread'];

export const DEFAULT_SHADOW: ShadowConfig = {
  layers: [
    {
      id: 'shadow-1',
      offsetX: 0,
      offsetY: 14,
      blur: 28,
      spread: -8,
      color: '#11231E',
      inset: false,
    },
    {
      id: 'shadow-2',
      offsetX: 0,
      offsetY: 4,
      blur: 8,
      spread: 0,
      color: '#52665F',
      inset: false,
    },
  ],
};

/** Clamps one shadow length into its supported range, rounded to whole pixels. */
export function clampShadowValue(metric: ShadowMetric, value: number): number {
  const limits = SHADOW_LIMITS[metric];
  if (!limits) throw new ShadowError('layers');
  if (!Number.isFinite(value)) return 0;
  return Math.min(limits.max, Math.max(limits.min, Math.round(value)));
}

function normalizeColor(color: string): string {
  if (typeof color !== 'string') throw new ShadowError('color');
  const rgb = parseHex(color);
  if (!rgb) throw new ShadowError('color');
  return rgbToHex(rgb);
}

/** Validates and clamps every layer, returning fresh objects without mutating the input. */
export function normalizeLayers(layers: readonly ShadowLayer[]): ShadowLayer[] {
  if (!Array.isArray(layers) || layers.length < SHADOW_MIN_LAYERS || layers.length > SHADOW_MAX_LAYERS) {
    throw new ShadowError('layers');
  }

  const ids = new Set<string>();
  return layers.map((layer) => {
    if (!layer || typeof layer !== 'object') throw new ShadowError('layers');
    const id = typeof layer.id === 'string' ? layer.id.trim() : '';
    if (id.length === 0 || ids.has(id)) throw new ShadowError('layers');
    ids.add(id);
    return {
      id,
      offsetX: clampShadowValue('offsetX', layer.offsetX),
      offsetY: clampShadowValue('offsetY', layer.offsetY),
      blur: clampShadowValue('blur', layer.blur),
      spread: clampShadowValue('spread', layer.spread),
      color: normalizeColor(layer.color),
      inset: layer.inset === true,
    };
  });
}

function formatLayer(layer: ShadowLayer): string {
  const prefix = layer.inset ? 'inset ' : '';
  return `${prefix}${layer.offsetX}px ${layer.offsetY}px ${layer.blur}px ${layer.spread}px ${layer.color}`;
}

/** Builds the CSS box-shadow value (the declaration part after the colon). */
export function buildBoxShadowValue(config: ShadowConfig): string {
  if (!config || typeof config !== 'object') throw new ShadowError('layers');
  return normalizeLayers(config.layers).map(formatLayer).join(', ');
}

/** Builds the full `box-shadow: ...;` declaration. */
export function buildBoxShadowCss(config: ShadowConfig): string {
  return `box-shadow: ${buildBoxShadowValue(config)};`;
}

function nextLayerId(layers: readonly ShadowLayer[]): string {
  const ids = new Set(layers.map((layer) => layer.id));
  let suffix = 1;
  while (ids.has(`shadow-${suffix}`)) suffix += 1;
  return `shadow-${suffix}`;
}

export function addLayer(config: ShadowConfig, patch: ShadowLayerPatch = {}): ShadowConfig {
  const layers = normalizeLayers(config.layers);
  if (layers.length >= SHADOW_MAX_LAYERS) throw new ShadowError('layers');
  const base = layers[layers.length - 1]!;
  const next: ShadowLayer = {
    id: nextLayerId(layers),
    offsetX: patch.offsetX === undefined ? base.offsetX : clampShadowValue('offsetX', patch.offsetX),
    offsetY: patch.offsetY === undefined ? base.offsetY : clampShadowValue('offsetY', patch.offsetY),
    blur: patch.blur === undefined ? base.blur : clampShadowValue('blur', patch.blur),
    spread: patch.spread === undefined ? base.spread : clampShadowValue('spread', patch.spread),
    color: patch.color === undefined ? base.color : normalizeColor(patch.color),
    inset: patch.inset === undefined ? base.inset : patch.inset === true,
  };
  return { layers: [...layers, next] };
}

export function removeLayer(config: ShadowConfig, id: string): ShadowConfig {
  const layers = normalizeLayers(config.layers);
  if (layers.length <= SHADOW_MIN_LAYERS) throw new ShadowError('layers');
  if (!layers.some((layer) => layer.id === id)) throw new ShadowError('layers');
  return { layers: layers.filter((layer) => layer.id !== id) };
}

export function updateLayer(
  config: ShadowConfig,
  id: string,
  patch: ShadowLayerPatch,
): ShadowConfig {
  const layers = normalizeLayers(config.layers);
  if (!layers.some((layer) => layer.id === id)) throw new ShadowError('layers');
  const next = layers.map((layer) => {
    if (layer.id !== id) return layer;
    return {
      id: layer.id,
      offsetX: patch.offsetX === undefined ? layer.offsetX : clampShadowValue('offsetX', patch.offsetX),
      offsetY: patch.offsetY === undefined ? layer.offsetY : clampShadowValue('offsetY', patch.offsetY),
      blur: patch.blur === undefined ? layer.blur : clampShadowValue('blur', patch.blur),
      spread: patch.spread === undefined ? layer.spread : clampShadowValue('spread', patch.spread),
      color: patch.color === undefined ? layer.color : normalizeColor(patch.color),
      inset: patch.inset === undefined ? layer.inset : patch.inset === true,
    };
  });
  return { layers: next };
}

export function cloneShadow(config: ShadowConfig): ShadowConfig {
  return { layers: config.layers.map((layer) => ({ ...layer })) };
}

export function sameShadow(a: ShadowConfig, b: ShadowConfig): boolean {
  if (a.layers.length !== b.layers.length) return false;
  return a.layers.every((layer, index) => {
    const other = b.layers[index];
    return (
      other !== undefined &&
      layer.offsetX === other.offsetX &&
      layer.offsetY === other.offsetY &&
      layer.blur === other.blur &&
      layer.spread === other.spread &&
      layer.color === other.color &&
      layer.inset === other.inset
    );
  });
}
