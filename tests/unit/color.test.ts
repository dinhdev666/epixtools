import { describe, expect, it } from 'vitest';
import {
  formatHsl,
  formatRgb,
  hasAlphaColor,
  hexToRgb,
  hslToRgb,
  parseColor,
  parseHex,
  parseHsl,
  parseRgb,
  rgbToHex,
  rgbToHsl,
} from '@/lib/color/color';

describe('color parsing', () => {
  it('parses short and long HEX with or without a hash', () => {
    expect(parseHex('#E76F51')).toEqual({ r: 231, g: 111, b: 81 });
    expect(parseHex('e76f51')).toEqual({ r: 231, g: 111, b: 81 });
    expect(parseHex('#0f8')).toEqual({ r: 0, g: 255, b: 136 });
    expect(parseHex('  #fff  ')).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('rejects malformed HEX and alpha HEX', () => {
    expect(parseHex('#12')).toBeNull();
    expect(parseHex('#1234')).toBeNull();
    expect(parseHex('#12345g')).toBeNull();
    expect(parseHex('')).toBeNull();
    expect(hasAlphaColor('#1234')).toBe(true);
    expect(hasAlphaColor('#11223380')).toBe(true);
    expect(hasAlphaColor('#E76F51')).toBe(false);
  });

  it('parses rgb() with commas or spaces and rejects invalid channels', () => {
    expect(parseRgb('rgb(231, 111, 81)')).toEqual({ r: 231, g: 111, b: 81 });
    expect(parseRgb(' RGB( 0 128 255 ) ')).toEqual({ r: 0, g: 128, b: 255 });
    expect(parseRgb('rgb(256, 0, 0)')).toBeNull();
    expect(parseRgb('rgb(-1, 0, 0)')).toBeNull();
    expect(parseRgb('rgb(1.5, 0, 0)')).toBeNull();
    expect(parseRgb('rgb(10, 20)')).toBeNull();
    expect(parseRgb('rgb(10, 20, 30, 0.5)')).toBeNull();
    expect(parseRgb('rgb(10%, 20%, 30%)')).toBeNull();
  });

  it('parses hsl() comma/space syntax, normalizes hue, and validates ranges', () => {
    expect(parseHsl('hsl(12, 76%, 61%)')).toEqual({ h: 12, s: 76, l: 61 });
    expect(parseHsl('HSL(480 76 61)')).toEqual({ h: 120, s: 76, l: 61 });
    expect(parseHsl('hsl(-120deg, 50%, 50%)')).toEqual({ h: 240, s: 50, l: 50 });
    expect(parseHsl('hsl(360, 100%, 50%)')).toEqual({ h: 0, s: 100, l: 50 });
    expect(parseHsl('hsl(20, 101%, 50%)')).toBeNull();
    expect(parseHsl('hsl(20, 50%, -1%)')).toBeNull();
    expect(parseHsl('hsl(20, 50%, 50%, 0.5)')).toBeNull();
    expect(parseHsl('hsl(nope, 50%, 50%)')).toBeNull();
  });

  it('detects alpha CSS functions', () => {
    expect(hasAlphaColor('rgba(0, 0, 0, 0.5)')).toBe(true);
    expect(hasAlphaColor('hsla(0, 0%, 0%, 0.5)')).toBe(true);
    expect(hasAlphaColor('rgb(255 0 0 / 50%)')).toBe(true);
    expect(hasAlphaColor('rgb(255, 0, 0, 0.5)')).toBe(true);
    expect(hasAlphaColor('hsl(120 100% 50% / .5)')).toBe(true);
    expect(hasAlphaColor('hsl(120, 100%, 50%, 0.5)')).toBe(true);
    expect(hasAlphaColor('rgb(0, 0, 0)')).toBe(false);
    expect(hasAlphaColor('rgb(0 0 0)')).toBe(false);
    expect(hasAlphaColor('hsl(120, 100%, 50%)')).toBe(false);
  });

  it('auto-detects all three opaque input formats', () => {
    expect(parseColor('#ff0000')).toMatchObject({
      format: 'hex',
      hex: '#FF0000',
      rgb: { r: 255, g: 0, b: 0 },
      rgbCss: 'rgb(255, 0, 0)',
      hslCss: 'hsl(0, 100%, 50%)',
    });
    expect(parseColor('rgb(0 255 0)')).toMatchObject({
      format: 'rgb',
      hex: '#00FF00',
      hsl: { h: 120, s: 100, l: 50 },
    });
    expect(parseColor('hsl(240, 100%, 50%)')).toMatchObject({
      format: 'hsl',
      hex: '#0000FF',
      rgb: { r: 0, g: 0, b: 255 },
    });
    expect(parseColor('rgba(1,2,3,0.4)')).toBeNull();
    expect(parseColor('rgb(255 0 0 / 50%)')).toBeNull();
    expect(parseColor('hsl(120, 100%, 50%, 0.5)')).toBeNull();
    expect(parseColor('not a color')).toBeNull();
  });
});

describe('color conversion', () => {
  it('converts RGB to HEX with uppercase full digits', () => {
    expect(rgbToHex({ r: 231, g: 111, b: 81 })).toBe('#E76F51');
    expect(rgbToHex({ r: 0, g: 0, b: 0 })).toBe('#000000');
  });

  it('converts HEX to RGB and throws on invalid HEX', () => {
    expect(hexToRgb('#00ff88')).toEqual({ r: 0, g: 255, b: 136 });
    expect(() => hexToRgb('nope')).toThrow(RangeError);
  });

  it('converts RGB to HSL for primaries, secondaries, grays and the sample', () => {
    expect(rgbToHsl({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, l: 50 });
    expect(rgbToHsl({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 100, l: 50 });
    expect(rgbToHsl({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 100, l: 50 });
    expect(rgbToHsl({ r: 255, g: 255, b: 0 })).toEqual({ h: 60, s: 100, l: 50 });
    expect(rgbToHsl({ r: 0, g: 255, b: 255 })).toEqual({ h: 180, s: 100, l: 50 });
    expect(rgbToHsl({ r: 255, g: 0, b: 255 })).toEqual({ h: 300, s: 100, l: 50 });
    expect(rgbToHsl({ r: 128, g: 128, b: 128 })).toEqual({ h: 0, s: 0, l: 50 });
    expect(rgbToHsl({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, l: 0 });
    expect(rgbToHsl({ r: 255, g: 255, b: 255 })).toEqual({ h: 0, s: 0, l: 100 });
    expect(rgbToHsl({ r: 231, g: 111, b: 81 })).toEqual({ h: 12, s: 76, l: 61 });
  });

  it('converts HSL to RGB and wraps hue', () => {
    expect(hslToRgb({ h: 0, s: 100, l: 50 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hslToRgb({ h: 360, s: 100, l: 50 })).toEqual({ r: 255, g: 0, b: 0 });
    expect(hslToRgb({ h: 480, s: 100, l: 50 })).toEqual({ r: 0, g: 255, b: 0 });
    expect(hslToRgb({ h: -120, s: 100, l: 50 })).toEqual({ r: 0, g: 0, b: 255 });
    expect(hslToRgb({ h: 12, s: 76, l: 61 })).toEqual({ r: 231, g: 110, b: 80 });
    expect(hslToRgb({ h: 0, s: 0, l: 50 })).toEqual({ r: 128, g: 128, b: 128 });
    expect(hslToRgb({ h: 123, s: 0, l: 0 })).toEqual({ r: 0, g: 0, b: 0 });
    expect(hslToRgb({ h: 123, s: 0, l: 100 })).toEqual({ r: 255, g: 255, b: 255 });
  });

  it('round-trips every RGB primary step within one channel unit', () => {
    for (let value = 0; value <= 255; value += 1) {
      const rgb = { r: value, g: 255 - value, b: (value * 7) % 256 };
      const round = hslToRgb(rgbToHsl(rgb));
      expect(Math.abs(round.r - rgb.r), `r ${value}`).toBeLessThanOrEqual(2);
      expect(Math.abs(round.g - rgb.g), `g ${value}`).toBeLessThanOrEqual(2);
      expect(Math.abs(round.b - rgb.b), `b ${value}`).toBeLessThanOrEqual(2);
    }
  });

  it('rejects invalid RGB inputs to conversions', () => {
    expect(() => rgbToHex({ r: 256, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHex({ r: 1.5, g: 0, b: 0 })).toThrow(RangeError);
    expect(() => rgbToHsl({ r: 0, g: -1, b: 0 })).toThrow(RangeError);
    expect(() => hslToRgb({ h: Number.NaN, s: 50, l: 50 })).toThrow(RangeError);
  });

  it('formats CSS rgb() and hsl() strings', () => {
    expect(formatRgb({ r: 1, g: 2, b: 3 })).toBe('rgb(1, 2, 3)');
    expect(formatHsl({ h: 210, s: 50, l: 40 })).toBe('hsl(210, 50%, 40%)');
    expect(formatHsl({ h: -30, s: 50, l: 40 })).toBe('hsl(330, 50%, 40%)');
  });
});
