import { describe, expect, it } from 'vitest';
import { LOCALE_CODES } from '@/i18n/config';
import { buildToolSearchIndex } from '@/lib/search/build';
import { normalizeSearchText, tokenizeSearchText } from '@/lib/search/normalize';
import { searchTools } from '@/lib/search/score';
import type { ToolSearchEntry } from '@/lib/search/types';
import { TOOL_IDS } from '@/lib/tools/registry';

function entry(overrides: Partial<ToolSearchEntry> & Pick<ToolSearchEntry, 'id' | 'title'>): ToolSearchEntry {
  return {
    slug: `${overrides.id}-tool`,
    path: `/tools/${overrides.id}-tool/`,
    description: '',
    category: 'images',
    categoryLabel: 'Images',
    tags: [],
    tagLabels: [],
    icon: 'resize',
    featured: false,
    isNew: false,
    ...overrides,
  } as ToolSearchEntry;
}

const SYNTHETIC: ToolSearchEntry[] = [
  entry({
    id: 'compress',
    slug: 'compress-image',
    title: 'Image Compressor',
    description: 'Shrink JPG, PNG, and WebP files in batches.',
    tagLabels: ['image', 'compress', 'optimize'],
    tags: ['image', 'compress', 'optimize'],
  }),
  entry({
    id: 'crop',
    slug: 'crop-image',
    title: 'Cắt ảnh — Image Cropper',
    description: 'Cắt và thay đổi kích thước ảnh theo tỉ lệ.',
    categoryLabel: 'Hình ảnh',
    tagLabels: ['ảnh', 'cắt', 'tỉ lệ khung hình'],
    tags: ['image', 'crop', 'aspect-ratio'],
  }),
  entry({
    id: 'youtube',
    slug: 'youtube-thumbnail',
    title: 'YouTube Thumbnail Downloader',
    description: 'Save public video thumbnails.',
    category: 'media',
    categoryLabel: 'Media',
    tags: ['youtube', 'thumbnail'],
    tagLabels: ['YouTube', 'thumbnail'],
  }),
  entry({
    id: 'md5',
    slug: 'md5-hash',
    title: 'MD5 Hash Generator',
    category: 'developer',
    categoryLabel: 'Developer',
    description: 'Create a checksum from text or a file.',
    tags: ['md5', 'hash', 'checksum'],
    tagLabels: ['MD5', 'hash', 'checksum'],
  }),
  entry({
    id: 'dpi',
    slug: 'screen-dpi',
    title: '屏幕密度检查',
    category: 'display',
    categoryLabel: 'Display',
    description: 'Online screen PPI and resolution checker. 在线查看屏幕像素密度和分辨率。',
    tags: ['screen', 'dpi'],
    tagLabels: ['屏幕', 'DPI'],
    icon: 'screen',
  }),
  entry({
    id: 'resize',
    title: 'Widget Resizer',
    description: 'Resize a widget cleanly.',
    categoryLabel: 'Images',
  }),
  entry({
    id: 'qr',
    title: 'QR Code Generator',
    category: 'generators',
    categoryLabel: 'Generators',
    tags: ['qr', 'wifi'],
    tagLabels: ['QR code', 'Wi-Fi'],
    icon: 'qr',
  }),
];

describe('search normalization', () => {
  it('folds Latin diacritics, including Vietnamese đ, without breaking other scripts', () => {
    expect(normalizeSearchText('Cắt Ảnh ĐẸP')).toBe('cat anh dep');
    expect(normalizeSearchText('ĐỒNG')).toBe('dong');
    expect(normalizeSearchText('Съешь ещё')).toBe('съешь еще');
    expect(normalizeSearchText('फ़ोटो काटें')).toBe('फ़ोटो काटें');
    expect(normalizeSearchText('صورة جميلة')).toBe('صورة جميلة');
    expect(normalizeSearchText('圖片 裁剪')).toBe('圖片 裁剪');
  });

  it('lowercases and removes punctuation between tokens', () => {
    expect(normalizeSearchText('  Crop-photo! 50%  ')).toBe('crop photo 50');
    expect(tokenizeSearchText('Crop-photo! 50%')).toEqual(['crop', 'photo', '50']);
  });
});

describe('approximate tool search', () => {
  it('returns every entry in order when the query is empty or only punctuation', () => {
    expect(searchTools(SYNTHETIC, '')).toEqual(SYNTHETIC);
    expect(searchTools(SYNTHETIC, '   ---   ')).toEqual(SYNTHETIC);
  });

  it('finds title matches and tolerates common typos', () => {
    expect(searchTools(SYNTHETIC, 'compressor')[0]?.id).toBe('compress');
    expect(searchTools(SYNTHETIC, 'compres')[0]?.id).toBe('compress');
    expect(searchTools(SYNTHETIC, 'comprezor')[0]?.id).toBe('compress');
    expect(searchTools(SYNTHETIC, 'croper')[0]?.id).toBe('crop');
    expect(searchTools(SYNTHETIC, 'thumnail')[0]?.id).toBe('youtube');
    expect(searchTools(SYNTHETIC, 'generater').map((item) => item.id)).toContain('qr');
  });

  it('matches Vietnamese without accents and keeps accented queries working', () => {
    expect(searchTools(SYNTHETIC, 'cat anh')[0]?.id).toBe('crop');
    expect(searchTools(SYNTHETIC, 'cắt ảnh')[0]?.id).toBe('crop');
    expect(searchTools(SYNTHETIC, 'ti le khung hinh')[0]?.id).toBe('crop');
    expect(searchTools(SYNTHETIC, 'hinh anh')[0]?.id).toBe('crop');
  });

  it('searches category labels, tags and descriptions', () => {
    expect(searchTools(SYNTHETIC, 'developer').map((item) => item.id)).toEqual(['md5']);
    expect(searchTools(SYNTHETIC, 'checksum').map((item) => item.id)).toEqual(['md5']);
    expect(searchTools(SYNTHETIC, 'wifi').map((item) => item.id)).toEqual(['qr']);
    expect(searchTools(SYNTHETIC, 'batches').map((item) => item.id)).toEqual(['compress']);
    expect(searchTools(SYNTHETIC, 'online').map((item) => item.id)).toEqual(['dpi']);
  });

  it('supports substring matching for Chinese without spaces', () => {
    expect(searchTools(SYNTHETIC, '屏幕').map((item) => item.id)).toEqual(['dpi']);
    expect(searchTools(SYNTHETIC, '密度').map((item) => item.id)).toEqual(['dpi']);
    expect(searchTools(SYNTHETIC, '检查').map((item) => item.id)).toEqual(['dpi']);
    expect(searchTools(SYNTHETIC, '在线').map((item) => item.id)).toEqual(['dpi']);
  });

  it('ranks title matches above description-only matches', () => {
    expect(searchTools(SYNTHETIC, 'widget').map((item) => item.id)).toEqual(['resize']);
  });

  it('requires every query token to match somewhere', () => {
    expect(searchTools(SYNTHETIC, 'compress qr')).toEqual([]);
    expect(searchTools(SYNTHETIC, 'image compressor').map((item) => item.id)[0]).toBe('compress');
  });

  it('returns no results for unrelated queries', () => {
    expect(searchTools(SYNTHETIC, 'zzzzqqq')).toEqual([]);
  });

  it('filters by category and by all selected tags', () => {
    expect(searchTools(SYNTHETIC, '', { category: 'images' }).map((item) => item.id)).toEqual([
      'compress',
      'crop',
      'resize',
    ]);
    expect(searchTools(SYNTHETIC, '', { tags: ['image'] }).map((item) => item.id)).toEqual([
      'compress',
      'crop',
    ]);
    expect(searchTools(SYNTHETIC, '', { tags: ['image', 'crop'] }).map((item) => item.id)).toEqual([
      'crop',
    ]);
    expect(searchTools(SYNTHETIC, 'image', { category: 'media' })).toEqual([]);
    expect(searchTools(SYNTHETIC, 'crop', { category: 'images', tags: ['image'] }).map((item) => item.id)).toEqual([
      'crop',
    ]);
  });

  it('handles long repeated input without misranking unrelated tools', () => {
    expect(searchTools(SYNTHETIC, 'a'.repeat(120))).toEqual([]);
  });
});

describe('localized relevance guards', () => {
  it('ranks the owner of an exact localized tag first', () => {
    const index = buildToolSearchIndex('vi');
    expect(searchTools(index, 'Mã kiểm tra')[0]?.id).toBe('md5');
  });

  it('does not fuzzy-match a short query against the start of an unrelated word', () => {
    expect(searchTools(buildToolSearchIndex('de'), 'dpi').map((item) => item.id)).toEqual(['dpi']);
    expect(searchTools(buildToolSearchIndex('ko'), '해시').map((item) => item.id)).toEqual([
      'md5',
      'sha',
      'hmac',
    ]);
  });

  it('ranks each tool first for its own exact localized title in every catalog', () => {
    for (const locale of LOCALE_CODES) {
      const index = buildToolSearchIndex(locale);
      for (const tool of index) {
        expect(searchTools(index, tool.title)[0]?.id, `${locale}:${tool.id}:${tool.title}`).toBe(
          tool.id,
        );
      }
    }
  }, 30_000);

  it('ranks the owning tool first for every tag label unique within its locale', () => {
    for (const locale of LOCALE_CODES) {
      const index = buildToolSearchIndex(locale);
      const owners = new Map<string, Set<string>>();
      for (const tool of index) {
        for (const label of tool.tagLabels) {
          const key = normalizeSearchText(label);
          owners.set(key, (owners.get(key) ?? new Set()).add(tool.id));
        }
      }
      for (const tool of index) {
        for (const label of tool.tagLabels) {
          if (owners.get(normalizeSearchText(label))?.size !== 1) continue;
          expect(searchTools(index, label)[0]?.id, `${locale}:${tool.id}:${label}`).toBe(tool.id);
        }
      }
    }
  }, 30_000);
});

describe('localized index builder', () => {
  it('builds one fully localized entry per registered tool in registry order', () => {
    const index = buildToolSearchIndex('en');
    expect(index.map((item) => item.id)).toEqual([...TOOL_IDS]);
    expect(index).toHaveLength(53);
    const compress = index.find((item) => item.id === 'compress')!;
    expect(compress).toMatchObject({
      slug: 'compress-image',
      path: '/tools/compress-image/',
      title: 'Image Compressor',
      category: 'images',
      categoryLabel: 'Images',
      icon: 'compress',
      featured: true,
      isNew: false,
    });
    expect(compress.tags).toEqual(['image', 'compress', 'optimize', 'webp', 'batch']);
    expect(compress.tagLabels).toEqual(['Image', 'Compress', 'Optimize', 'WebP', 'Batch']);
    expect(compress.description.length).toBeGreaterThan(40);
    const dpi = index.find((item) => item.id === 'dpi')!;
    expect(dpi.path).toBe('/tools/screen-dpi/');
    expect(dpi.categoryLabel).toBe('Display');
    expect(dpi.isNew).toBe(false);
    const qrscan = index.find((item) => item.id === 'qrscan')!;
    expect(qrscan).toMatchObject({
      slug: 'qr-code-scanner',
      path: '/tools/qr-code-scanner/',
      title: 'QR Code Scanner',
      category: 'images',
      icon: 'scan',
      isNew: false,
    });
    const favicon = index.find((item) => item.id === 'favicon')!;
    expect(favicon).toMatchObject({
      slug: 'favicon-generator',
      path: '/tools/favicon-generator/',
      title: 'Favicon Generator',
      category: 'images',
      icon: 'favicon',
      isNew: false,
    });
    const base64 = index.find((item) => item.id === 'base64')!;
    expect(base64).toMatchObject({
      slug: 'base64-encoder',
      path: '/tools/base64-encoder/',
      title: 'Base64 Encoder & Decoder',
      category: 'developer',
      icon: 'base64',
      isNew: false,
    });
    const convert = index.find((item) => item.id === 'convert')!;
    expect(convert).toMatchObject({
      slug: 'image-converter',
      path: '/tools/image-converter/',
      title: 'Image Converter',
      category: 'images',
      icon: 'convert',
      isNew: false,
    });
    const password = index.find((item) => item.id === 'password')!;
    expect(password).toMatchObject({
      slug: 'password-generator',
      path: '/tools/password-generator/',
      title: 'Password Generator',
      category: 'generators',
      icon: 'password',
      isNew: false,
    });
    const json = index.find((item) => item.id === 'json')!;
    expect(json).toMatchObject({
      slug: 'json-formatter',
      path: '/tools/json-formatter/',
      title: 'JSON Formatter & Validator',
      category: 'developer',
      icon: 'json',
      isNew: false,
    });
    const exif = index.find((item) => item.id === 'exif')!;
    expect(exif).toMatchObject({
      slug: 'exif-viewer',
      path: '/tools/exif-viewer/',
      title: 'EXIF Viewer & Remover',
      category: 'images',
      icon: 'exif',
      isNew: false,
    });
    const color = index.find((item) => item.id === 'color')!;
    expect(color).toMatchObject({
      slug: 'color-converter',
      path: '/tools/color-converter/',
      title: 'Color Converter',
      category: 'developer',
      icon: 'color',
      isNew: false,
    });
    const contrast = index.find((item) => item.id === 'contrast')!;
    expect(contrast).toMatchObject({
      slug: 'color-contrast-checker',
      path: '/tools/color-contrast-checker/',
      title: 'Color Contrast Checker',
      category: 'developer',
      icon: 'contrast',
      isNew: false,
    });
    const uuid = index.find((item) => item.id === 'uuid')!;
    expect(uuid).toMatchObject({
      slug: 'uuid-generator',
      path: '/tools/uuid-generator/',
      title: 'UUID Generator',
      category: 'generators',
      icon: 'uuid',
      isNew: false,
    });
    const timestamp = index.find((item) => item.id === 'timestamp')!;
    expect(timestamp).toMatchObject({
      slug: 'unix-timestamp-converter',
      path: '/tools/unix-timestamp-converter/',
      title: 'Unix Timestamp Converter',
      category: 'developer',
      icon: 'timestamp',
      isNew: false,
    });
    const sha = index.find((item) => item.id === 'sha')!;
    expect(sha).toMatchObject({
      slug: 'sha-hash-generator',
      path: '/tools/sha-hash-generator/',
      title: 'SHA-256 & SHA-512 Hash Generator',
      category: 'developer',
      icon: 'sha',
      isNew: false,
    });
    const diff = index.find((item) => item.id === 'diff')!;
    expect(diff).toMatchObject({
      slug: 'text-diff',
      path: '/tools/text-diff/',
      title: 'Text Diff Checker',
      category: 'developer',
      icon: 'diff',
      isNew: false,
    });
  });
});
