import { describe, expect, it } from 'vitest';
import {
  COLOR_VISION_MATRICES,
  COLOR_VISION_TYPES,
  ColorVisionError,
  linearToSrgb,
  simulateAll,
  simulateColor,
  srgbToLinear,
  type ColorVisionType,
} from '@/lib/colorblind/colorblind';

function catchVisionError(run: () => unknown): ColorVisionError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ColorVisionError);
  return caught as ColorVisionError;
}

function channels(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

describe('color vision constants and errors', () => {
  it('lists the supported vision types in display order', () => {
    expect(COLOR_VISION_TYPES).toEqual([
      'normal',
      'protanopia',
      'deuteranopia',
      'tritanopia',
      'achromatopsia',
    ]);
    for (const type of COLOR_VISION_TYPES) {
      expect(COLOR_VISION_MATRICES[type]).toHaveLength(3);
      for (const row of COLOR_VISION_MATRICES[type]) expect(row).toHaveLength(3);
    }
  });

  it('exposes name, code and message on ColorVisionError', () => {
    const error = new ColorVisionError('color');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('ColorVisionError');
    expect(error.code).toBe('color');
    expect(error.message.length).toBeGreaterThan(0);
    expect(new ColorVisionError('type', 'Custom').message).toBe('Custom');
  });
});

describe('sRGB transfer functions', () => {
  it('decodes and encodes channels within rounding tolerance', () => {
    expect(srgbToLinear(0)).toBe(0);
    expect(srgbToLinear(255)).toBeCloseTo(1, 10);
    expect(linearToSrgb(0)).toBe(0);
    expect(linearToSrgb(1)).toBe(255);
    for (let channel = 0; channel <= 255; channel += 1) {
      expect(Math.abs(linearToSrgb(srgbToLinear(channel)) - channel)).toBeLessThanOrEqual(1);
    }
  });

  it('clamps out-of-range and non-finite linear values', () => {
    expect(linearToSrgb(-0.5)).toBe(0);
    expect(linearToSrgb(2)).toBe(255);
    expect(linearToSrgb(Number.NaN)).toBe(0);
    expect(linearToSrgb(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('simulateColor', () => {
  it('returns the canonical color unchanged for normal vision', () => {
    expect(simulateColor('#2A9D8F', 'normal')).toBe('#2A9D8F');
    expect(simulateColor('#abcdef', 'normal')).toBe('#ABCDEF');
    expect(simulateColor('#abc', 'normal')).toBe('#AABBCC');
    expect(simulateColor(' 2a9d8f ', 'normal')).toBe('#2A9D8F');
  });

  it('matches the published simulation values for primary colors', () => {
    expect(simulateColor('#FF0000', 'protanopia')).toBe('#6D5F00');
    expect(simulateColor('#00FF00', 'protanopia')).toBe('#FFE500');
    expect(simulateColor('#0000FF', 'protanopia')).toBe('#0059FF');
    expect(simulateColor('#FF0000', 'deuteranopia')).toBe('#A39000');
    expect(simulateColor('#00FF00', 'deuteranopia')).toBe('#EFD63A');
    expect(simulateColor('#0000FF', 'deuteranopia')).toBe('#003DFB');
    expect(simulateColor('#FF0000', 'tritanopia')).toBe('#FF000F');
    expect(simulateColor('#00FF00', 'tritanopia')).toBe('#00F7D9');
    expect(simulateColor('#0000FF', 'tritanopia')).toBe('#006B96');
    expect(simulateColor('#FF0000', 'achromatopsia')).toBe('#7F7F7F');
    expect(simulateColor('#00FF00', 'achromatopsia')).toBe('#DCDCDC');
    expect(simulateColor('#0000FF', 'achromatopsia')).toBe('#4C4C4C');
  });

  it('matches fixed values for a mixed color', () => {
    expect(simulateColor('#2A9D8F', 'protanopia')).toBe('#95948F');
    expect(simulateColor('#2A9D8F', 'deuteranopia')).toBe('#858890');
    expect(simulateColor('#2A9D8F', 'tritanopia')).toBe('#00A099');
    expect(simulateColor('#2A9D8F', 'achromatopsia')).toBe('#8D8D8D');
  });

  it('is deterministic and always returns valid clamped hex', () => {
    const samples = ['#E63946', '#F4A261', '#E9C46A', '#2A9D8F', '#3A86FF', '#8338EC', '#FFFFFF', '#000000'];
    for (const type of COLOR_VISION_TYPES) {
      for (const sample of samples) {
        const first = simulateColor(sample, type);
        expect(first).toMatch(/^#[0-9A-F]{6}$/);
        expect(simulateColor(sample, type)).toBe(first);
        expect(simulateColor(sample.toLowerCase(), type)).toBe(first);
      }
    }
  });

  it('produces grayscale for achromatopsia and preserves neutral colors', () => {
    const samples = ['#E63946', '#F4A261', '#E9C46A', '#2A9D8F', '#3A86FF', '#8338EC', '#808080', '#FFFFFF', '#000000'];
    for (const sample of samples) {
      const [r, g, b] = channels(simulateColor(sample, 'achromatopsia'));
      expect(r).toBe(g);
      expect(g).toBe(b);
    }
    expect(simulateColor('#FFFFFF', 'achromatopsia')).toBe('#FFFFFF');
    expect(simulateColor('#000000', 'achromatopsia')).toBe('#000000');
    expect(simulateColor('#808080', 'achromatopsia')).toBe('#808080');
    for (const type of COLOR_VISION_TYPES) {
      expect(simulateColor('#FFFFFF', type)).toBe('#FFFFFF');
      expect(simulateColor('#000000', type)).toBe('#000000');
    }
  });

  it('distinguishes red and green for protanopia and deuteranopia', () => {
    const redP = simulateColor('#FF0000', 'protanopia');
    const greenP = simulateColor('#FF0000', 'deuteranopia');
    expect(redP).not.toBe('#FF0000');
    expect(greenP).not.toBe('#FF0000');
    expect(simulateColor('#00FF00', 'protanopia')).not.toBe('#00FF00');
    expect(simulateColor('#00FF00', 'deuteranopia')).not.toBe('#00FF00');
  });

  it('rejects invalid colors and unsupported types', () => {
    for (const color of ['red', '#12', '#1234', '#12345678', 'rgb(0, 0, 0)', '', '#GGG']) {
      expect(catchVisionError(() => simulateColor(color, 'protanopia')).code).toBe('color');
    }
    expect(catchVisionError(() => simulateColor(7 as unknown as string, 'normal')).code).toBe('color');
    expect(catchVisionError(() => simulateColor('#FF0000', 'tetrachromacy' as unknown as ColorVisionType)).code).toBe('type');
  });
});

describe('simulateAll', () => {
  it('returns every supported type in order', () => {
    const all = simulateAll('#2A9D8F');
    expect(Object.keys(all)).toEqual([...COLOR_VISION_TYPES]);
    for (const type of COLOR_VISION_TYPES) {
      expect(all[type]).toBe(simulateColor('#2A9D8F', type));
    }
    expect(all.normal).toBe('#2A9D8F');
    expect(simulateAll('#2A9D8F')).toEqual(all);
  });

  it('propagates color validation errors', () => {
    expect(catchVisionError(() => simulateAll('not-a-color')).code).toBe('color');
  });
});
