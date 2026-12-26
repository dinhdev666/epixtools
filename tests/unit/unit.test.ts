import { describe, expect, it } from 'vitest';
import {
  DEFAULT_UNIT_PAIRS,
  UNIT_CATEGORIES,
  UNITS,
  UNITS_BY_CATEGORY,
  UnitError,
  convertUnit,
  defaultUnits,
  type UnitCategory,
  type UnitErrorCode,
} from '@/lib/unit/unit';

function expectUnitError(action: () => unknown, code: UnitErrorCode): void {
  let thrown: unknown;
  try {
    action();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(UnitError);
  if (!(thrown instanceof UnitError)) return;
  expect(thrown.name).toBe('UnitError');
  expect(thrown.code).toBe(code);
}

function expectConversion(
  value: number,
  category: UnitCategory,
  fromId: string,
  toId: string,
  expected: number,
  precision = 9,
): void {
  expect(convertUnit(value, category, fromId, toId), `${value} ${fromId} -> ${toId}`).toBeCloseTo(
    expected,
    precision,
  );
}

describe('unit catalog', () => {
  it('exposes the seven categories in a stable order', () => {
    expect(UNIT_CATEGORIES).toEqual(['length', 'mass', 'temperature', 'area', 'volume', 'speed', 'data']);
  });

  it('defines the expected units and symbols for every category', () => {
    const expected: Record<UnitCategory, Array<[string, string]>> = {
      length: [
        ['mm', 'mm'],
        ['cm', 'cm'],
        ['m', 'm'],
        ['km', 'km'],
        ['in', 'in'],
        ['ft', 'ft'],
        ['yd', 'yd'],
        ['mi', 'mi'],
        ['nmi', 'nmi'],
      ],
      mass: [
        ['mg', 'mg'],
        ['g', 'g'],
        ['kg', 'kg'],
        ['t', 't'],
        ['oz', 'oz'],
        ['lb', 'lb'],
        ['st', 'st'],
      ],
      temperature: [
        ['c', '°C'],
        ['f', '°F'],
        ['k', 'K'],
      ],
      area: [
        ['mm2', 'mm²'],
        ['cm2', 'cm²'],
        ['m2', 'm²'],
        ['km2', 'km²'],
        ['ha', 'ha'],
        ['in2', 'in²'],
        ['ft2', 'ft²'],
        ['yd2', 'yd²'],
        ['ac', 'ac'],
      ],
      volume: [
        ['ml', 'mL'],
        ['cl', 'cL'],
        ['l', 'L'],
        ['m3', 'm³'],
        ['tsp', 'tsp'],
        ['tbsp', 'tbsp'],
        ['floz', 'fl oz'],
        ['cup', 'cup'],
        ['pt', 'pt'],
        ['gal', 'gal'],
      ],
      speed: [
        ['mps', 'm/s'],
        ['kmh', 'km/h'],
        ['mph', 'mph'],
        ['knot', 'kn'],
        ['fps', 'ft/s'],
      ],
      data: [
        ['bit', 'bit'],
        ['b', 'B'],
        ['kb', 'KB'],
        ['kib', 'KiB'],
        ['mb', 'MB'],
        ['mib', 'MiB'],
        ['gb', 'GB'],
        ['gib', 'GiB'],
        ['tb', 'TB'],
        ['tib', 'TiB'],
      ],
    };

    for (const category of UNIT_CATEGORIES) {
      expect(
        UNITS_BY_CATEGORY[category].map((unit) => [unit.id, unit.symbol]),
        category,
      ).toEqual(expected[category]);
    }
  });

  it('keeps unit ids unique across all categories and exposes a flat UNITS list', () => {
    const ids = UNIT_CATEGORIES.flatMap((category) => UNITS_BY_CATEGORY[category].map((unit) => unit.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(UNITS.map((unit) => unit.id)).toEqual(ids);
    for (const category of UNIT_CATEGORIES) {
      for (const unit of UNITS_BY_CATEGORY[category]) {
        expect(unit.id.length, `${category} unit id`).toBeGreaterThan(0);
        expect(unit.symbol.length, `${category} unit symbol`).toBeGreaterThan(0);
      }
    }
  });

  it('provides valid default pairs for every category', () => {
    const expected: Record<UnitCategory, [string, string]> = {
      length: ['m', 'ft'],
      mass: ['kg', 'lb'],
      temperature: ['c', 'f'],
      area: ['m2', 'ft2'],
      volume: ['l', 'gal'],
      speed: ['kmh', 'mph'],
      data: ['mb', 'mib'],
    };

    for (const category of UNIT_CATEGORIES) {
      const pair = DEFAULT_UNIT_PAIRS[category];
      expect(pair, category).toEqual(expected[category]);
      const ids = UNITS_BY_CATEGORY[category].map((unit) => unit.id);
      expect(ids, `${category} from unit`).toContain(pair[0]);
      expect(ids, `${category} to unit`).toContain(pair[1]);
      expect(pair[0], `${category} pair`).not.toBe(pair[1]);
      expect(defaultUnits(category), category).toEqual(expected[category]);
    }

    const copy = defaultUnits('length');
    copy[0] = 'km';
    copy[1] = 'mi';
    expect(DEFAULT_UNIT_PAIRS.length).toEqual(['m', 'ft']);
    expect(defaultUnits('length')).toEqual(['m', 'ft']);
  });
});

describe('length conversions', () => {
  it('converts metric units through meters', () => {
    expectConversion(1, 'length', 'm', 'mm', 1000, 10);
    expectConversion(1, 'length', 'm', 'cm', 100, 10);
    expectConversion(1, 'length', 'm', 'km', 0.001, 12);
    expectConversion(1, 'length', 'km', 'm', 1000, 10);
    expectConversion(5, 'length', 'km', 'm', 5000, 10);
    expectConversion(5000, 'length', 'm', 'km', 5, 10);
    expectConversion(1, 'length', 'km', 'cm', 100000, 8);
    expectConversion(1, 'length', 'cm', 'mm', 10, 10);
  });

  it('converts imperial and nautical units exactly', () => {
    expectConversion(1, 'length', 'in', 'cm', 2.54, 11);
    expectConversion(1, 'length', 'ft', 'in', 12, 10);
    expectConversion(1, 'length', 'yd', 'ft', 3, 10);
    expectConversion(1, 'length', 'mi', 'ft', 5280, 8);
    expectConversion(1, 'length', 'nmi', 'm', 1852, 10);
    expectConversion(1, 'length', 'ft', 'm', 0.3048, 11);
    expectConversion(1, 'length', 'yd', 'in', 36, 9);
    expectConversion(1, 'length', 'mi', 'm', 1609.344, 9);
    expectConversion(10, 'length', 'km', 'mi', 6.21371192237334, 9);
    expectConversion(1, 'length', 'm', 'ft', 3.280839895013123, 9);
    expectConversion(1, 'length', 'm', 'in', 39.37007874015748, 8);
    expectConversion(1, 'length', 'm', 'yd', 1.0936132983377078, 9);
    expectConversion(1, 'length', 'm', 'nmi', 0.0005399568034557235, 12);
    expectConversion(0, 'length', 'km', 'mi', 0, 12);
  });
});

describe('mass conversions', () => {
  it('converts metric units through kilograms', () => {
    expectConversion(1, 'mass', 'kg', 'g', 1000, 10);
    expectConversion(1, 'mass', 'kg', 'mg', 1_000_000, 4);
    expectConversion(1, 'mass', 'kg', 't', 0.001, 12);
    expectConversion(1, 'mass', 't', 'kg', 1000, 10);
    expectConversion(1, 'mass', 'g', 'mg', 1000, 10);
    expectConversion(500, 'mass', 'g', 'kg', 0.5, 12);
    expectConversion(1, 'mass', 't', 'g', 1_000_000, 4);
  });

  it('converts avoirdupois units through kilograms', () => {
    expectConversion(1, 'mass', 'lb', 'oz', 16, 9);
    expectConversion(1, 'mass', 'lb', 'kg', 0.45359237, 11);
    expectConversion(1, 'mass', 'kg', 'lb', 2.2046226218487757, 9);
    expectConversion(1, 'mass', 'st', 'lb', 14, 9);
    expectConversion(1, 'mass', 'st', 'kg', 6.35029318, 11);
    expectConversion(1, 'mass', 'oz', 'g', 28.349523125, 9);
    expectConversion(1, 'mass', 'kg', 'oz', 35.27396194958041, 8);
    expectConversion(1, 'mass', 'kg', 'st', 0.1574730444177697, 9);
    expectConversion(0, 'mass', 'lb', 'kg', 0, 12);
  });
});

describe('temperature conversions', () => {
  it('converts Celsius to Fahrenheit and Kelvin', () => {
    expect(convertUnit(0, 'temperature', 'c', 'f')).toBe(32);
    expect(convertUnit(100, 'temperature', 'c', 'f')).toBe(212);
    expect(convertUnit(-40, 'temperature', 'c', 'f')).toBe(-40);
    expectConversion(0, 'temperature', 'c', 'k', 273.15, 10);
    expectConversion(100, 'temperature', 'c', 'k', 373.15, 10);
    expectConversion(-273.15, 'temperature', 'c', 'k', 0, 10);
  });

  it('converts Fahrenheit and Kelvin to Celsius', () => {
    expect(convertUnit(32, 'temperature', 'f', 'c')).toBe(0);
    expect(convertUnit(212, 'temperature', 'f', 'c')).toBe(100);
    expect(convertUnit(-40, 'temperature', 'f', 'c')).toBe(-40);
    expectConversion(98.6, 'temperature', 'f', 'c', 37, 10);
    expectConversion(0, 'temperature', 'k', 'c', -273.15, 10);
    expectConversion(273.15, 'temperature', 'k', 'c', 0, 10);
  });

  it('converts directly between Fahrenheit and Kelvin through Celsius', () => {
    expectConversion(32, 'temperature', 'f', 'k', 273.15, 10);
    expectConversion(212, 'temperature', 'f', 'k', 373.15, 10);
    expectConversion(0, 'temperature', 'k', 'f', -459.67, 9);
    expectConversion(300, 'temperature', 'k', 'c', 26.85, 10);
    expectConversion(300, 'temperature', 'k', 'f', 80.33, 9);
    expectConversion(273.15, 'temperature', 'k', 'f', 32, 10);
  });
});

describe('area conversions', () => {
  it('converts metric area units through square meters', () => {
    expectConversion(1, 'area', 'm2', 'cm2', 10_000, 7);
    expectConversion(1, 'area', 'm2', 'mm2', 1_000_000, 3);
    expectConversion(1, 'area', 'km2', 'm2', 1_000_000, 3);
    expectConversion(1, 'area', 'ha', 'm2', 10_000, 7);
    expectConversion(1, 'area', 'm2', 'ha', 0.0001, 12);
    expectConversion(1, 'area', 'km2', 'ha', 100, 9);
    expectConversion(1, 'area', 'ha', 'km2', 0.01, 12);
    expectConversion(1, 'area', 'm2', 'km2', 0.000001, 14);
  });

  it('converts imperial area units and acres through square meters', () => {
    expectConversion(1, 'area', 'in2', 'cm2', 6.4516, 10);
    expectConversion(1, 'area', 'ft2', 'in2', 144, 8);
    expectConversion(1, 'area', 'yd2', 'ft2', 9, 9);
    expectConversion(1, 'area', 'ac', 'ft2', 43560, 6);
    expectConversion(1, 'area', 'ac', 'yd2', 4840, 6);
    expectConversion(1, 'area', 'ac', 'm2', 4046.8564224, 8);
    expectConversion(1, 'area', 'ac', 'ha', 0.40468564224, 10);
    expectConversion(1, 'area', 'm2', 'ft2', 10.763910416709722, 8);
    expectConversion(1, 'area', 'm2', 'in2', 1550.0031000062, 7);
    expectConversion(1, 'area', 'ha', 'ac', 2.471053814671653, 8);
    expectConversion(1, 'area', 'ft2', 'm2', 0.09290304, 11);
    expectConversion(1, 'area', 'yd2', 'm2', 0.83612736, 11);
    expectConversion(0, 'area', 'ac', 'ha', 0, 12);
  });
});

describe('volume conversions', () => {
  it('converts metric volume units through liters', () => {
    expectConversion(1, 'volume', 'l', 'ml', 1000, 10);
    expectConversion(1, 'volume', 'l', 'cl', 100, 10);
    expectConversion(1, 'volume', 'l', 'm3', 0.001, 12);
    expectConversion(1, 'volume', 'm3', 'l', 1000, 10);
    expectConversion(1, 'volume', 'm3', 'ml', 1_000_000, 4);
    expectConversion(1, 'volume', 'm3', 'cl', 100_000, 5);
    expectConversion(250, 'volume', 'ml', 'l', 0.25, 12);
    expectConversion(250, 'volume', 'ml', 'cup', 1.0566882094325938, 9);
  });

  it('converts US customary volume units through liters', () => {
    expectConversion(1, 'volume', 'gal', 'l', 3.785411784, 10);
    expectConversion(1, 'volume', 'gal', 'pt', 8, 9);
    expectConversion(1, 'volume', 'gal', 'cup', 16, 9);
    expectConversion(1, 'volume', 'gal', 'floz', 128, 8);
    expectConversion(1, 'volume', 'gal', 'tbsp', 256, 8);
    expectConversion(1, 'volume', 'gal', 'tsp', 768, 7);
    expectConversion(1, 'volume', 'cup', 'floz', 8, 9);
    expectConversion(1, 'volume', 'cup', 'tbsp', 16, 9);
    expectConversion(1, 'volume', 'floz', 'tsp', 6, 9);
    expectConversion(1, 'volume', 'tbsp', 'tsp', 3, 9);
    expectConversion(1, 'volume', 'pt', 'cup', 2, 9);
    expectConversion(1, 'volume', 'floz', 'ml', 29.5735295625, 9);
    expectConversion(1, 'volume', 'tsp', 'ml', 4.92892159375, 10);
    expectConversion(1, 'volume', 'l', 'gal', 0.2641720523581484, 9);
    expectConversion(1, 'volume', 'l', 'cup', 4.226752837730375, 9);
    expectConversion(1, 'volume', 'l', 'floz', 33.8140227018429, 8);
    expectConversion(1, 'volume', 'l', 'tbsp', 67.62804540368593, 8);
    expectConversion(1, 'volume', 'l', 'tsp', 202.8841362110578, 7);
    expectConversion(1, 'volume', 'l', 'pt', 2.113376418865187, 9);
    expectConversion(0, 'volume', 'gal', 'l', 0, 12);
  });
});

describe('speed conversions', () => {
  it('converts speed units through meters per second', () => {
    expectConversion(1, 'speed', 'mps', 'kmh', 3.6, 11);
    expectConversion(36, 'speed', 'kmh', 'mps', 10, 11);
    expectConversion(100, 'speed', 'kmh', 'mps', 27.77777777777778, 9);
    expectConversion(1, 'speed', 'mph', 'kmh', 1.609344, 11);
    expectConversion(1, 'speed', 'mph', 'mps', 0.44704, 11);
    expectConversion(60, 'speed', 'mph', 'fps', 88, 8);
    expectConversion(1, 'speed', 'mps', 'mph', 2.2369362920544025, 9);
    expectConversion(1, 'speed', 'mps', 'fps', 3.280839895013123, 9);
    expectConversion(1, 'speed', 'mps', 'knot', 1.943844492440605, 9);
    expectConversion(1, 'speed', 'knot', 'kmh', 1.852, 10);
    expectConversion(1, 'speed', 'knot', 'mps', 0.5144444444444445, 11);
    expectConversion(1, 'speed', 'knot', 'mph', 1.1507794480235427, 9);
    expectConversion(1, 'speed', 'fps', 'mps', 0.3048, 11);
    expectConversion(1, 'speed', 'fps', 'kmh', 1.09728, 10);
    expectConversion(0, 'speed', 'mph', 'kmh', 0, 12);
  });
});

describe('data conversions', () => {
  it('distinguishes decimal and binary byte prefixes', () => {
    expectConversion(1, 'data', 'b', 'bit', 8, 10);
    expectConversion(1, 'data', 'kb', 'b', 1000, 10);
    expectConversion(1, 'data', 'kib', 'b', 1024, 10);
    expectConversion(1, 'data', 'mb', 'kb', 1000, 9);
    expectConversion(1, 'data', 'mib', 'kib', 1024, 9);
    expectConversion(1, 'data', 'gb', 'mb', 1000, 9);
    expectConversion(1, 'data', 'gib', 'mib', 1024, 9);
    expectConversion(1, 'data', 'tb', 'gb', 1000, 9);
    expectConversion(1, 'data', 'tib', 'gib', 1024, 9);
    expectConversion(1, 'data', 'mb', 'b', 1_000_000, 4);
    expectConversion(1, 'data', 'mib', 'b', 1_048_576, 3);
    expectConversion(1, 'data', 'gb', 'b', 1_000_000_000, 0);
    expectConversion(1, 'data', 'gib', 'b', 1_073_741_824, 0);
    expectConversion(1, 'data', 'tb', 'b', 1_000_000_000_000, 0);
    expectConversion(1, 'data', 'tib', 'b', 1_099_511_627_776, 0);
  });

  it('converts between decimal and binary units', () => {
    expectConversion(1, 'data', 'mb', 'mib', 0.95367431640625, 12);
    expectConversion(1, 'data', 'mib', 'mb', 1.048576, 12);
    expectConversion(1, 'data', 'gb', 'gib', 0.9313225746154785, 12);
    expectConversion(1, 'data', 'gib', 'gb', 1.073741824, 12);
    expectConversion(1, 'data', 'tb', 'tib', 0.9094947017729282, 12);
    expectConversion(1, 'data', 'tib', 'tb', 1.099511627776, 12);
    expectConversion(1, 'data', 'mb', 'bit', 8_000_000, 3);
    expectConversion(1, 'data', 'mib', 'bit', 8_388_608, 3);
    expectConversion(1, 'data', 'gib', 'bit', 8_589_934_592, 0);
    expectConversion(0.5, 'data', 'b', 'bit', 4, 10);
    expectConversion(0, 'data', 'tb', 'bit', 0, 12);
  });
});

describe('identity, errors, and round-trips', () => {
  it('returns the input unchanged when converting a unit to itself', () => {
    for (const category of UNIT_CATEGORIES) {
      for (const unit of UNITS_BY_CATEGORY[category]) {
        expect(convertUnit(42.5, category, unit.id, unit.id)).toBe(42.5);
      }
    }
    expect(convertUnit(0, 'length', 'm', 'm')).toBe(0);
    expect(Object.is(convertUnit(-0, 'temperature', 'c', 'c'), -0)).toBe(true);
    expect(convertUnit(-17.25, 'temperature', 'f', 'f')).toBe(-17.25);
  });

  it('rejects non-finite values with invalid-value before resolving units', () => {
    for (const value of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      for (const category of UNIT_CATEGORIES) {
        const [from, to] = defaultUnits(category);
        expectUnitError(() => convertUnit(value, category, from, to), 'invalid-value');
        expectUnitError(() => convertUnit(value, category, from, from), 'invalid-value');
      }
      expectUnitError(() => convertUnit(value, 'length', 'unknown', 'also-unknown'), 'invalid-value');
    }
  });

  it('rejects unknown unit ids with unknown-unit', () => {
    expectUnitError(() => convertUnit(1, 'length', 'parsec', 'm'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'length', 'm', 'parsec'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'length', 'parsec', 'lightyear'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'mass', '', 'kg'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'temperature', 'c', 'rankine'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'data', 'M', 'b'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'length', 'M', 'm'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'length', 'parsec', 'parsec'), 'unknown-unit');
    expectUnitError(() => convertUnit(1, 'length', 'kg', 'kg'), 'mismatch');
  });

  it('rejects units that belong to another category with mismatch', () => {
    expectUnitError(() => convertUnit(1, 'length', 'kg', 'm'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'length', 'm', 'kg'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'mass', 'm', 'kg'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'temperature', 'm', 'c'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'temperature', 'c', 'l'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'data', 'in', 'kb'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'area', 'l', 'm2'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'volume', 'gal', 'g'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'speed', 'knot', 'k'), 'mismatch');
    expectUnitError(() => convertUnit(1, 'length', 'b', 'ft'), 'mismatch');
  });

  it('rejects an unknown category at runtime', () => {
    const invalidCategory = 'banana' as unknown as UnitCategory;
    expectUnitError(() => convertUnit(1, invalidCategory, 'm', 'ft'), 'unknown-unit');
    expectUnitError(() => defaultUnits(invalidCategory), 'unknown-unit');
  });

  it('round-trips every catalog pair in both directions', () => {
    const sample = 37.5;
    for (const category of UNIT_CATEGORIES) {
      const units = UNITS_BY_CATEGORY[category];
      for (const from of units) {
        for (const to of units) {
          const converted = convertUnit(sample, category, from.id, to.id);
          expect(Number.isFinite(converted), `${category}: ${from.id} -> ${to.id}`).toBe(true);
          expect(
            convertUnit(converted, category, to.id, from.id),
            `${category}: ${from.id} -> ${to.id} -> ${from.id}`,
          ).toBeCloseTo(sample, 9);
        }
      }
    }
  });
});
