import { describe, expect, it } from 'vitest';
import {
  CARD_HEIGHT_MM,
  CARD_WIDTH_DEFAULT_PX,
  CARD_WIDTH_MAX_PX,
  CARD_WIDTH_MIN_PX,
  CARD_WIDTH_MM,
  CSS_DPI,
  MM_PER_INCH,
  calibrationFromCardWidth,
  deviceResolution,
  dotPitchFromPpi,
  formatDensity,
  isValidDiagonal,
  ppiFromDiagonal,
} from '@/lib/dpi/screen';

const IDEAL_CARD_CSS_PX = (CARD_WIDTH_MM / MM_PER_INCH) * CSS_DPI;

describe('screen density constants', () => {
  it('uses the CSS reference density and ISO ID-1 card dimensions', () => {
    expect(CSS_DPI).toBe(96);
    expect(CARD_WIDTH_MM).toBe(85.6);
    expect(CARD_HEIGHT_MM).toBe(53.98);
    expect(MM_PER_INCH).toBe(25.4);
  });

  it('keeps the default calibration slider width inside its range', () => {
    expect(CARD_WIDTH_MIN_PX).toBe(160);
    expect(CARD_WIDTH_MAX_PX).toBe(760);
    expect(CARD_WIDTH_DEFAULT_PX).toBe(324);
    expect(CARD_WIDTH_DEFAULT_PX).toBeGreaterThanOrEqual(CARD_WIDTH_MIN_PX);
    expect(CARD_WIDTH_DEFAULT_PX).toBeLessThanOrEqual(CARD_WIDTH_MAX_PX);
  });
});

describe('deviceResolution', () => {
  it('multiplies logical screen pixels by the device pixel ratio', () => {
    expect(deviceResolution({ width: 2560, height: 1440 }, 1)).toEqual({
      width: 2560,
      height: 1440,
    });
    expect(deviceResolution({ width: 1920, height: 1080 }, 1.25)).toEqual({
      width: 2400,
      height: 1350,
    });
    expect(deviceResolution({ width: 1280, height: 720 }, 1.5)).toEqual({
      width: 1920,
      height: 1080,
    });
    expect(deviceResolution({ width: 1512, height: 982 }, 2)).toEqual({
      width: 3024,
      height: 1964,
    });
  });

  it('rounds fractional estimates to whole device pixels', () => {
    expect(deviceResolution({ width: 1366, height: 768 }, 1.25)).toEqual({
      width: 1708,
      height: 960,
    });
    expect(deviceResolution({ width: 375, height: 667 }, 2.625)).toEqual({
      width: 984,
      height: 1751,
    });
  });

  it('collapses unusable input to zero instead of leaking NaN or Infinity', () => {
    expect(deviceResolution({ width: 1440, height: 900 }, Number.NaN)).toEqual({
      width: 0,
      height: 0,
    });
    expect(deviceResolution({ width: 1440, height: 900 }, Infinity)).toEqual({
      width: 0,
      height: 0,
    });
    expect(deviceResolution({ width: 1440, height: 900 }, 0)).toEqual({ width: 0, height: 0 });
    expect(deviceResolution({ width: 1440, height: 900 }, -2)).toEqual({ width: 0, height: 0 });
    expect(deviceResolution({ width: -1440, height: Number.NaN }, 2)).toEqual({
      width: 0,
      height: 0,
    });
  });
});

describe('ppiFromDiagonal', () => {
  it('computes pixels per inch from the pixel diagonal and advertised size', () => {
    expect(ppiFromDiagonal(2560, 1440, 27)).toBeCloseTo(108.7855, 3);
    expect(ppiFromDiagonal(1920, 1080, 24)).toBeCloseTo(91.7878, 3);
    expect(ppiFromDiagonal(3840, 2160, 27)).toBeCloseTo(163.1783, 3);
    expect(ppiFromDiagonal(1366, 768, 15.6)).toBeCloseTo(100.4547, 3);
    expect(ppiFromDiagonal(2560, 1440, 27)).toBe(Math.hypot(2560, 1440) / 27);
  });

  it('accepts diagonal sizes at both inclusive bounds', () => {
    expect(ppiFromDiagonal(1280, 720, 3)).toBeCloseTo(Math.hypot(1280, 720) / 3, 10);
    expect(ppiFromDiagonal(1280, 720, 200)).toBeCloseTo(Math.hypot(1280, 720) / 200, 10);
    expect(isValidDiagonal(3)).toBe(true);
    expect(isValidDiagonal(200)).toBe(true);
  });

  it.each([
    ['diagonal below range', 1280, 720, 2.999],
    ['diagonal above range', 1280, 720, 200.001],
    ['zero diagonal', 1280, 720, 0],
    ['negative diagonal', 1280, 720, -27],
    ['NaN diagonal', 1280, 720, Number.NaN],
    ['infinite diagonal', 1280, 720, Infinity],
    ['zero width', 0, 720, 27],
    ['negative width', -1280, 720, 27],
    ['NaN width', Number.NaN, 720, 27],
    ['infinite width', Infinity, 720, 27],
    ['zero height', 1280, 0, 27],
    ['negative height', 1280, -720, 27],
    ['NaN height', 1280, Number.NaN, 27],
    ['infinite height', 1280, Infinity, 27],
  ])('returns null for %s', (_label, width, height, diagonal) => {
    expect(ppiFromDiagonal(width, height, diagonal)).toBeNull();
  });

  it('rejects out-of-range or non-finite diagonals in the shared validator', () => {
    for (const value of [2.999, 200.001, 0, -27, Number.NaN, Infinity, -Infinity]) {
      expect(isValidDiagonal(value)).toBe(false);
    }
  });
});

describe('calibrationFromCardWidth', () => {
  it('recovers 96 CSS PPI and 96 device PPI at the ideal width with DPR 1', () => {
    const result = calibrationFromCardWidth(IDEAL_CARD_CSS_PX, 1);
    expect(result).not.toBeNull();
    expect(result?.cssPpi).toBeCloseTo(96, 6);
    expect(result?.devicePpi).toBeCloseTo(96, 6);
    expect(result?.dotPitchMm).toBeCloseTo(25.4 / 96, 8);
  });

  it('doubles device PPI and halves dot pitch at DPR 2 without changing CSS PPI', () => {
    const result = calibrationFromCardWidth(IDEAL_CARD_CSS_PX, 2);
    expect(result).not.toBeNull();
    expect(result?.cssPpi).toBeCloseTo(96, 6);
    expect(result?.devicePpi).toBeCloseTo(192, 6);
    expect(result?.dotPitchMm).toBeCloseTo(25.4 / 192, 8);
  });

  it('derives density from the default slider width and from a 400 px calibration', () => {
    const fallback = calibrationFromCardWidth(CARD_WIDTH_DEFAULT_PX, 1);
    expect(fallback?.cssPpi).toBeCloseTo(96.1402, 4);
    expect(fallback?.devicePpi).toBeCloseTo(96.1402, 4);
    expect(fallback?.dotPitchMm).toBeCloseTo(0.2641975, 7);

    const wide = calibrationFromCardWidth(400, 2);
    expect(wide?.cssPpi).toBeCloseTo(118.6916, 4);
    expect(wide?.devicePpi).toBeCloseTo(237.3832, 4);
    expect(wide?.dotPitchMm).toBeCloseTo(0.107, 10);
  });

  it('keeps the CSS and device relationships exact for fractional ratios', () => {
    const result = calibrationFromCardWidth(324, 1.5);
    expect(result?.cssPpi).toBeCloseTo((324 * 25.4) / 85.6, 10);
    expect(result?.devicePpi).toBeCloseTo(((324 * 25.4) / 85.6) * 1.5, 10);
    expect(result?.dotPitchMm).toBeCloseTo(25.4 / (((324 * 25.4) / 85.6) * 1.5), 10);
    expect((result?.dotPitchMm ?? 0) * (result?.devicePpi ?? 0)).toBeCloseTo(25.4, 10);
  });

  it.each([0, -1, -324, Number.NaN, Infinity, -Infinity])(
    'returns null for unusable card width %s',
    (cardCssPx) => {
      expect(calibrationFromCardWidth(cardCssPx, 1)).toBeNull();
    },
  );

  it.each([0, -1, Number.NaN, Infinity, -Infinity])(
    'returns null for unusable device pixel ratio %s',
    (dpr) => {
      expect(calibrationFromCardWidth(324, dpr)).toBeNull();
    },
  );
});

describe('dotPitchFromPpi', () => {
  it('returns millimetres per pixel from a positive density', () => {
    expect(dotPitchFromPpi(96)).toBeCloseTo(0.2645833, 7);
    expect(dotPitchFromPpi(192)).toBeCloseTo(0.1322917, 7);
    expect(dotPitchFromPpi(108.78553926332337)).toBeCloseTo(0.2334869, 7);
  });

  it.each([0, -96, Number.NaN, Infinity, -Infinity])(
    'returns null for unusable density %s',
    (ppi) => {
      expect(dotPitchFromPpi(ppi)).toBeNull();
    },
  );
});

describe('formatDensity', () => {
  it('formats with one decimal place by default', () => {
    expect(formatDensity(96, 'en-US')).toBe('96.0');
    expect(formatDensity(108.7855, 'en-US')).toBe('108.8');
    expect(formatDensity(192, 'en-US')).toBe('192.0');
  });

  it('honours the requested number of fraction digits', () => {
    expect(formatDensity(108.7855, 'en-US', 2)).toBe('108.79');
    expect(formatDensity(91.7878, 'en-US', 2)).toBe('91.79');
    expect(formatDensity(0.2645833, 'en-US', 3)).toBe('0.265');
    expect(formatDensity(192, 'en-US', 0)).toBe('192');
    expect(formatDensity(108.7855, 'en-US', -2)).toBe('109');
  });

  it('uses locale-aware separators and grouping', () => {
    expect(formatDensity(108.7855, 'de-DE')).toBe('108,8');
    expect(formatDensity(108.7855, 'vi-VN', 1)).toBe('108,8');
    expect(formatDensity(1234.5, 'en-US', 1)).toBe('1,234.5');
  });

  it.each([Number.NaN, Infinity, -Infinity])('renders non-finite value %s as an em dash', (value) => {
    expect(formatDensity(value, 'en-US')).toBe('—');
    expect(formatDensity(value, 'de-DE', 2)).toBe('—');
  });
});
