import { describe, expect, it } from 'vitest';
import {
  WATERMARK_DEFAULT_SETTINGS,
  WATERMARK_TEXT_MAX_LENGTH,
  WatermarkError,
  assertWatermarkSettings,
  clampWatermarkQuality,
  fontSizePixels,
  isWatermarkPosition,
  logoDisplaySize,
  layoutWatermark,
  normalizeWatermarkSettings,
  validateWatermarkSettings,
  watermarkFilename,
} from '@/lib/watermark/watermark';
import type { WatermarkPosition, WatermarkSettings } from '@/lib/watermark/watermark';

function settings(overrides: Partial<WatermarkSettings> = {}): WatermarkSettings {
  return { ...WATERMARK_DEFAULT_SETTINGS, text: 'EpixTools', ...overrides };
}

describe('watermark settings', () => {
  it('normalizes text, color and numeric bounds', () => {
    const result = normalizeWatermarkSettings({
      text: '  Hello  ',
      color: '#abc',
      opacity: 140,
      fontSize: 0,
      logoScale: 999,
      logoOpacity: -5,
      position: 'top-left',
    });
    expect(result.text).toBe('Hello');
    expect(result.color).toBe('#AABBCC');
    expect(result.opacity).toBe(100);
    expect(result.fontSize).toBe(1);
    expect(result.logoScale).toBe(60);
    expect(result.logoOpacity).toBe(0);
    expect(result.position).toBe('top-left');
  });

  it('falls back to defaults for invalid fields', () => {
    const result = normalizeWatermarkSettings({
      color: 'not-a-color',
      opacity: Number.NaN,
      fontSize: Number.POSITIVE_INFINITY,
      position: 'nowhere' as WatermarkPosition,
    });
    expect(result.color).toBe('#FFFFFF');
    expect(result.opacity).toBe(WATERMARK_DEFAULT_SETTINGS.opacity);
    expect(result.fontSize).toBe(WATERMARK_DEFAULT_SETTINGS.fontSize);
    expect(result.position).toBe('bottom-right');
    expect(normalizeWatermarkSettings().text).toBe('');
  });

  it('validates empty input, long text and colors', () => {
    expect(validateWatermarkSettings(settings({ text: '' }), false)).toBe('empty');
    expect(validateWatermarkSettings(settings({ text: '' }), true)).toBeNull();
    expect(
      validateWatermarkSettings(settings({ text: 'x'.repeat(WATERMARK_TEXT_MAX_LENGTH + 1) }), true),
    ).toBe('text');
    expect(validateWatermarkSettings(settings({ color: 'red' }), true)).toBe('color');
    expect(validateWatermarkSettings(settings(), false)).toBeNull();
    expect(() =>
      assertWatermarkSettings(settings({ text: 'x'.repeat(WATERMARK_TEXT_MAX_LENGTH + 1) }), true),
    ).toThrow(WatermarkError);
  });

  it('recognizes only the nine anchors', () => {
    expect(isWatermarkPosition('center')).toBe(true);
    expect(isWatermarkPosition('middle-center')).toBe(false);
    expect(isWatermarkPosition(null)).toBe(false);
  });

  it('clamps output quality', () => {
    expect(clampWatermarkQuality(undefined)).toBe(90);
    expect(clampWatermarkQuality(10)).toBe(40);
    expect(clampWatermarkQuality(250)).toBe(100);
  });
});

describe('watermark geometry', () => {
  it('derives font pixels from the shorter side', () => {
    expect(fontSizePixels(1000, 500, 10)).toBe(50);
    expect(fontSizePixels(10, 10, 0.1)).toBe(1);
    expect(fontSizePixels(400, 800, 200)).toBe(120);
  });

  it('scales the logo proportionally and caps it to the image', () => {
    expect(logoDisplaySize(1000, 800, 200, 100, 20)).toEqual({ width: 200, height: 100 });
    expect(logoDisplaySize(1000, 100, 100, 100, 50)).toEqual({ width: 100, height: 100 });
    expect(logoDisplaySize(1000, 600, 100, 500, 20)).toEqual({ width: 120, height: 600 });
  });

  const text = { width: 80, height: 20 };
  const logo = { width: 100, height: 50 };
  const base = { imageWidth: 1000, imageHeight: 800, margin: 10, gap: 5, text, logo };

  it('anchors the group in all nine positions', () => {
    const cases: Array<[WatermarkPosition, number, number]> = [
      ['top-left', 10, 10],
      ['top-center', 450, 10],
      ['top-right', 890, 10],
      ['middle-left', 10, 363],
      ['center', 450, 363],
      ['middle-right', 890, 363],
      ['bottom-left', 10, 715],
      ['bottom-center', 450, 715],
      ['bottom-right', 890, 715],
    ];
    for (const [position, x, y] of cases) {
      const layout = layoutWatermark({ ...base, position });
      expect(layout.logo).toEqual({ x, y, width: 100, height: 50 });
      expect(layout.text).toEqual({ x: x + 10, y: y + 55, width: 80, height: 20 });
    }
  });

  it('places a lone text or logo without a gap', () => {
    const onlyText = layoutWatermark({ ...base, position: 'bottom-right', logo: null, gap: 500 });
    expect(onlyText.logo).toBeNull();
    expect(onlyText.text).toEqual({ x: 910, y: 770, width: 80, height: 20 });

    const onlyLogo = layoutWatermark({ ...base, position: 'top-left', text: null });
    expect(onlyLogo.text).toBeNull();
    expect(onlyLogo.logo).toEqual({ x: 10, y: 10, width: 100, height: 50 });
  });

  it('keeps oversized groups inside the image bounds', () => {
    const layout = layoutWatermark({
      imageWidth: 100,
      imageHeight: 50,
      position: 'bottom-right',
      margin: 10,
      gap: 5,
      text: { width: 200, height: 20 },
      logo: { width: 200, height: 40 },
    });
    expect(layout.logo).toEqual({ x: 0, y: 0, width: 200, height: 40 });
    expect(layout.text).toEqual({ x: 0, y: 20, width: 200, height: 20 });
  });

  it('sanitizes file names', () => {
    expect(watermarkFilename('holiday photo.png', 'png')).toBe('holiday photo-watermark.png');
    expect(watermarkFilename('../evil/name.jpeg', 'jpeg')).toBe('..-evil-name-watermark.jpg');
    expect(watermarkFilename('   ', 'jpeg')).toBe('image-watermark.jpg');
  });
});
