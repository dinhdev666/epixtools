import { describe, expect, it } from 'vitest';
import {
  CORNER_NAMES,
  DEFAULT_RADIUS,
  RADIUS_LIMITS,
  RADIUS_UNITS,
  RadiusError,
  buildBorderRadiusCss,
  buildBorderRadiusValue,
  clampRadiusValue,
  cloneRadius,
  normalizeRadius,
  setLinked,
  setUnit,
  updateCorner,
  type CornerRadius,
  type RadiusConfig,
  type RadiusUnit,
} from '@/lib/radius/radius';

function uniform(horizontal: number, vertical = horizontal, unit: RadiusUnit = 'px', linked = true): RadiusConfig {
  const corners = {} as RadiusConfig['corners'];
  for (const corner of CORNER_NAMES) corners[corner] = { horizontal, vertical };
  return { unit, linked, corners };
}

function catchRadiusError(run: () => unknown): RadiusError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(RadiusError);
  return caught as RadiusError;
}

describe('radius constants and errors', () => {
  it('documents units, corner order and limits', () => {
    expect(RADIUS_UNITS).toEqual(['px', '%']);
    expect(CORNER_NAMES).toEqual(['topLeft', 'topRight', 'bottomRight', 'bottomLeft']);
    expect(RADIUS_LIMITS).toEqual({ px: 500, '%': 100 });
    expect(DEFAULT_RADIUS.unit).toBe('px');
    expect(DEFAULT_RADIUS.linked).toBe(true);
  });

  it('exposes name, code and message on RadiusError', () => {
    const error = new RadiusError('unit');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('RadiusError');
    expect(error.code).toBe('unit');
    expect(error.message.length).toBeGreaterThan(0);
    expect(new RadiusError('corner', 'Custom').message).toBe('Custom');
  });
});

describe('clampRadiusValue', () => {
  it('clamps and rounds per unit', () => {
    expect(clampRadiusValue(-10, 'px')).toBe(0);
    expect(clampRadiusValue(24.4, 'px')).toBe(24);
    expect(clampRadiusValue(24.5, 'px')).toBe(25);
    expect(clampRadiusValue(900, 'px')).toBe(500);
    expect(clampRadiusValue(150, '%')).toBe(100);
    expect(clampRadiusValue(Number.NaN, 'px')).toBe(0);
    expect(clampRadiusValue(Number.POSITIVE_INFINITY, '%')).toBe(0);
  });

  it('rejects unsupported units', () => {
    expect(catchRadiusError(() => clampRadiusValue(10, 'em' as unknown as RadiusUnit)).code).toBe('unit');
  });
});

describe('normalizeRadius', () => {
  it('clamps every corner, preserves the unit and does not mutate input', () => {
    const input: RadiusConfig = {
      unit: '%',
      linked: false,
      corners: {
        topLeft: { horizontal: -5, vertical: 150 },
        topRight: { horizontal: 33.6, vertical: Number.NaN },
        bottomRight: { horizontal: 50, vertical: 50 },
        bottomLeft: { horizontal: 0, vertical: 100 },
      },
    };
    const snapshot = cloneRadius(input);
    const result = normalizeRadius(input);
    expect(result).toEqual({
      unit: '%',
      linked: false,
      corners: {
        topLeft: { horizontal: 0, vertical: 100 },
        topRight: { horizontal: 34, vertical: 0 },
        bottomRight: { horizontal: 50, vertical: 50 },
        bottomLeft: { horizontal: 0, vertical: 100 },
      },
    });
    expect(input).toEqual(snapshot);
    expect(result.corners.topLeft).not.toBe(input.corners.topLeft);
  });

  it('rejects unsupported units and missing corners', () => {
    expect(catchRadiusError(() => normalizeRadius({ ...uniform(10), unit: 'rem' as unknown as RadiusUnit })).code).toBe('unit');
    const missing = { unit: 'px', linked: true, corners: { topLeft: { horizontal: 1, vertical: 1 } } } as unknown as RadiusConfig;
    expect(catchRadiusError(() => normalizeRadius(missing)).code).toBe('corner');
    const broken = { unit: 'px', linked: true, corners: { ...uniform(1).corners, topRight: null } } as unknown as RadiusConfig;
    expect(catchRadiusError(() => normalizeRadius(broken)).code).toBe('corner');
  });
});

describe('buildBorderRadiusCss', () => {
  it('builds the default single-value declaration', () => {
    expect(buildBorderRadiusValue(DEFAULT_RADIUS)).toBe('24px');
    expect(buildBorderRadiusCss(DEFAULT_RADIUS)).toBe('border-radius: 24px;');
  });

  it('uses the four-value shorthand when every corner is circular', () => {
    const config: RadiusConfig = {
      unit: 'px',
      linked: false,
      corners: {
        topLeft: { horizontal: 10, vertical: 10 },
        topRight: { horizontal: 20, vertical: 20 },
        bottomRight: { horizontal: 30, vertical: 30 },
        bottomLeft: { horizontal: 40, vertical: 40 },
      },
    };
    expect(buildBorderRadiusCss(config)).toBe('border-radius: 10px 20px 30px 40px;');
  });

  it('uses the slash syntax for elliptical corners', () => {
    const config: RadiusConfig = {
      unit: 'px',
      linked: false,
      corners: {
        topLeft: { horizontal: 10, vertical: 5 },
        topRight: { horizontal: 20, vertical: 5 },
        bottomRight: { horizontal: 30, vertical: 15 },
        bottomLeft: { horizontal: 40, vertical: 5 },
      },
    };
    expect(buildBorderRadiusValue(config)).toBe('10px 20px 30px 40px / 5px 5px 15px 5px');
    expect(buildBorderRadiusCss(config)).toBe(
      'border-radius: 10px 20px 30px 40px / 5px 5px 15px 5px;',
    );
  });

  it('writes the slash form when all corners share one elliptical radius', () => {
    expect(buildBorderRadiusValue(uniform(24, 12))).toBe('24px / 12px');
  });

  it('clamps values and appends the chosen unit', () => {
    const percent = uniform(150, 40, '%');
    expect(buildBorderRadiusCss(percent)).toBe('border-radius: 100% / 40%;');
    const huge = uniform(900);
    expect(buildBorderRadiusValue(huge)).toBe('500px');
  });
});

describe('unit, linking and corner updates', () => {
  it('changes unit and re-clamps values into the new range', () => {
    const px = uniform(120);
    const percent = setUnit(px, '%');
    expect(percent.unit).toBe('%');
    expect(percent.corners.topLeft).toEqual({ horizontal: 100, vertical: 100 });
    expect(setUnit(uniform(80, 40, '%'), 'px').corners.topLeft).toEqual({ horizontal: 80, vertical: 40 });
    expect(px.corners.topLeft).toEqual({ horizontal: 120, vertical: 120 });
    expect(catchRadiusError(() => setUnit(px, 'vw' as unknown as RadiusUnit)).code).toBe('unit');
  });

  it('links all corners to the top-left values and unlinks without changing them', () => {
    const unlinked: RadiusConfig = {
      unit: 'px',
      linked: false,
      corners: {
        topLeft: { horizontal: 10, vertical: 5 },
        topRight: { horizontal: 20, vertical: 20 },
        bottomRight: { horizontal: 30, vertical: 30 },
        bottomLeft: { horizontal: 40, vertical: 40 },
      },
    };
    const linked = setLinked(unlinked, true);
    expect(linked.linked).toBe(true);
    for (const corner of CORNER_NAMES) expect(linked.corners[corner]).toEqual({ horizontal: 10, vertical: 5 });
    const unlinkedAgain = setLinked(linked, false);
    expect(unlinkedAgain.linked).toBe(false);
    expect(unlinkedAgain.corners).toEqual(linked.corners);
    expect(unlinked.linked).toBe(false);
  });

  it('updates every corner while linked and only the named corner while unlinked', () => {
    const linked = updateCorner(uniform(24), 'bottomRight', { horizontal: 60 });
    for (const corner of CORNER_NAMES) expect(linked.corners[corner]).toEqual({ horizontal: 60, vertical: 24 });
    expect(buildBorderRadiusValue(linked)).toBe('60px / 24px');

    const base: RadiusConfig = {
      unit: 'px',
      linked: false,
      corners: {
        topLeft: { horizontal: 10, vertical: 10 },
        topRight: { horizontal: 20, vertical: 20 },
        bottomRight: { horizontal: 30, vertical: 30 },
        bottomLeft: { horizontal: 40, vertical: 40 },
      },
    };
    const updated = updateCorner(base, 'topRight', { vertical: 99.4, horizontal: 999 });
    expect(updated.corners.topRight).toEqual({ horizontal: 500, vertical: 99 });
    expect(updated.corners.topLeft).toEqual({ horizontal: 10, vertical: 10 });
    expect(updated.corners.bottomRight).toEqual({ horizontal: 30, vertical: 30 });
    expect(updated.corners.bottomLeft).toEqual({ horizontal: 40, vertical: 40 });
    expect(base.corners.topRight).toEqual({ horizontal: 20, vertical: 20 });
    expect(updateCorner(base, 'topLeft', {}).corners).toEqual(base.corners);
  });

  it('rejects unknown corners and leaves the source config untouched', () => {
    expect(
      catchRadiusError(() => updateCorner(uniform(10), 'middle' as unknown as Parameters<typeof updateCorner>[1], { horizontal: 1 })).code,
    ).toBe('corner');
    const config = uniform(24);
    const snapshot: CornerRadius = { ...config.corners.topLeft };
    updateCorner(config, 'topLeft', { horizontal: 80 });
    setLinked(config, false);
    setUnit(config, '%');
    expect(config.corners.topLeft).toEqual(snapshot);
  });
});
