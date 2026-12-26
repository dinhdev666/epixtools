import { hexToRgb, parseHex, rgbToHex } from '@/lib/color/color';

export type GradientKind = 'linear' | 'radial' | 'conic';

export interface GradientStop {
  id: string;
  color: string;
  position: number;
}

export interface GradientConfig {
  kind: GradientKind;
  angle: number;
  stops: GradientStop[];
}

export type GradientErrorCode = 'color' | 'stops' | 'kind';

const GRADIENT_ERROR_MESSAGES: Record<GradientErrorCode, string> = {
  color: 'Gradient colors must be opaque 3-digit or 6-digit HEX values.',
  stops: 'Gradient stops are invalid or outside the supported count.',
  kind: 'Unsupported gradient kind.',
};

export class GradientError extends Error {
  readonly code: GradientErrorCode;

  constructor(code: GradientErrorCode, message?: string) {
    super(message ?? GRADIENT_ERROR_MESSAGES[code]);
    this.name = 'GradientError';
    this.code = code;
  }
}

export const GRADIENT_MIN_STOPS = 2;
export const GRADIENT_MAX_STOPS = 6;

const GRADIENT_KINDS: readonly GradientKind[] = ['linear', 'radial', 'conic'];

export const DEFAULT_GRADIENT: GradientConfig = {
  kind: 'linear',
  angle: 135,
  stops: [
    { id: 'stop-1', color: '#FF9A8B', position: 0 },
    { id: 'stop-2', color: '#FF6A88', position: 50 },
    { id: 'stop-3', color: '#FF99AC', position: 100 },
  ],
};

export interface GradientPreset {
  id: string;
  config: GradientConfig;
}

export const GRADIENT_PRESETS: readonly GradientPreset[] = [
  {
    id: 'sunset',
    config: {
      kind: 'linear',
      angle: 135,
      stops: [
        { id: 'sunset-1', color: '#FF7E5F', position: 0 },
        { id: 'sunset-2', color: '#FEB47B', position: 50 },
        { id: 'sunset-3', color: '#FFD194', position: 100 },
      ],
    },
  },
  {
    id: 'ocean',
    config: {
      kind: 'linear',
      angle: 135,
      stops: [
        { id: 'ocean-1', color: '#2E3192', position: 0 },
        { id: 'ocean-2', color: '#1BFFFF', position: 50 },
        { id: 'ocean-3', color: '#00C9FF', position: 100 },
      ],
    },
  },
  {
    id: 'aurora',
    config: {
      kind: 'linear',
      angle: 120,
      stops: [
        { id: 'aurora-1', color: '#00C9A7', position: 0 },
        { id: 'aurora-2', color: '#4B6CB7', position: 35 },
        { id: 'aurora-3', color: '#845EC2', position: 70 },
        { id: 'aurora-4', color: '#FF6F91', position: 100 },
      ],
    },
  },
  {
    id: 'peach',
    config: {
      kind: 'linear',
      angle: 135,
      stops: [
        { id: 'peach-1', color: '#FFD3A5', position: 0 },
        { id: 'peach-2', color: '#FD6585', position: 100 },
      ],
    },
  },
  {
    id: 'midnight',
    config: {
      kind: 'linear',
      angle: 135,
      stops: [
        { id: 'midnight-1', color: '#0F2027', position: 0 },
        { id: 'midnight-2', color: '#203A43', position: 50 },
        { id: 'midnight-3', color: '#2C5364', position: 100 },
      ],
    },
  },
  {
    id: 'lime',
    config: {
      kind: 'linear',
      angle: 135,
      stops: [
        { id: 'lime-1', color: '#A8E063', position: 0 },
        { id: 'lime-2', color: '#56AB2F', position: 100 },
      ],
    },
  },
];

/** Wraps a finite angle into 0..359 degrees, rounded to whole degrees. */
export function clampAngle(angle: number): number {
  if (!Number.isFinite(angle)) return 0;
  const wrapped = ((angle % 360) + 360) % 360;
  return Math.round(wrapped) % 360;
}

/** Clamps a stop position into 0..100, rounded to whole percent. */
export function clampPosition(position: number): number {
  if (!Number.isFinite(position)) return 0;
  return Math.min(100, Math.max(0, Math.round(position)));
}

function normalizeColor(color: string): string {
  if (typeof color !== 'string') throw new GradientError('color');
  const rgb = parseHex(color);
  if (!rgb) throw new GradientError('color');
  return rgbToHex(rgb);
}

export function normalizeStops(stops: readonly GradientStop[]): GradientStop[] {
  if (stops.length < GRADIENT_MIN_STOPS || stops.length > GRADIENT_MAX_STOPS) {
    throw new GradientError('stops');
  }

  const ids = new Set<string>();
  return stops.map((stop) => {
    const id = stop.id.trim();
    if (id.length === 0 || ids.has(id)) throw new GradientError('stops');
    ids.add(id);
    return { id, color: normalizeColor(stop.color), position: clampPosition(stop.position) };
  });
}

/** Returns a new array sorted by position; equal positions keep their input order. */
export function sortStops(stops: readonly GradientStop[]): GradientStop[] {
  return [...stops].sort((a, b) => a.position - b.position);
}

export function buildGradientCss(config: GradientConfig): string {
  if (!GRADIENT_KINDS.includes(config.kind)) throw new GradientError('kind');

  const stops = sortStops(normalizeStops(config.stops));
  const stopList = stops.map((stop) => `${stop.color} ${stop.position}%`).join(', ');
  const angle = clampAngle(config.angle);

  switch (config.kind) {
    case 'linear':
      return `linear-gradient(${angle}deg, ${stopList})`;
    case 'radial':
      return `radial-gradient(circle at center, ${stopList})`;
    case 'conic':
      return `conic-gradient(from ${angle}deg, ${stopList})`;
  }
}

function mixChannel(from: number, to: number, ratio: number): number {
  return Math.round(from + (to - from) * ratio);
}

function interpolateColor(sortedStops: readonly GradientStop[], position: number): string {
  const first = sortedStops[0]!;
  const last = sortedStops[sortedStops.length - 1]!;
  if (position <= first.position) return first.color;
  if (position >= last.position) return last.color;

  let before = first;
  let after = last;
  for (const stop of sortedStops) {
    if (stop.position <= position) before = stop;
    if (stop.position >= position) {
      after = stop;
      break;
    }
  }
  if (before.position === after.position) return before.color;

  const ratio = (position - before.position) / (after.position - before.position);
  const from = hexToRgb(before.color);
  const to = hexToRgb(after.color);
  return rgbToHex({
    r: mixChannel(from.r, to.r, ratio),
    g: mixChannel(from.g, to.g, ratio),
    b: mixChannel(from.b, to.b, ratio),
  });
}

function midpointOfLargestGap(sortedStops: readonly GradientStop[]): number {
  let bestStart = sortedStops[0]!.position;
  let bestEnd = sortedStops[0]!.position;
  let bestGap = -1;

  for (let index = 1; index < sortedStops.length; index += 1) {
    const start = sortedStops[index - 1]!.position;
    const end = sortedStops[index]!.position;
    const gap = end - start;
    if (gap > bestGap) {
      bestGap = gap;
      bestStart = start;
      bestEnd = end;
    }
  }

  return clampPosition((bestStart + bestEnd) / 2);
}

function nextStopId(stops: readonly GradientStop[]): string {
  const ids = new Set(stops.map((stop) => stop.id));
  let suffix = 1;
  while (ids.has(`stop-${suffix}`)) suffix += 1;
  return `stop-${suffix}`;
}

export function addStop(
  config: GradientConfig,
  stop: Partial<GradientStop> = {},
): GradientConfig {
  const stops = normalizeStops(config.stops);
  if (stops.length >= GRADIENT_MAX_STOPS) throw new GradientError('stops');

  const sorted = sortStops(stops);
  const position = stop.position === undefined ? midpointOfLargestGap(sorted) : clampPosition(stop.position);
  const color = stop.color === undefined ? interpolateColor(sorted, position) : normalizeColor(stop.color);

  const requestedId = stop.id?.trim();
  let id: string;
  if (requestedId) {
    if (stops.some((existing) => existing.id === requestedId)) throw new GradientError('stops');
    id = requestedId;
  } else {
    id = nextStopId(stops);
  }

  return { ...config, stops: [...stops, { id, color, position }] };
}

export function removeStop(config: GradientConfig, id: string): GradientConfig {
  const stops = normalizeStops(config.stops);
  if (stops.length <= GRADIENT_MIN_STOPS) throw new GradientError('stops');
  if (!stops.some((stop) => stop.id === id)) throw new GradientError('stops');
  return { ...config, stops: stops.filter((stop) => stop.id !== id) };
}

export function updateStop(
  config: GradientConfig,
  id: string,
  patch: Partial<Omit<GradientStop, 'id'>>,
): GradientConfig {
  const stops = normalizeStops(config.stops);
  if (!stops.some((stop) => stop.id === id)) throw new GradientError('stops');

  const next = stops.map((stop) => {
    if (stop.id !== id) return stop;
    return {
      id: stop.id,
      color: patch.color === undefined ? stop.color : normalizeColor(patch.color),
      position: patch.position === undefined ? stop.position : clampPosition(patch.position),
    };
  });

  return { ...config, stops: next };
}
