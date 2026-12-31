import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '@/i18n/en';
import { TOOL_IDS } from '@/lib/tools/registry';
import type { ToolRouteKey } from '@/lib/tools/registry';
import { getToolMessages } from '@/i18n/subset';
import type { LocaleCode } from '@/i18n/config';

const STUDIO_FILES: Record<ToolRouteKey, string> = {
  qr: 'QrStudio.tsx', compress: 'ImageCompressor.tsx', youtube: 'ThumbnailStudio.tsx',
  md5: 'Md5Studio.tsx', crop: 'CropStudio.tsx', resize: 'ResizeStudio.tsx',
  dpi: 'ScreenDpiStudio.tsx', qrscan: 'QrScanStudio.tsx', favicon: 'FaviconStudio.tsx',
  base64: 'Base64Studio.tsx', convert: 'ConvertStudio.tsx', password: 'PasswordStudio.tsx',
  json: 'JsonStudio.tsx', exif: 'ExifStudio.tsx', color: 'ColorStudio.tsx',
  contrast: 'ContrastStudio.tsx', uuid: 'UuidStudio.tsx', timestamp: 'TimestampStudio.tsx',
  sha: 'ShaStudio.tsx', diff: 'DiffStudio.tsx', url: 'UrlStudio.tsx', case: 'CaseStudio.tsx',
  counter: 'CounterStudio.tsx', age: 'AgeStudio.tsx', unit: 'UnitStudio.tsx',
  jwt: 'JwtStudio.tsx', csv: 'CsvStudio.tsx', rotate: 'RotateStudio.tsx',
  palette: 'PaletteStudio.tsx', gradient: 'GradientStudio.tsx', regex: 'RegexStudio.tsx',
  urlparse: 'UrlParseStudio.tsx', slug: 'SlugStudio.tsx', lines: 'LinesStudio.tsx',
  entity: 'EntityStudio.tsx', base: 'BaseStudio.tsx', cron: 'CronStudio.tsx',
  hmac: 'HmacStudio.tsx', shadow: 'ShadowStudio.tsx', radius: 'RadiusStudio.tsx',
  scheme: 'SchemeStudio.tsx', colorblind: 'ColorblindStudio.tsx', watermark: 'WatermarkStudio.tsx',
  blur: 'BlurStudio.tsx', collage: 'CollageStudio.tsx', imgpdf: 'ImgPdfStudio.tsx',
  barcode: 'BarcodeStudio.tsx', svgpng: 'SvgPngStudio.tsx', datediff: 'DateDiffStudio.tsx',
  loan: 'LoanStudio.tsx', pdf: 'PdfStudio.tsx', markdown: 'MarkdownStudio.tsx',
  timezone: 'TimezoneStudio.tsx',
};
const SOURCE_KEYS = new Set(Object.keys(en));

describe('per-tool message subset', () => {
  for (const route of TOOL_IDS) {
    it(`${route} ships every catalog key its studio references`, () => {
      const subset = getToolMessages('en' as LocaleCode, route);
      expect(Object.keys(subset).length).toBeLessThan(320);
      expect(subset[`tool.${route}.name`]).toBeTruthy();
      const source = readFileSync(new URL(`../../src/components/react/${STUDIO_FILES[route]}`, import.meta.url), 'utf8');
      const referenced = new Set<string>();
      for (const match of source.matchAll(/['"]([a-zA-Z][a-zA-Z0-9-]*\.[a-zA-Z0-9][a-zA-Z0-9.]*)['"]/g)) {
        const key = match[1]!;
        if (SOURCE_KEYS.has(key)) referenced.add(key);
      }
      for (const key of referenced) {
        expect(subset[key as keyof typeof subset], `${route} missing ${key}`).toBe(en[key as keyof typeof en]);
      }
    });
  }
});
