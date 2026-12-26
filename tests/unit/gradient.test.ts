import { describe, expect, it } from 'vitest';
import {
  DEFAULT_GRADIENT,
  GRADIENT_MAX_STOPS,
  GRADIENT_MIN_STOPS,
  GRADIENT_PRESETS,
  GradientError,
  addStop,
  buildGradientCss,
  clampAngle,
  normalizeStops,
  removeStop,
  sortStops,
  updateStop,
  type GradientConfig,
  type GradientKind,
  type GradientStop,
} from '@/lib/gradient/gradient';

function stop(id: string, color: string, position: number): GradientStop {
  return { id, color, position };
}

function linear(stops: GradientStop[], angle = 135): GradientConfig {
  return { kind: 'linear', angle, stops };
}

function catchGradientError(run: () => unknown): GradientError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(GradientError);
  return caught as GradientError;
}

describe('gradient constants and errors', () => {
  it('documents the stop bounds and default gradient', () => {
    expect(GRADIENT_MIN_STOPS).toBe(2);
    expect(GRADIENT_MAX_STOPS).toBe(6);
    expect(DEFAULT_GRADIENT.kind).toBe('linear');
    expect(DEFAULT_GRADIENT.angle).toBe(135);
    expect(DEFAULT_GRADIENT.stops).toHaveLength(3);
    expect(buildGradientCss(DEFAULT_GRADIENT)).toBe(
      'linear-gradient(135deg, #FF9A8B 0%, #FF6A88 50%, #FF99AC 100%)',
    );
    expect(() => normalizeStops(DEFAULT_GRADIENT.stops)).not.toThrow();
  });

  it('exposes name, code and a default or custom message on GradientError', () => {
    const error = new GradientError('color');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('GradientError');
    expect(error.code).toBe('color');
    expect(error.message.length).toBeGreaterThan(0);

    const custom = new GradientError('stops', 'Custom message');
    expect(custom.code).toBe('stops');
    expect(custom.message).toBe('Custom message');
  });
});

describe('clampAngle', () => {
  it('wraps finite angles into 0..359 and rounds them', () => {
    expect(clampAngle(0)).toBe(0);
    expect(clampAngle(135)).toBe(135);
    expect(clampAngle(360)).toBe(0);
    expect(clampAngle(720)).toBe(0);
    expect(clampAngle(450)).toBe(90);
    expect(clampAngle(-90)).toBe(270);
    expect(clampAngle(-450)).toBe(270);
    expect(clampAngle(359.4)).toBe(359);
    expect(clampAngle(359.6)).toBe(0);
    expect(clampAngle(45.6)).toBe(46);
    expect(Object.is(clampAngle(-0), 0)).toBe(true);
  });

  it('falls back to zero for non-finite angles', () => {
    expect(clampAngle(Number.NaN)).toBe(0);
    expect(clampAngle(Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampAngle(Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe('normalizeStops', () => {
  it('normalizes colors, positions and ids without mutating the input', () => {
    const input: GradientStop[] = [
      { id: ' first ', color: '#abc', position: -20 },
      { id: 'second', color: ' ff0000 ', position: 150 },
      { id: 'third', color: '#0F8', position: Number.NaN },
      { id: 'fourth', color: '#123456', position: 33.4 },
      { id: 'fifth', color: '#abcdef', position: 33.5 },
    ];
    const snapshot = input.map((entry) => ({ ...entry }));
    const result = normalizeStops(input);

    expect(result).toEqual([
      { id: 'first', color: '#AABBCC', position: 0 },
      { id: 'second', color: '#FF0000', position: 100 },
      { id: 'third', color: '#00FF88', position: 0 },
      { id: 'fourth', color: '#123456', position: 33 },
      { id: 'fifth', color: '#ABCDEF', position: 34 },
    ]);
    expect(input).toEqual(snapshot);
    expect(result).not.toBe(input);
    expect(result[0]).not.toBe(input[0]);
  });

  it('accepts between two and six stops and rejects counts outside the bounds', () => {
    const two = [stop('a', '#000000', 0), stop('b', '#FFFFFF', 100)];
    const six = Array.from({ length: 6 }, (_, index) =>
      stop(`s${index}`, '#000000', index * 20),
    );
    const seven = Array.from({ length: 7 }, (_, index) =>
      stop(`s${index}`, '#000000', index * 10),
    );
    expect(normalizeStops(two)).toHaveLength(2);
    expect(normalizeStops(six)).toHaveLength(6);
    expect(catchGradientError(() => normalizeStops([stop('a', '#000000', 0)])).code).toBe('stops');
    expect(catchGradientError(() => normalizeStops([])).code).toBe('stops');
    expect(catchGradientError(() => normalizeStops(seven)).code).toBe('stops');
  });

  it('rejects duplicate or blank ids and invalid opaque HEX colors', () => {
    expect(
      catchGradientError(() =>
        normalizeStops([stop('a', '#000000', 0), stop('a', '#FFFFFF', 100)]),
      ).code,
    ).toBe('stops');
    expect(
      catchGradientError(() =>
        normalizeStops([stop('a', '#000000', 0), stop('   ', '#FFFFFF', 100)]),
      ).code,
    ).toBe('stops');

    const invalidColors = ['red', '#12', '#1234', '#12345', '#12345678', 'rgb(0, 0, 0)', ''];
    for (const color of invalidColors) {
      expect(
        catchGradientError(() =>
          normalizeStops([stop('a', '#000000', 0), stop('b', color, 100)]),
        ).code,
      ).toBe('color');
    }
  });
});

describe('sortStops', () => {
  it('sorts by position without mutating and keeps ties in input order', () => {
    const stops = [
      stop('late', '#000000', 100),
      stop('tieA', '#111111', 50),
      stop('early', '#222222', 0),
      stop('tieB', '#333333', 50),
      stop('mid', '#444444', 25),
    ];
    const sorted = sortStops(stops);
    expect(sorted.map((entry) => entry.id)).toEqual(['early', 'mid', 'tieA', 'tieB', 'late']);
    expect(stops.map((entry) => entry.id)).toEqual(['late', 'tieA', 'early', 'tieB', 'mid']);
    expect(sorted).not.toBe(stops);
  });
});

describe('buildGradientCss', () => {
  it('builds a linear gradient with sorted, normalized stops and a clamped angle', () => {
    const config: GradientConfig = {
      kind: 'linear',
      angle: 405,
      stops: [
        { id: 'end', color: '#00f', position: 120 },
        { id: 'start', color: '#f00', position: -10 },
        { id: 'middle', color: '#0f0', position: 50 },
      ],
    };
    expect(buildGradientCss(config)).toBe(
      'linear-gradient(45deg, #FF0000 0%, #00FF00 50%, #0000FF 100%)',
    );
  });

  it('builds radial and conic gradients', () => {
    const stops = [stop('a', '#000000', 0), stop('b', '#FFFFFF', 100)];
    expect(buildGradientCss({ kind: 'radial', angle: 405, stops })).toBe(
      'radial-gradient(circle at center, #000000 0%, #FFFFFF 100%)',
    );
    expect(buildGradientCss({ kind: 'conic', angle: 450, stops })).toBe(
      'conic-gradient(from 90deg, #000000 0%, #FFFFFF 100%)',
    );
    expect(buildGradientCss({ kind: 'conic', angle: -90, stops })).toBe(
      'conic-gradient(from 270deg, #000000 0%, #FFFFFF 100%)',
    );
  });

  it('keeps stop order stable for equal positions', () => {
    const stops = [
      stop('a', '#111111', 50),
      stop('b', '#222222', 50),
      stop('c', '#333333', 0),
      stop('d', '#444444', 100),
    ];
    expect(buildGradientCss(linear(stops, 0))).toBe(
      'linear-gradient(0deg, #333333 0%, #111111 50%, #222222 50%, #444444 100%)',
    );
  });

  it('clamps positions in the CSS output', () => {
    const stops = [stop('a', '#000000', -50), stop('b', '#FFFFFF', 250)];
    expect(buildGradientCss(linear(stops, 90))).toBe(
      'linear-gradient(90deg, #000000 0%, #FFFFFF 100%)',
    );
  });

  it('rejects unsupported kinds, invalid colors, bad counts and duplicate ids', () => {
    const stops = [stop('a', '#000000', 0), stop('b', '#FFFFFF', 100)];
    expect(
      catchGradientError(() =>
        buildGradientCss({ kind: 'spiral' as unknown as GradientKind, angle: 0, stops }),
      ).code,
    ).toBe('kind');
    expect(
      catchGradientError(() =>
        buildGradientCss(linear([stop('a', '#000000', 0), stop('b', 'not-a-color', 100)])),
      ).code,
    ).toBe('color');
    expect(catchGradientError(() => buildGradientCss(linear([stop('a', '#000000', 0)]))).code).toBe(
      'stops',
    );
    expect(
      catchGradientError(() =>
        buildGradientCss(linear([stop('a', '#000000', 0), stop('a', '#FFFFFF', 100)])),
      ).code,
    ).toBe('stops');
  });
});

describe('GRADIENT_PRESETS', () => {
  it('provides six uniquely identified, valid presets', () => {
    expect(GRADIENT_PRESETS.map((preset) => preset.id)).toEqual([
      'sunset',
      'ocean',
      'aurora',
      'peach',
      'midnight',
      'lime',
    ]);

    const ids = new Set<string>();
    for (const preset of GRADIENT_PRESETS) {
      expect(preset.id.length).toBeGreaterThan(0);
      expect(ids.has(preset.id)).toBe(false);
      ids.add(preset.id);
      expect(preset.config.stops.length).toBeGreaterThanOrEqual(GRADIENT_MIN_STOPS);
      expect(preset.config.stops.length).toBeLessThanOrEqual(GRADIENT_MAX_STOPS);
      const normalized = normalizeStops(preset.config.stops);
      expect(normalized).toEqual(preset.config.stops);
      expect(buildGradientCss(preset.config)).toContain(`${normalized[0]!.color} 0%`);
    }
  });
});

describe('addStop', () => {
  const base = linear([stop('a', '#000000', 0), stop('b', '#FFFFFF', 100)]);

  it('adds an interpolated stop at the midpoint of the largest gap', () => {
    const next = addStop(base);
    expect(next.stops).toHaveLength(3);
    expect(next.stops[2]).toEqual({ id: 'stop-1', color: '#808080', position: 50 });
    expect(next.kind).toBe('linear');
    expect(next.angle).toBe(135);
    expect(base.stops).toHaveLength(2);
    expect(next.stops).not.toBe(base.stops);
  });

  it('picks the largest internal gap and interpolates the color at the new position', () => {
    const uneven = linear([
      stop('a', '#000000', 0),
      stop('b', '#000000', 20),
      stop('c', '#FFFFFF', 100),
    ]);
    expect(addStop(uneven).stops[3]).toEqual({
      id: 'stop-1',
      color: '#808080',
      position: 60,
    });
    expect(addStop(base, { position: 25 }).stops[2]).toEqual({
      id: 'stop-1',
      color: '#404040',
      position: 25,
    });
  });

  it('honors explicit id, color and position and normalizes them', () => {
    const custom = addStop(base, { id: 'custom', color: '#abc', position: 150 });
    expect(custom.stops[2]).toEqual({ id: 'custom', color: '#AABBCC', position: 100 });

    const clamped = addStop(base, { position: -25 });
    expect(clamped.stops[2]!.position).toBe(0);
    expect(clamped.stops[2]!.color).toBe('#000000');
  });

  it('generates a unique sequential id that skips existing ids', () => {
    const occupied = linear([stop('stop-1', '#000000', 0), stop('stop-2', '#FFFFFF', 100)]);
    expect(addStop(occupied).stops[2]!.id).toBe('stop-3');

    const gap = linear([stop('stop-1', '#000000', 0), stop('stop-3', '#FFFFFF', 100)]);
    expect(addStop(gap).stops[2]!.id).toBe('stop-2');

    expect(addStop(base, { id: '   ' }).stops[2]!.id).toBe('stop-1');
  });

  it('interpolates edge positions with the nearest end color', () => {
    const inset = linear([stop('a', '#000000', 30), stop('b', '#FFFFFF', 70)], 0);
    expect(addStop(inset, { position: 10 }).stops[2]!.color).toBe('#000000');
    expect(addStop(inset, { position: 90 }).stops[2]!.color).toBe('#FFFFFF');
  });

  it('throws at the stop limit or for invalid explicit values', () => {
    const six = Array.from({ length: 6 }, (_, index) =>
      stop(`s${index}`, '#000000', index * 20),
    );
    expect(catchGradientError(() => addStop(linear(six))).code).toBe('stops');
    expect(catchGradientError(() => addStop(base, { color: 'red' })).code).toBe('color');
    expect(catchGradientError(() => addStop(base, { id: 'a' })).code).toBe('stops');
    expect(
      catchGradientError(() => addStop(linear([stop('a', 'nope', 0), stop('b', '#FFFFFF', 100)])))
        .code,
    ).toBe('color');
  });
});

describe('removeStop', () => {
  const config = linear([
    stop('a', '#000000', 0),
    stop('b', '#FF0000', 50),
    stop('c', '#FFFFFF', 100),
  ]);

  it('removes a stop by id without mutating the config', () => {
    const next = removeStop(config, 'b');
    expect(next.stops.map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(config.stops.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(next).not.toBe(config);
    expect(next.stops).not.toBe(config.stops);
  });

  it('throws at the minimum stop count or for an unknown id', () => {
    const two = removeStop(config, 'b');
    expect(two.stops).toHaveLength(2);
    expect(catchGradientError(() => removeStop(two, 'a')).code).toBe('stops');
    expect(catchGradientError(() => removeStop(config, 'missing')).code).toBe('stops');
  });
});

describe('updateStop', () => {
  const config = linear([
    stop('a', '#000000', 0),
    stop('b', '#FF0000', 50),
    stop('c', '#FFFFFF', 100),
  ]);

  it('updates color and position by id and normalizes the values', () => {
    const next = updateStop(config, 'b', { color: '#abc', position: 150 });
    expect(next.stops[1]).toEqual({ id: 'b', color: '#AABBCC', position: 100 });
    expect(next.stops[0]).toEqual(config.stops[0]);
    expect(next.stops[2]).toEqual(config.stops[2]);
    expect(config.stops[1]).toEqual(stop('b', '#FF0000', 50));
    expect(next).not.toBe(config);
    expect(next.stops).not.toBe(config.stops);

    expect(updateStop(config, 'b', {}).stops[1]).toEqual(config.stops[1]);
    expect(updateStop(config, 'b', { position: -5 }).stops[1]).toEqual({
      id: 'b',
      color: '#FF0000',
      position: 0,
    });
    expect(updateStop(config, 'b', { position: Number.NaN }).stops[1]!.position).toBe(0);
    expect(updateStop(config, 'b', { position: 33.6 }).stops[1]!.position).toBe(34);
  });

  it('throws for an unknown id or an invalid color', () => {
    expect(catchGradientError(() => updateStop(config, 'missing', { position: 10 })).code).toBe(
      'stops',
    );
    expect(catchGradientError(() => updateStop(config, 'b', { color: 'red' })).code).toBe('color');
    expect(catchGradientError(() => updateStop(config, 'b', { color: '#1234' })).code).toBe(
      'color',
    );
  });
});

describe('gradient helpers stay pure and deterministic', () => {
  it('leaves preset configs untouched across add, update and remove operations', () => {
    const preset = GRADIENT_PRESETS[0]!;
    const before = preset.config.stops.map((entry) => ({ ...entry }));
    const added = addStop(preset.config);
    const addedId = added.stops[added.stops.length - 1]!.id;
    const updated = updateStop(added, addedId, { position: 10 });
    const removed = removeStop(updated, addedId);

    expect(removed.stops).toEqual(before);
    expect(preset.config.stops).toEqual(before);
    expect(addStop(preset.config)).toEqual(added);
    expect(updateStop(added, addedId, { position: 10 })).toEqual(updated);
  });
});
