import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PackageMetadata {
  keywords?: unknown;
}

const pkg = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as PackageMetadata;

const REQUIRED_KEYWORDS = [
  'epixtools',
  'online tools',
  'browser tools',
  'privacy',
  'client-side',
  'qr code generator',
  'wifi qr code',
  'image compressor',
  'youtube thumbnail downloader',
  'multilingual',
  'i18n',
  '30 languages',
  'english',
  'mandarin chinese',
  'hindi',
  'spanish',
  'modern standard arabic',
  'french',
  'bengali',
  'portuguese',
  'indonesian',
  'urdu',
  'russian',
  'german',
  'japanese',
  'nigerian pidgin',
  'egyptian arabic',
  'marathi',
  'telugu',
  'swahili',
  'turkish',
  'hausa',
  'western punjabi',
  'tagalog',
  'tamil',
  'vietnamese',
  'cantonese',
  'yue chinese',
  'wu chinese',
  'korean',
  'persian',
  'italian',
  'javanese',
];

describe('package metadata', () => {
  it('exposes search keywords for the tools, privacy, and every supported language', () => {
    expect(Array.isArray(pkg.keywords), 'package.json keywords array').toBe(true);
    const keywords = pkg.keywords as unknown[];
    for (const keyword of keywords) {
      expect(typeof keyword, 'keyword type').toBe('string');
      expect((keyword as string).trim().length, 'non-empty keyword').toBeGreaterThan(0);
      expect(keyword, 'lowercase keyword').toBe((keyword as string).toLowerCase());
    }
    expect(new Set(keywords).size, 'unique keywords').toBe(keywords.length);
    for (const required of REQUIRED_KEYWORDS) expect(keywords).toContain(required);
  });
});
