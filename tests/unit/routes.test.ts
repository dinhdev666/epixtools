import { describe, expect, it } from 'vitest';
import en from '@/i18n/en';
import {
  ROUTE_KEYS,
  TOOL_SLUGS,
  getAlternates,
  getToolRoute,
  localizePath,
  localizeToolPath,
  toolPath,
} from '@/lib/routes';

describe('localized routes', () => {
  it('keeps English at clean unprefixed paths with trailing slashes', () => {
    expect(localizePath('en', 'home')).toBe('/');
    expect(localizePath('en', 'qr')).toBe('/tools/qr-code/');
    expect(localizePath('en', 'compress')).toBe('/tools/compress-image/');
    expect(localizePath('en', 'youtube')).toBe('/tools/youtube-thumbnail/');
  });

  it('prefixes every other locale', () => {
    expect(localizePath('vi', 'home')).toBe('/vi/');
    expect(localizePath('ar', 'qr')).toBe('/ar/tools/qr-code/');
    expect(localizePath('zh-CN', 'compress')).toBe('/zh-CN/tools/compress-image/');
    expect(localizePath('pcm', 'youtube')).toBe('/pcm/tools/youtube-thumbnail/');
    expect(localizePath('ko', 'home')).toBe('/ko/');
    expect(localizePath('fa', 'qr')).toBe('/fa/tools/qr-code/');
    expect(localizePath('yue', 'compress')).toBe('/yue/tools/compress-image/');
    expect(localizePath('pnb', 'youtube')).toBe('/pnb/tools/youtube-thumbnail/');
  });

  it('handles dynamic tool slugs safely', () => {
    expect(toolPath('image-compressor' as never)).toBeNull();
    expect(toolPath('qr-code')).toBe('/tools/qr-code/');
    expect(localizeToolPath('de', 'qr-code')).toBe('/de/tools/qr-code/');
    expect(localizeToolPath('en', 'unknown' as never)).toBeNull();
    expect(localizeToolPath('de', 'unknown' as never)).toBeNull();
  });

  it('exposes exactly the three launch tools and four routes', () => {
    expect([...TOOL_SLUGS]).toEqual([
      'qr-code',
      'compress-image',
      'youtube-thumbnail',
    ]);
    expect(ROUTE_KEYS).toEqual(['home', 'qr', 'compress', 'youtube']);
    expect(getToolRoute('qr-code')).toBe('qr');
    expect(getToolRoute('compress-image')).toBe('compress');
    expect(getToolRoute('youtube-thumbnail')).toBe('youtube');
  });
});

describe('alternate links', () => {
  it('lists all 30 locales and an x-default pointing to English', () => {
    const alternates = getAlternates('qr');
    expect(alternates).toHaveLength(30);
    expect(alternates.find((item) => item.locale === 'ar')?.href).toBe('/ar/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'vi')?.href).toBe('/vi/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'en')?.href).toBe('/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'fa')?.href).toBe('/fa/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'pnb')?.href).toBe('/pnb/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'jv')?.href).toBe('/jv/tools/qr-code/');
  });

  it('has a concise, localizable meta description for every tool', () => {
    for (const slug of TOOL_SLUGS) {
      const route = getToolRoute(slug);
      expect(en[`${route}.metaTitle`]).toContain('EpixTools');
      expect(en[`${route}.metaDescription`].length).toBeGreaterThan(80);
    }
  });
});
