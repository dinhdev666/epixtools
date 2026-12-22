import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface PackageMetadata {
  keywords?: unknown;
}

const pkg = JSON.parse(
  readFileSync(new URL('../../package.json', import.meta.url), 'utf8'),
) as PackageMetadata;

const REQUIRED_TOPICS = [
  'epixtools',
  'online-tools',
  'web-tools',
  'browser-tools',
  'productivity-tools',
  'utilities',
  'privacy',
  'privacy-first',
  'client-side',
  'no-upload',
  'static-site',
  'astro',
  'react',
  'tailwindcss',
  'typescript',
  'multilingual',
  'i18n',
  'localization',
  'rtl',
];

const TOOL_SPECIFIC_TERMS = [
  'qr',
  'wifi',
  'image',
  'compress',
  'youtube',
  'thumbnail',
  'png',
  'svg',
  'webp',
  'jpeg',
  'zip',
];

describe('package metadata', () => {
  it('uses tool-agnostic keywords that fit GitHub repository topics', () => {
    expect(Array.isArray(pkg.keywords), 'package.json keywords array').toBe(true);
    const keywords = pkg.keywords as unknown[];
    expect(keywords.length, 'GitHub allows at most 20 topics').toBeLessThanOrEqual(20);
    for (const keyword of keywords) {
      expect(typeof keyword, 'keyword type').toBe('string');
      expect((keyword as string).length, 'GitHub topic length').toBeLessThanOrEqual(50);
      expect(keyword, `GitHub topic format for ${String(keyword)}`).toMatch(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
      );
    }
    expect(new Set(keywords).size, 'unique keywords').toBe(keywords.length);
    for (const required of REQUIRED_TOPICS) expect(keywords).toContain(required);
    const toolSpecific = keywords.filter((keyword) =>
      (keyword as string).split('-').some((part) => TOOL_SPECIFIC_TERMS.includes(part)),
    );
    expect(toolSpecific, 'keywords stay tool-agnostic as the tool catalog grows').toEqual([]);
  });
});
