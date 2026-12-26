import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  evaluateContrast,
  relativeLuminance,
  suggestAccessibleColor,
  truncateContrastRatio,
} from '@/lib/contrast/contrast';

const rgb = (r: number, g: number, b: number) => ({ r, g, b });
const black = rgb(0, 0, 0);
const white = rgb(255, 255, 255);

describe('WCAG contrast math', () => {
  it('computes relative luminance for black, white, and primaries', () => {
    expect(relativeLuminance(black)).toBe(0);
    expect(relativeLuminance(white)).toBeCloseTo(1, 12);
    expect(relativeLuminance(rgb(255, 0, 0))).toBeCloseTo(0.2126, 4);
    expect(relativeLuminance(rgb(0, 255, 0))).toBeCloseTo(0.7152, 4);
    expect(relativeLuminance(rgb(0, 0, 255))).toBeCloseTo(0.0722, 4);
    expect(relativeLuminance(rgb(118, 118, 118))).toBeCloseTo(0.181164, 5);
  });

  it('computes known contrast ratios symmetrically', () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 10);
    expect(contrastRatio(white, black)).toBeCloseTo(21, 10);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 12);
    expect(contrastRatio(rgb(118, 118, 118), white)).toBeCloseTo(4.5422, 3);
    expect(contrastRatio(rgb(255, 0, 0), black)).toBeCloseTo(5.252, 3);
    expect(contrastRatio(rgb(0, 0, 255), white)).toBeCloseTo(8.592, 3);
    expect(contrastRatio(rgb(231, 111, 81), white)).toBeCloseTo(3.12, 1);
  });

  it('evaluates WCAG AA and AAA thresholds for normal and large text', () => {
    expect(evaluateContrast(black, white)).toMatchObject({
      normal: { aa: true, aaa: true },
      large: { aa: true, aaa: true },
    });
    const gray = evaluateContrast(rgb(118, 118, 118), white);
    expect(gray.ratio).toBeCloseTo(4.5422, 3);
    expect(gray.normal).toEqual({ aa: true, aaa: false });
    expect(gray.large).toEqual({ aa: true, aaa: true });
    const lighterGray = evaluateContrast(rgb(119, 119, 119), white);
    expect(lighterGray.ratio).toBeLessThan(4.5);
    expect(lighterGray.normal).toEqual({ aa: false, aaa: false });
    expect(lighterGray.large).toEqual({ aa: true, aaa: false });
    const redOnBlack = evaluateContrast(rgb(255, 0, 0), black);
    expect(redOnBlack.normal).toEqual({ aa: true, aaa: false });
    expect(redOnBlack.large).toEqual({ aa: true, aaa: true });
    const whiteOnWhite = evaluateContrast(white, white);
    expect(whiteOnWhite.normal).toEqual({ aa: false, aaa: false });
    expect(whiteOnWhite.large).toEqual({ aa: false, aaa: false });
  });

  it('rejects invalid RGB channel values', () => {
    expect(() => relativeLuminance(rgb(256, 0, 0))).toThrow(RangeError);
    expect(() => contrastRatio(rgb(0, 0, 0), rgb(0, 0, -1))).toThrow(RangeError);
    expect(() => contrastRatio(rgb(0.5, 0, 0), white)).toThrow(RangeError);
  });

  it('truncates displayed ratios so a failing value never rounds up to a threshold', () => {
    const nearThreshold = contrastRatio(rgb(0, 111, 251), white);
    expect(nearThreshold).toBeLessThan(4.5);
    expect(nearThreshold).toBeGreaterThan(4.49);
    expect(truncateContrastRatio(nearThreshold)).toBe(4.49);
    expect(truncateContrastRatio(4.5)).toBe(4.5);
    expect(truncateContrastRatio(21)).toBe(21);
    expect(truncateContrastRatio(3.999)).toBe(3.99);
    expect(truncateContrastRatio(4.5422)).toBe(4.54);
  });
});

describe('accessible color suggestions', () => {
  it('returns the original foreground when it already meets the target', () => {
    expect(suggestAccessibleColor(black, white, 4.5)).toEqual(black);
    expect(suggestAccessibleColor(rgb(118, 118, 118), white, 4.5)).toEqual(rgb(118, 118, 118));
  });

  it('darkens a failing gray just enough to reach AA normal on white', () => {
    const suggestion = suggestAccessibleColor(rgb(153, 153, 153), white, 4.5)!;
    expect(suggestion).not.toBeNull();
    expect(suggestion.r).toBeLessThanOrEqual(119);
    expect(contrastRatio(suggestion, white)).toBeGreaterThanOrEqual(4.5);
    const slightlyLighter = rgb(suggestion.r + 1, suggestion.g + 1, suggestion.b + 1);
    expect(contrastRatio(slightlyLighter, white)).toBeLessThan(4.5);
  });

  it('moves toward black when white text fails on a bright background', () => {
    const suggestion = suggestAccessibleColor(white, rgb(255, 0, 0), 4.5)!;
    expect(suggestion).not.toBeNull();
    expect(contrastRatio(suggestion, rgb(255, 0, 0))).toBeGreaterThanOrEqual(4.5);
    expect(suggestion.r + suggestion.g + suggestion.b).toBeLessThan(255);
  });

  it('lightens dark text on a dark background toward white', () => {
    const background = rgb(20, 30, 40);
    const suggestion = suggestAccessibleColor(rgb(40, 50, 60), background, 4.5)!;
    expect(suggestion).not.toBeNull();
    expect(contrastRatio(suggestion, background)).toBeGreaterThanOrEqual(4.5);
    expect(suggestion.r + suggestion.g + suggestion.b).toBeGreaterThan(150);
  });

  it('returns null when neither black nor white can reach a strict target', () => {
    const midGray = rgb(119, 119, 119);
    expect(suggestAccessibleColor(midGray, midGray, 7)).toBeNull();
    expect(suggestAccessibleColor(white, rgb(118, 118, 118), 7)).toBeNull();
  });

  it('supports custom targets and validates the target value', () => {
    const suggestion = suggestAccessibleColor(rgb(153, 153, 153), white, 7)!;
    expect(suggestion).not.toBeNull();
    expect(contrastRatio(suggestion, white)).toBeGreaterThanOrEqual(7);
    expect(() => suggestAccessibleColor(black, white, 0)).toThrow(RangeError);
    expect(() => suggestAccessibleColor(black, white, Number.NaN)).toThrow(RangeError);
  });
});
