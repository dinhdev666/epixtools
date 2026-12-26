import { describe, expect, it } from 'vitest';
import { hsvToRgb, rgbToHsv } from '@/lib/color/hsv';

const rgb = (r: number, g: number, b: number) => ({ r, g, b });
const hsv = (h: number, s: number, v: number) => ({ h, s, v });

describe('HSV picker conversion', () => {
  it('converts primaries, grays, black, and white from RGB to HSV', () => {
    expect(rgbToHsv(rgb(255, 0, 0))).toEqual(hsv(0, 100, 100));
    expect(rgbToHsv(rgb(0, 255, 0))).toEqual(hsv(120, 100, 100));
    expect(rgbToHsv(rgb(0, 0, 255))).toEqual(hsv(240, 100, 100));
    expect(rgbToHsv(rgb(255, 255, 0))).toEqual(hsv(60, 100, 100));
    expect(rgbToHsv(rgb(0, 0, 0))).toEqual(hsv(0, 0, 0));
    expect(rgbToHsv(rgb(255, 255, 255))).toEqual(hsv(0, 0, 100));
    const gray = rgbToHsv(rgb(128, 128, 128));
    expect(gray.h).toBe(0);
    expect(gray.s).toBe(0);
    expect(gray.v).toBeCloseTo(50.196, 3);
  });

  it('converts HSV including fractional hue, saturation, and value', () => {
    expect(hsvToRgb(hsv(0, 100, 100))).toEqual(rgb(255, 0, 0));
    expect(hsvToRgb(hsv(120, 100, 100))).toEqual(rgb(0, 255, 0));
    expect(hsvToRgb(hsv(240, 100, 100))).toEqual(rgb(0, 0, 255));
    expect(hsvToRgb(hsv(60, 100, 100))).toEqual(rgb(255, 255, 0));
    expect(hsvToRgb(hsv(0, 0, 0))).toEqual(rgb(0, 0, 0));
    expect(hsvToRgb(hsv(240, 0, 100))).toEqual(rgb(255, 255, 255));
    expect(hsvToRgb(hsv(0, 0, 50))).toEqual(rgb(128, 128, 128));
    expect(hsvToRgb(hsv(360, 100, 100))).toEqual(rgb(255, 0, 0));
    expect(hsvToRgb(hsv(-120, 100, 100))).toEqual(rgb(0, 0, 255));
    expect(hsvToRgb(hsv(30, 100, 100))).toEqual(rgb(255, 128, 0));
  });

  it('round-trips representative colors through RGB and HSV', () => {
    for (const color of [
      rgb(231, 111, 81),
      rgb(17, 35, 30),
      rgb(0, 128, 255),
      rgb(182, 248, 79),
      rgb(128, 128, 128),
    ]) {
      expect(hsvToRgb(rgbToHsv(color))).toEqual(color);
    }
  });
});
