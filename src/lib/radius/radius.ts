export type RadiusUnit = 'px' | '%';

export type CornerName = 'topLeft' | 'topRight' | 'bottomRight' | 'bottomLeft';

export interface CornerRadius {
  horizontal: number;
  vertical: number;
}

export type RadiusCorners = Record<CornerName, CornerRadius>;

export interface RadiusConfig {
  unit: RadiusUnit;
  linked: boolean;
  corners: RadiusCorners;
}

export type RadiusErrorCode = 'unit' | 'corner';

const RADIUS_ERROR_MESSAGES: Record<RadiusErrorCode, string> = {
  unit: 'Radius units must be px or %.',
  corner: 'Corner radii are missing or invalid.',
};

export class RadiusError extends Error {
  readonly code: RadiusErrorCode;

  constructor(code: RadiusErrorCode, message?: string) {
    super(message ?? RADIUS_ERROR_MESSAGES[code]);
    this.name = 'RadiusError';
    this.code = code;
  }
}

export const RADIUS_UNITS: readonly RadiusUnit[] = ['px', '%'];
export const CORNER_NAMES: readonly CornerName[] = [
  'topLeft',
  'topRight',
  'bottomRight',
  'bottomLeft',
];
export const RADIUS_LIMITS: Record<RadiusUnit, number> = { px: 500, '%': 100 };

export const DEFAULT_RADIUS: RadiusConfig = {
  unit: 'px',
  linked: true,
  corners: {
    topLeft: { horizontal: 24, vertical: 24 },
    topRight: { horizontal: 24, vertical: 24 },
    bottomRight: { horizontal: 24, vertical: 24 },
    bottomLeft: { horizontal: 24, vertical: 24 },
  },
};

function isUnit(value: unknown): value is RadiusUnit {
  return value === 'px' || value === '%';
}

/** Clamps one radius into the supported range for its unit, rounded to whole units. */
export function clampRadiusValue(value: number, unit: RadiusUnit): number {
  if (!isUnit(unit)) throw new RadiusError('unit');
  if (!Number.isFinite(value)) return 0;
  return Math.min(RADIUS_LIMITS[unit], Math.max(0, Math.round(value)));
}

/** Validates units, clamps every corner and returns fresh objects without mutating the input. */
export function normalizeRadius(config: RadiusConfig): RadiusConfig {
  if (!config || typeof config !== 'object') throw new RadiusError('corner');
  if (!isUnit(config.unit)) throw new RadiusError('unit');
  const corners = {} as RadiusCorners;
  for (const corner of CORNER_NAMES) {
    const entry = config.corners?.[corner];
    if (!entry || typeof entry !== 'object') throw new RadiusError('corner');
    corners[corner] = {
      horizontal: clampRadiusValue(entry.horizontal, config.unit),
      vertical: clampRadiusValue(entry.vertical, config.unit),
    };
  }
  return { unit: config.unit, linked: config.linked === true, corners };
}

export function cloneRadius(config: RadiusConfig): RadiusConfig {
  const corners = {} as RadiusCorners;
  for (const corner of CORNER_NAMES) corners[corner] = { ...config.corners[corner] };
  return { unit: config.unit, linked: config.linked, corners };
}

export function setUnit(config: RadiusConfig, unit: RadiusUnit): RadiusConfig {
  if (!isUnit(unit)) throw new RadiusError('unit');
  return normalizeRadius({ ...config, unit });
}

/** Linking copies the top-left corner onto every corner; unlinking keeps current values. */
export function setLinked(config: RadiusConfig, linked: boolean): RadiusConfig {
  const normalized = normalizeRadius(config);
  if (!linked) return { ...normalized, linked: false };
  const { horizontal, vertical } = normalized.corners.topLeft;
  const corners = {} as RadiusCorners;
  for (const corner of CORNER_NAMES) corners[corner] = { horizontal, vertical };
  return { unit: normalized.unit, linked: true, corners };
}

/** Updates one corner, or every corner while corners are linked. */
export function updateCorner(
  config: RadiusConfig,
  corner: CornerName,
  patch: Partial<CornerRadius>,
): RadiusConfig {
  const normalized = normalizeRadius(config);
  if (!CORNER_NAMES.includes(corner)) throw new RadiusError('corner');

  const next = {} as RadiusCorners;
  for (const name of CORNER_NAMES) next[name] = { ...normalized.corners[name] };

  if (normalized.linked) {
    const base = normalized.corners.topLeft;
    const horizontal =
      patch.horizontal === undefined ? base.horizontal : clampRadiusValue(patch.horizontal, normalized.unit);
    const vertical =
      patch.vertical === undefined ? base.vertical : clampRadiusValue(patch.vertical, normalized.unit);
    for (const name of CORNER_NAMES) next[name] = { horizontal, vertical };
    return { ...normalized, corners: next };
  }

  const current = normalized.corners[corner];
  next[corner] = {
    horizontal:
      patch.horizontal === undefined ? current.horizontal : clampRadiusValue(patch.horizontal, normalized.unit),
    vertical:
      patch.vertical === undefined ? current.vertical : clampRadiusValue(patch.vertical, normalized.unit),
  };
  return { ...normalized, corners: next };
}

function formatValue(value: number, unit: RadiusUnit): string {
  return `${value}${unit}`;
}

/** Builds the CSS border-radius value using the shortest equivalent shorthand. */
export function buildBorderRadiusValue(config: RadiusConfig): string {
  const { unit, corners } = normalizeRadius(config);
  const order = CORNER_NAMES.map((corner) => corners[corner]);
  const first = order[0]!;
  const horizontal = order.map((corner) => formatValue(corner.horizontal, unit));
  const vertical = order.map((corner) => formatValue(corner.vertical, unit));

  const allEqual = order.every(
    (corner) => corner.horizontal === first.horizontal && corner.vertical === first.vertical,
  );
  if (allEqual) {
    return first.horizontal === first.vertical
      ? horizontal[0]!
      : `${horizontal[0]} / ${vertical[0]}`;
  }

  const circular = order.every((corner) => corner.horizontal === corner.vertical);
  if (circular) return horizontal.join(' ');

  return `${horizontal.join(' ')} / ${vertical.join(' ')}`;
}

/** Builds the full `border-radius: ...;` declaration. */
export function buildBorderRadiusCss(config: RadiusConfig): string {
  return `border-radius: ${buildBorderRadiusValue(config)};`;
}
