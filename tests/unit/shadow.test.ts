import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHADOW,
  SHADOW_LIMITS,
  SHADOW_MAX_LAYERS,
  SHADOW_MIN_LAYERS,
  ShadowError,
  addLayer,
  buildBoxShadowCss,
  buildBoxShadowValue,
  clampShadowValue,
  cloneShadow,
  normalizeLayers,
  removeLayer,
  sameShadow,
  updateLayer,
  type ShadowConfig,
  type ShadowLayer,
} from '@/lib/shadow/shadow';

function layer(partial: Partial<ShadowLayer> = {}): ShadowLayer {
  return {
    id: 'a',
    offsetX: 0,
    offsetY: 4,
    blur: 8,
    spread: 0,
    color: '#000000',
    inset: false,
    ...partial,
  };
}

function config(...layers: ShadowLayer[]): ShadowConfig {
  return { layers };
}

function catchShadowError(run: () => unknown): ShadowError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ShadowError);
  return caught as ShadowError;
}

describe('shadow constants and errors', () => {
  it('documents the layer bounds and limits', () => {
    expect(SHADOW_MIN_LAYERS).toBe(1);
    expect(SHADOW_MAX_LAYERS).toBe(6);
    expect(SHADOW_LIMITS.offsetX).toEqual({ min: -100, max: 100 });
    expect(SHADOW_LIMITS.blur).toEqual({ min: 0, max: 200 });
    expect(DEFAULT_SHADOW.layers).toHaveLength(2);
  });

  it('exposes name, code and message on ShadowError', () => {
    const error = new ShadowError('color');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ShadowError');
    expect(error.code).toBe('color');
    expect(error.message.length).toBeGreaterThan(0);
    expect(new ShadowError('layers', 'Custom').message).toBe('Custom');
  });
});

describe('clampShadowValue', () => {
  it('clamps and rounds each metric', () => {
    expect(clampShadowValue('offsetX', 150)).toBe(100);
    expect(clampShadowValue('offsetX', -150)).toBe(-100);
    expect(clampShadowValue('offsetY', 100.6)).toBe(100);
    expect(clampShadowValue('blur', -5)).toBe(0);
    expect(clampShadowValue('blur', 999)).toBe(200);
    expect(clampShadowValue('spread', 33.5)).toBe(34);
    expect(clampShadowValue('spread', -33.5)).toBe(-33);
  });

  it('falls back to zero for non-finite values', () => {
    expect(clampShadowValue('blur', Number.NaN)).toBe(0);
    expect(clampShadowValue('offsetX', Number.POSITIVE_INFINITY)).toBe(0);
    expect(clampShadowValue('spread', Number.NEGATIVE_INFINITY)).toBe(0);
  });
});

describe('normalizeLayers', () => {
  it('normalizes colors, clamps lengths and returns fresh objects', () => {
    const input = [
      layer({ id: ' first ', offsetX: -200, offsetY: 120, blur: -3, spread: 150, color: '#abc', inset: true }),
      layer({ id: 'second', offsetX: 12.6, offsetY: Number.NaN, blur: 500, spread: -12.4, color: ' ff0000 ' }),
    ];
    const snapshot = input.map((entry) => ({ ...entry }));
    const result = normalizeLayers(input);
    expect(result).toEqual([
      { id: 'first', offsetX: -100, offsetY: 100, blur: 0, spread: 100, color: '#AABBCC', inset: true },
      { id: 'second', offsetX: 13, offsetY: 0, blur: 200, spread: -12, color: '#FF0000', inset: false },
    ]);
    expect(input).toEqual(snapshot);
    expect(result[0]).not.toBe(input[0]);
  });

  it('rejects layer counts outside 1..6', () => {
    expect(normalizeLayers([layer()])).toHaveLength(1);
    const six = Array.from({ length: 6 }, (_, index) => layer({ id: `s${index}` }));
    expect(normalizeLayers(six)).toHaveLength(6);
    expect(catchShadowError(() => normalizeLayers([])).code).toBe('layers');
    expect(
      catchShadowError(() => normalizeLayers([...six, layer({ id: 'seven' })])).code,
    ).toBe('layers');
  });

  it('rejects duplicate or blank ids and invalid colors', () => {
    expect(catchShadowError(() => normalizeLayers([layer(), layer()])).code).toBe('layers');
    expect(catchShadowError(() => normalizeLayers([layer({ id: '  ' })])).code).toBe('layers');
    for (const color of ['red', '#12', '#1234', '#12345', '#12345678', 'rgb(0, 0, 0)', '']) {
      expect(catchShadowError(() => normalizeLayers([layer({ color })])).code).toBe('color');
    }
  });
});

describe('buildBoxShadowCss', () => {
  it('builds the default layered declaration', () => {
    expect(buildBoxShadowValue(DEFAULT_SHADOW)).toBe(
      '0px 14px 28px -8px #11231E, 0px 4px 8px 0px #52665F',
    );
    expect(buildBoxShadowCss(DEFAULT_SHADOW)).toBe(
      'box-shadow: 0px 14px 28px -8px #11231E, 0px 4px 8px 0px #52665F;',
    );
  });

  it('prefixes inset layers and normalizes colors', () => {
    const single = config(layer({ offsetX: -4, offsetY: 2, blur: 0, spread: 0, color: '#abc', inset: true }));
    expect(buildBoxShadowCss(single)).toBe('box-shadow: inset -4px 2px 0px 0px #AABBCC;');
  });

  it('clamps out-of-range values in the CSS output', () => {
    const wild = config(layer({ offsetX: 999, offsetY: -999, blur: -10, spread: 999, color: '#0f0' }));
    expect(buildBoxShadowValue(wild)).toBe('100px -100px 0px 100px #00FF00');
  });

  it('joins multiple layers in order', () => {
    const multi = config(
      layer({ id: 'a', offsetX: 1, offsetY: 2, blur: 3, spread: 4, color: '#111111' }),
      layer({ id: 'b', offsetX: 5, offsetY: 6, blur: 7, spread: 8, color: '#222222', inset: true }),
    );
    expect(buildBoxShadowValue(multi)).toBe(
      '1px 2px 3px 4px #111111, inset 5px 6px 7px 8px #222222',
    );
  });
});

describe('layer operations', () => {
  it('adds a layer copied from the last layer with a fresh id', () => {
    const base = config(layer({ id: 'shadow-1', offsetY: 10, blur: 20, color: '#11231E' }));
    const next = addLayer(base);
    expect(next.layers).toHaveLength(2);
    expect(next.layers[1]).toEqual({
      id: 'shadow-2',
      offsetX: 0,
      offsetY: 10,
      blur: 20,
      spread: 0,
      color: '#11231E',
      inset: false,
    });
    expect(base.layers).toHaveLength(1);
    expect(next.layers).not.toBe(base.layers);
  });

  it('applies explicit patch values and clamps them', () => {
    const base = config(layer({ id: 'shadow-2' }));
    const next = addLayer(base, { offsetX: 500, blur: -4, color: '#abc', inset: true });
    expect(next.layers[1]).toMatchObject({
      id: 'shadow-1',
      offsetX: 100,
      blur: 0,
      color: '#AABBCC',
      inset: true,
    });
  });

  it('throws when adding past the layer limit or with an invalid color', () => {
    const six = config(...Array.from({ length: 6 }, (_, index) => layer({ id: `s${index}` })));
    expect(catchShadowError(() => addLayer(six)).code).toBe('layers');
    expect(catchShadowError(() => addLayer(config(layer()), { color: 'red' })).code).toBe('color');
  });

  it('removes a layer by id without mutating the config', () => {
    const base = config(layer({ id: 'a' }), layer({ id: 'b' }), layer({ id: 'c' }));
    const next = removeLayer(base, 'b');
    expect(next.layers.map((entry) => entry.id)).toEqual(['a', 'c']);
    expect(base.layers.map((entry) => entry.id)).toEqual(['a', 'b', 'c']);
    expect(catchShadowError(() => removeLayer(config(layer({ id: 'a' })), 'a')).code).toBe('layers');
    expect(catchShadowError(() => removeLayer(base, 'missing')).code).toBe('layers');
  });

  it('updates a layer by id, clamps values and rejects unknown ids', () => {
    const base = config(layer({ id: 'a', color: '#000000' }), layer({ id: 'b', offsetY: 9 }));
    const next = updateLayer(base, 'a', { offsetX: 500, blur: -5, color: '#abc', inset: true });
    expect(next.layers[0]).toEqual({
      id: 'a',
      offsetX: 100,
      offsetY: 4,
      blur: 0,
      spread: 0,
      color: '#AABBCC',
      inset: true,
    });
    expect(next.layers[1]).toEqual(base.layers[1]);
    expect(base.layers[0]).toEqual(layer({ id: 'a', color: '#000000' }));
    expect(updateLayer(base, 'b', {}).layers[1]).toEqual(base.layers[1]);
    expect(catchShadowError(() => updateLayer(base, 'missing', { blur: 1 })).code).toBe('layers');
    expect(catchShadowError(() => updateLayer(base, 'a', { color: 'nope' })).code).toBe('color');
  });
});

describe('shadow helpers stay pure and deterministic', () => {
  it('clones and compares configs without shared references', () => {
    const copy = cloneShadow(DEFAULT_SHADOW);
    expect(copy).toEqual(DEFAULT_SHADOW);
    expect(copy.layers[0]).not.toBe(DEFAULT_SHADOW.layers[0]);
    expect(sameShadow(copy, DEFAULT_SHADOW)).toBe(true);
    const changed = updateLayer(copy, 'shadow-1', { blur: 99 });
    expect(sameShadow(changed, DEFAULT_SHADOW)).toBe(false);
    expect(DEFAULT_SHADOW.layers[0]!.blur).toBe(28);
    expect(buildBoxShadowCss(DEFAULT_SHADOW)).toBe(buildBoxShadowCss(DEFAULT_SHADOW));
  });
});
