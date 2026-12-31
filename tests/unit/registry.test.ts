import { describe, expect, it } from 'vitest';
import en from '@/i18n/en';
import {
  TOOL_CATEGORIES,
  TOOL_ICON_NAMES,
  TOOL_IDS,
  TOOL_SLUGS,
  TOOL_TAG_IDS,
  TOOLS,
  getToolById,
  getToolBySlug,
  getToolRoute,
  getToolSlug,
  isToolId,
  isToolSlug,
} from '@/lib/tools/registry';
import { categoryKey, tagKey, toolMetaKey } from '@/lib/tools/catalog';

const CATALOG = en as Record<string, string>;

describe('tool registry', () => {
  it('lists fifty-three tools in deliberate launch order', () => {
    expect([...TOOL_IDS]).toEqual([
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
    expect(TOOLS).toHaveLength(53);
    expect(TOOLS.map((tool) => tool.id)).toEqual([...TOOL_IDS]);
  });

  it('keeps slugs, paths and routes unique and round-trippable', () => {
    expect(new Set(TOOLS.map((tool) => tool.slug)).size).toBe(TOOLS.length);
    expect(new Set(TOOLS.map((tool) => tool.path)).size).toBe(TOOLS.length);
    for (const tool of TOOLS) {
      expect(tool.path).toBe(`/tools/${tool.slug}/`);
      expect(getToolById(tool.id)).toBe(tool);
      expect(getToolBySlug(tool.slug)).toBe(tool);
      expect(getToolRoute(tool.slug)).toBe(tool.id);
      expect(getToolSlug(tool.id)).toBe(tool.slug);
      expect(isToolId(tool.id)).toBe(true);
      expect(isToolSlug(tool.slug)).toBe(true);
    }
    expect(isToolId('home')).toBe(false);
    expect(isToolSlug('unknown')).toBe(false);
  });

  it('uses only declared categories, tags and icon names', () => {
    expect(TOOL_CATEGORIES).toEqual(['generators', 'images', 'media', 'developer', 'display']);
    expect(new Set(TOOLS.map((tool) => tool.category))).toEqual(new Set(TOOL_CATEGORIES));
    const usedTags = new Set(TOOLS.flatMap((tool) => tool.tags));
    expect(usedTags).toEqual(new Set(TOOL_TAG_IDS));
    for (const tool of TOOLS) {
      expect(TOOL_ICON_NAMES).toContain(tool.icon);
      expect(tool.tags.length).toBeGreaterThanOrEqual(4);
      expect(new Set(tool.tags).size).toBe(tool.tags.length);
    }
  });

  it('curates three featured bento tools and fifty compact tools for home', () => {
    expect(TOOLS.filter((tool) => tool.tier === 'bento').map((tool) => tool.id)).toEqual([
      'qr',
      'compress',
      'youtube',
    ]);
    expect(TOOLS.filter((tool) => tool.isNew).map((tool) => tool.id)).toEqual([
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
    expect(TOOLS.filter((tool) => tool.tier === 'compact').map((tool) => tool.id)).toEqual([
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
  });

  it('has localized metadata keys for every tool, category and tag', () => {
    for (const tool of TOOLS) {
      for (const suffix of ['name', 'cardDescription', 'cta'] as const) {
        expect(CATALOG[toolMetaKey(tool.id, suffix)]?.trim().length).toBeGreaterThan(0);
      }
      expect(CATALOG[`${tool.id}.metaTitle`]).toContain('EpixTools');
      expect(CATALOG[`${tool.id}.metaDescription`]?.length).toBeGreaterThan(60);
      expect(CATALOG[`${tool.id}.intro`]?.length).toBeGreaterThan(30);
    }
    for (const category of TOOL_CATEGORIES) {
      expect(CATALOG[categoryKey(category)]?.trim().length).toBeGreaterThan(0);
    }
    for (const tag of TOOL_TAG_IDS) {
      expect(CATALOG[tagKey(tag)]?.trim().length).toBeGreaterThan(0);
    }
  });
});
