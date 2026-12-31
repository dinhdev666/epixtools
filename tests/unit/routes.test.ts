import { describe, expect, it } from 'vitest';
import en from '@/i18n/en';
import {
  PAGE_ROUTE_KEYS,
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
    expect(localizePath('en', 'tools')).toBe('/tools/');
    expect(localizePath('en', 'about')).toBe('/about/');
    expect(localizePath('en', 'privacy')).toBe('/privacy/');
    expect(localizePath('en', 'terms')).toBe('/terms/');
    expect(localizePath('en', 'contact')).toBe('/contact/');
    expect(localizePath('en', 'qr')).toBe('/tools/qr-code/');
    expect(localizePath('en', 'compress')).toBe('/tools/compress-image/');
    expect(localizePath('en', 'youtube')).toBe('/tools/youtube-thumbnail/');
    expect(localizePath('en', 'md5')).toBe('/tools/md5-hash/');
    expect(localizePath('en', 'crop')).toBe('/tools/crop-image/');
    expect(localizePath('en', 'resize')).toBe('/tools/resize-image/');
    expect(localizePath('en', 'dpi')).toBe('/tools/screen-dpi/');
    expect(localizePath('en', 'qrscan')).toBe('/tools/qr-code-scanner/');
    expect(localizePath('en', 'favicon')).toBe('/tools/favicon-generator/');
    expect(localizePath('en', 'base64')).toBe('/tools/base64-encoder/');
    expect(localizePath('en', 'convert')).toBe('/tools/image-converter/');
    expect(localizePath('en', 'password')).toBe('/tools/password-generator/');
    expect(localizePath('en', 'json')).toBe('/tools/json-formatter/');
    expect(localizePath('en', 'exif')).toBe('/tools/exif-viewer/');
    expect(localizePath('en', 'color')).toBe('/tools/color-converter/');
    expect(localizePath('en', 'contrast')).toBe('/tools/color-contrast-checker/');
    expect(localizePath('en', 'uuid')).toBe('/tools/uuid-generator/');
    expect(localizePath('en', 'timestamp')).toBe('/tools/unix-timestamp-converter/');
    expect(localizePath('en', 'sha')).toBe('/tools/sha-hash-generator/');
    expect(localizePath('en', 'diff')).toBe('/tools/text-diff/');
    expect(localizePath('en', 'url')).toBe('/tools/url-encoder/');
    expect(localizePath('en', 'case')).toBe('/tools/text-case-converter/');
    expect(localizePath('en', 'counter')).toBe('/tools/word-counter/');
    expect(localizePath('en', 'age')).toBe('/tools/age-calculator/');
    expect(localizePath('en', 'unit')).toBe('/tools/unit-converter/');
    expect(localizePath('en', 'jwt')).toBe('/tools/jwt-decoder/');
    expect(localizePath('en', 'csv')).toBe('/tools/csv-json-converter/');
    expect(localizePath('en', 'rotate')).toBe('/tools/rotate-image/');
    expect(localizePath('en', 'palette')).toBe('/tools/image-palette/');
    expect(localizePath('en', 'gradient')).toBe('/tools/css-gradient-generator/');
  });

  it('prefixes every other locale', () => {
    expect(localizePath('vi', 'home')).toBe('/vi/');
    expect(localizePath('vi', 'tools')).toBe('/vi/tools/');
    expect(localizePath('vi', 'about')).toBe('/vi/about/');
    expect(localizePath('vi', 'privacy')).toBe('/vi/privacy/');
    expect(localizePath('vi', 'terms')).toBe('/vi/terms/');
    expect(localizePath('vi', 'contact')).toBe('/vi/contact/');
    expect(localizePath('ar', 'qr')).toBe('/ar/tools/qr-code/');
    expect(localizePath('zh-CN', 'compress')).toBe('/zh-CN/tools/compress-image/');
    expect(localizePath('pcm', 'youtube')).toBe('/pcm/tools/youtube-thumbnail/');
    expect(localizePath('ko', 'home')).toBe('/ko/');
    expect(localizePath('fa', 'qr')).toBe('/fa/tools/qr-code/');
    expect(localizePath('yue', 'compress')).toBe('/yue/tools/compress-image/');
    expect(localizePath('pnb', 'youtube')).toBe('/pnb/tools/youtube-thumbnail/');
    expect(localizePath('de', 'md5')).toBe('/de/tools/md5-hash/');
    expect(localizePath('ja', 'crop')).toBe('/ja/tools/crop-image/');
    expect(localizePath('ar-EG', 'resize')).toBe('/ar-EG/tools/resize-image/');
    expect(localizePath('hi', 'dpi')).toBe('/hi/tools/screen-dpi/');
    expect(localizePath('vi', 'qrscan')).toBe('/vi/tools/qr-code-scanner/');
    expect(localizePath('ja', 'favicon')).toBe('/ja/tools/favicon-generator/');
    expect(localizePath('de', 'base64')).toBe('/de/tools/base64-encoder/');
    expect(localizePath('vi', 'convert')).toBe('/vi/tools/image-converter/');
    expect(localizePath('ar', 'password')).toBe('/ar/tools/password-generator/');
    expect(localizePath('ja', 'json')).toBe('/ja/tools/json-formatter/');
    expect(localizePath('fa', 'exif')).toBe('/fa/tools/exif-viewer/');
    expect(localizePath('ko', 'color')).toBe('/ko/tools/color-converter/');
    expect(localizePath('vi', 'contrast')).toBe('/vi/tools/color-contrast-checker/');
    expect(localizePath('ar', 'uuid')).toBe('/ar/tools/uuid-generator/');
    expect(localizePath('ja', 'timestamp')).toBe('/ja/tools/unix-timestamp-converter/');
    expect(localizePath('fa', 'sha')).toBe('/fa/tools/sha-hash-generator/');
    expect(localizePath('de', 'diff')).toBe('/de/tools/text-diff/');
  });

  it('handles dynamic tool slugs safely', () => {
    expect(toolPath('image-compressor' as never)).toBeNull();
    expect(toolPath('qr-code')).toBe('/tools/qr-code/');
    expect(toolPath('md5-hash')).toBe('/tools/md5-hash/');
    expect(localizeToolPath('de', 'qr-code')).toBe('/de/tools/qr-code/');
    expect(localizeToolPath('vi', 'crop-image')).toBe('/vi/tools/crop-image/');
    expect(localizeToolPath('en', 'unknown' as never)).toBeNull();
    expect(localizeToolPath('de', 'unknown' as never)).toBeNull();
  });

  it('exposes exactly fifty-three tools and fifty-nine routes', () => {
    expect([...TOOL_SLUGS]).toEqual([
      'qr-code',
      'compress-image',
      'youtube-thumbnail',
      'md5-hash',
      'crop-image',
      'resize-image',
      'screen-dpi',
      'qr-code-scanner',
      'favicon-generator',
      'base64-encoder',
      'image-converter',
      'password-generator',
      'json-formatter',
      'exif-viewer',
      'color-converter',
      'color-contrast-checker',
      'uuid-generator',
      'unix-timestamp-converter',
      'sha-hash-generator',
      'text-diff',
      'url-encoder',
      'text-case-converter',
      'word-counter',
      'age-calculator',
      'unit-converter',
      'jwt-decoder',
      'csv-json-converter',
      'rotate-image',
      'image-palette',
      'css-gradient-generator',
      'regex-tester',
      'url-parser',
      'slug-generator',
      'line-tools',
      'html-entity-encoder',
      'number-base-converter',
      'cron-expression-explainer',
      'hmac-generator',
      'css-box-shadow-generator',
      'css-border-radius-generator',
      'color-scheme-generator',
      'color-blindness-simulator',
      'image-watermark',
      'blur-pixelate-image',
      'image-collage',
      'image-to-pdf',
      'barcode-generator',
      'svg-to-png',
      'date-difference-calculator',
      'loan-calculator',
      'pdf-toolkit',
      'markdown-editor',
      'timezone-converter',
    ]);
    expect(PAGE_ROUTE_KEYS).toEqual(['home', 'tools', 'about', 'privacy', 'terms', 'contact']);
    expect(ROUTE_KEYS).toEqual([
      'home',
      'tools',
      'about',
      'privacy',
      'terms',
      'contact',
      'qr',
      'compress',
      'youtube',
      'md5',
      'crop',
      'resize',
      'dpi',
      'qrscan',
      'favicon',
      'base64',
      'convert',
      'password',
      'json',
      'exif',
      'color',
      'contrast',
      'uuid',
      'timestamp',
      'sha',
      'diff',
      'url',
      'case',
      'counter',
      'age',
      'unit',
      'jwt',
      'csv',
      'rotate',
      'palette',
      'gradient',
      'regex',
      'urlparse',
      'slug',
      'lines',
      'entity',
      'base',
      'cron',
      'hmac',
      'shadow',
      'radius',
      'scheme',
      'colorblind',
      'watermark',
      'blur',
      'collage',
      'imgpdf',
      'barcode',
      'svgpng',
      'datediff',
      'loan',
      'pdf',
      'markdown',
      'timezone',
    ]);
    expect(getToolRoute('qr-code')).toBe('qr');
    expect(getToolRoute('compress-image')).toBe('compress');
    expect(getToolRoute('youtube-thumbnail')).toBe('youtube');
    expect(getToolRoute('md5-hash')).toBe('md5');
    expect(getToolRoute('crop-image')).toBe('crop');
    expect(getToolRoute('resize-image')).toBe('resize');
    expect(getToolRoute('screen-dpi')).toBe('dpi');
    expect(getToolRoute('qr-code-scanner')).toBe('qrscan');
    expect(getToolRoute('favicon-generator')).toBe('favicon');
    expect(getToolRoute('base64-encoder')).toBe('base64');
    expect(getToolRoute('image-converter')).toBe('convert');
    expect(getToolRoute('password-generator')).toBe('password');
    expect(getToolRoute('json-formatter')).toBe('json');
    expect(getToolRoute('exif-viewer')).toBe('exif');
    expect(getToolRoute('color-converter')).toBe('color');
    expect(getToolRoute('color-contrast-checker')).toBe('contrast');
    expect(getToolRoute('uuid-generator')).toBe('uuid');
    expect(getToolRoute('unix-timestamp-converter')).toBe('timestamp');
    expect(getToolRoute('sha-hash-generator')).toBe('sha');
    expect(getToolRoute('text-diff')).toBe('diff');
    expect(getToolRoute('url-encoder')).toBe('url');
    expect(getToolRoute('text-case-converter')).toBe('case');
    expect(getToolRoute('word-counter')).toBe('counter');
    expect(getToolRoute('age-calculator')).toBe('age');
    expect(getToolRoute('unit-converter')).toBe('unit');
    expect(getToolRoute('jwt-decoder')).toBe('jwt');
    expect(getToolRoute('csv-json-converter')).toBe('csv');
    expect(getToolRoute('rotate-image')).toBe('rotate');
    expect(getToolRoute('image-palette')).toBe('palette');
    expect(getToolRoute('css-gradient-generator')).toBe('gradient');
  });
});

describe('alternate links', () => {
  it('lists all 30 locales and an x-default pointing to English for tools and pages', () => {
    const alternates = getAlternates('qr');
    expect(alternates).toHaveLength(30);
    expect(alternates.find((item) => item.locale === 'ar')?.href).toBe('/ar/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'vi')?.href).toBe('/vi/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'en')?.href).toBe('/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'fa')?.href).toBe('/fa/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'pnb')?.href).toBe('/pnb/tools/qr-code/');
    expect(alternates.find((item) => item.locale === 'jv')?.href).toBe('/jv/tools/qr-code/');
    for (const route of ROUTE_KEYS) {
      const list = getAlternates(route);
      expect(list).toHaveLength(30);
      expect(list.find((item) => item.locale === 'en')?.href).toBe(localizePath('en', route));
      expect(list.find((item) => item.locale === 'vi')?.href).toBe(localizePath('vi', route));
    }
  });

  it('has a concise, localizable meta description for every tool', () => {
    for (const slug of TOOL_SLUGS) {
      const route = getToolRoute(slug);
      expect(en[`${route}.metaTitle`]).toContain('EpixTools');
      expect(en[`${route}.metaDescription`].length).toBeGreaterThan(80);
    }
  });
});
