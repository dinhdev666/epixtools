/**
 * Pure unit-conversion engine.
 *
 * Unit ids are stable, language-neutral keys; symbols are displayed as-is.
 * Linear conversions go through each category's base unit (meter, kilogram,
 * square meter, liter, meter per second, byte). Temperature uses Celsius as
 * its pivot. Volume units marked below are US customary liquid measures, and
 * data prefixes are decimal (KB = 1000 B) while IEC binary units use KiB,
 * MiB, GiB, and TiB.
 */

export const UNIT_CATEGORIES = ['length', 'mass', 'temperature', 'area', 'volume', 'speed', 'data'] as const;

export type UnitCategory = (typeof UNIT_CATEGORIES)[number];

export interface UnitDefinition {
  id: string;
  symbol: string;
}

export type UnitErrorCode = 'invalid-value' | 'unknown-unit' | 'mismatch';

export class UnitError extends Error {
  readonly code: UnitErrorCode;

  constructor(code: UnitErrorCode, message?: string) {
    super(message ?? `Unit conversion failed: ${code}`);
    this.name = 'UnitError';
    this.code = code;
  }
}

type LinearCategory = Exclude<UnitCategory, 'temperature'>;

interface LinearUnitDefinition extends UnitDefinition {
  /** Size of one unit in the category's base unit. */
  readonly factor: number;
}

interface TemperatureUnitDefinition extends UnitDefinition {
  readonly toCelsius: (value: number) => number;
  readonly fromCelsius: (value: number) => number;
}

const LINEAR_UNITS = {
  length: [
    { id: 'mm', symbol: 'mm', factor: 0.001 },
    { id: 'cm', symbol: 'cm', factor: 0.01 },
    { id: 'm', symbol: 'm', factor: 1 },
    { id: 'km', symbol: 'km', factor: 1000 },
    { id: 'in', symbol: 'in', factor: 0.0254 },
    { id: 'ft', symbol: 'ft', factor: 0.3048 },
    { id: 'yd', symbol: 'yd', factor: 0.9144 },
    { id: 'mi', symbol: 'mi', factor: 1609.344 },
    { id: 'nmi', symbol: 'nmi', factor: 1852 },
  ],
  mass: [
    { id: 'mg', symbol: 'mg', factor: 1e-6 },
    { id: 'g', symbol: 'g', factor: 0.001 },
    { id: 'kg', symbol: 'kg', factor: 1 },
    { id: 't', symbol: 't', factor: 1000 },
    { id: 'oz', symbol: 'oz', factor: 0.028349523125 },
    { id: 'lb', symbol: 'lb', factor: 0.45359237 },
    { id: 'st', symbol: 'st', factor: 6.35029318 },
  ],
  area: [
    { id: 'mm2', symbol: 'mm²', factor: 1e-6 },
    { id: 'cm2', symbol: 'cm²', factor: 1e-4 },
    { id: 'm2', symbol: 'm²', factor: 1 },
    { id: 'km2', symbol: 'km²', factor: 1e6 },
    { id: 'ha', symbol: 'ha', factor: 10000 },
    { id: 'in2', symbol: 'in²', factor: 0.00064516 },
    { id: 'ft2', symbol: 'ft²', factor: 0.09290304 },
    { id: 'yd2', symbol: 'yd²', factor: 0.83612736 },
    { id: 'ac', symbol: 'ac', factor: 4046.8564224 },
  ],
  volume: [
    { id: 'ml', symbol: 'mL', factor: 0.001 },
    { id: 'cl', symbol: 'cL', factor: 0.01 },
    { id: 'l', symbol: 'L', factor: 1 },
    { id: 'm3', symbol: 'm³', factor: 1000 },
    { id: 'tsp', symbol: 'tsp', factor: 0.00492892159375 },
    { id: 'tbsp', symbol: 'tbsp', factor: 0.01478676478125 },
    { id: 'floz', symbol: 'fl oz', factor: 0.0295735295625 },
    { id: 'cup', symbol: 'cup', factor: 0.2365882365 },
    { id: 'pt', symbol: 'pt', factor: 0.473176473 },
    { id: 'gal', symbol: 'gal', factor: 3.785411784 },
  ],
  speed: [
    { id: 'mps', symbol: 'm/s', factor: 1 },
    { id: 'kmh', symbol: 'km/h', factor: 1 / 3.6 },
    { id: 'mph', symbol: 'mph', factor: 0.44704 },
    { id: 'knot', symbol: 'kn', factor: 0.5144444444444445 },
    { id: 'fps', symbol: 'ft/s', factor: 0.3048 },
  ],
  data: [
    { id: 'bit', symbol: 'bit', factor: 0.125 },
    { id: 'b', symbol: 'B', factor: 1 },
    { id: 'kb', symbol: 'KB', factor: 1e3 },
    { id: 'kib', symbol: 'KiB', factor: 1024 },
    { id: 'mb', symbol: 'MB', factor: 1e6 },
    { id: 'mib', symbol: 'MiB', factor: 1024 ** 2 },
    { id: 'gb', symbol: 'GB', factor: 1e9 },
    { id: 'gib', symbol: 'GiB', factor: 1024 ** 3 },
    { id: 'tb', symbol: 'TB', factor: 1e12 },
    { id: 'tib', symbol: 'TiB', factor: 1024 ** 4 },
  ],
} satisfies Record<LinearCategory, readonly LinearUnitDefinition[]>;

const TEMPERATURE_UNITS: readonly TemperatureUnitDefinition[] = [
  { id: 'c', symbol: '°C', toCelsius: (value) => value, fromCelsius: (value) => value },
  {
    id: 'f',
    symbol: '°F',
    toCelsius: (value) => ((value - 32) * 5) / 9,
    fromCelsius: (value) => (value * 9) / 5 + 32,
  },
  {
    id: 'k',
    symbol: 'K',
    toCelsius: (value) => value - 273.15,
    fromCelsius: (value) => value + 273.15,
  },
];

function toDefinitions(units: readonly UnitDefinition[]): readonly UnitDefinition[] {
  return units.map(({ id, symbol }) => ({ id, symbol }));
}

/** Ordered unit catalog per category, used to build pickers. */
export const UNITS_BY_CATEGORY: Record<UnitCategory, readonly UnitDefinition[]> = {
  length: toDefinitions(LINEAR_UNITS.length),
  mass: toDefinitions(LINEAR_UNITS.mass),
  temperature: toDefinitions(TEMPERATURE_UNITS),
  area: toDefinitions(LINEAR_UNITS.area),
  volume: toDefinitions(LINEAR_UNITS.volume),
  speed: toDefinitions(LINEAR_UNITS.speed),
  data: toDefinitions(LINEAR_UNITS.data),
};

/** Flat list of every unit definition; ids are unique across categories. */
export const UNITS: readonly UnitDefinition[] = UNIT_CATEGORIES.flatMap(
  (category) => UNITS_BY_CATEGORY[category],
);

/** Initial `[from, to]` unit ids for each category. */
export const DEFAULT_UNIT_PAIRS: Record<UnitCategory, readonly [string, string]> = {
  length: ['m', 'ft'],
  mass: ['kg', 'lb'],
  temperature: ['c', 'f'],
  area: ['m2', 'ft2'],
  volume: ['l', 'gal'],
  speed: ['kmh', 'mph'],
  data: ['mb', 'mib'],
};

function isUnitCategory(value: string): value is UnitCategory {
  return (UNIT_CATEGORIES as readonly string[]).includes(value);
}

/** Returns a fresh `[from, to]` copy of the category's default unit ids. */
export function defaultUnits(category: UnitCategory): [string, string] {
  if (!isUnitCategory(category)) {
    throw new UnitError('unknown-unit', `Unknown unit category: ${String(category)}`);
  }
  const [from, to] = DEFAULT_UNIT_PAIRS[category];
  return [from, to];
}

function findCategoryOfUnit(id: string): UnitCategory | undefined {
  return UNIT_CATEGORIES.find((category) =>
    UNITS_BY_CATEGORY[category].some((unit) => unit.id === id),
  );
}

function resolveUnit(category: UnitCategory, id: string, role: 'source' | 'target'): UnitDefinition {
  const unit = UNITS_BY_CATEGORY[category].find((candidate) => candidate.id === id);
  if (unit) return unit;

  const home = findCategoryOfUnit(id);
  if (home) {
    throw new UnitError('mismatch', `Unit "${id}" (${role}) belongs to ${home}, not ${category}.`);
  }
  throw new UnitError('unknown-unit', `Unknown ${role} unit "${id}".`);
}

function convertTemperature(value: number, fromId: string, toId: string): number {
  const from = TEMPERATURE_UNITS.find((unit) => unit.id === fromId);
  const to = TEMPERATURE_UNITS.find((unit) => unit.id === toId);
  if (!from || !to) {
    throw new UnitError('unknown-unit', `Unknown temperature unit: ${fromId} -> ${toId}.`);
  }
  return to.fromCelsius(from.toCelsius(value));
}

function linearFactor(category: LinearCategory, id: string): number {
  const unit = LINEAR_UNITS[category].find((candidate) => candidate.id === id);
  if (!unit) {
    throw new UnitError('unknown-unit', `Unknown ${category} unit "${id}".`);
  }
  return unit.factor;
}

/**
 * Converts a finite numeric value between two units in the same category.
 *
 * Errors: `invalid-value` for non-finite values, `unknown-unit` for missing
 * ids or categories, and `mismatch` when an id belongs to another category.
 * Converting a unit to itself returns the original value unchanged.
 */
export function convertUnit(
  value: number,
  category: UnitCategory,
  fromId: string,
  toId: string,
): number {
  if (!Number.isFinite(value)) {
    throw new UnitError('invalid-value', 'Value must be a finite number.');
  }
  if (!isUnitCategory(category)) {
    throw new UnitError('unknown-unit', `Unknown unit category: ${String(category)}`);
  }

  const from = resolveUnit(category, fromId, 'source');
  const to = resolveUnit(category, toId, 'target');
  if (from.id === to.id) return value;

  if (category === 'temperature') {
    return convertTemperature(value, from.id, to.id);
  }
  return (value * linearFactor(category, from.id)) / linearFactor(category, to.id);
}
