import { describe, expect, it } from 'vitest';
import en from '@/i18n/en';
import { catalogs, t } from '@/i18n/index';
import {
  DEFAULT_LOCALE,
  LOCALE_CODES,
  LOCALES,
  getLocale,
  isLocale,
  isRtlLocale,
} from '@/i18n/config';
import { createTranslator } from '@/i18n/translate';

const EXPECTED_LOCALES = [
  'en',
  'zh-CN',
  'hi',
  'es',
  'ar',
  'fr',
  'bn',
  'pt',
  'id',
  'ur',
  'ru',
  'de',
  'ja',
  'pcm',
  'ar-EG',
  'mr',
  'te',
  'sw',
  'tr',
  'ha',
  'pnb',
  'tl',
  'ta',
  'vi',
  'yue',
  'wuu',
  'ko',
  'fa',
  'it',
  'jv',
] as const;

const placeholders = (value: string) =>
  [...value.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();

describe('locale configuration', () => {
  it('ships exactly the thirty requested languages', () => {
    expect([...LOCALE_CODES].sort()).toEqual([...EXPECTED_LOCALES].sort());
    expect(LOCALE_CODES).toEqual([...EXPECTED_LOCALES]);
    expect(LOCALE_CODES).toHaveLength(30);
    expect(DEFAULT_LOCALE).toBe('en');
  });

  it('has unique native names and script metadata', () => {
    const names = LOCALES.map((locale) => locale.nativeName);
    expect(new Set(names).size).toBe(names.length);
    for (const locale of LOCALES) {
      expect(locale.englishName.length).toBeGreaterThan(2);
      expect(['ltr', 'rtl']).toContain(locale.dir);
    }
  });

  it('declares native names, direction, and Open Graph locales for the added languages', () => {
    const added = [
      ['sw', 'Kiswahili', 'Swahili', 'ltr', 'sw_KE'],
      ['ha', 'Hausa', 'Hausa', 'ltr', 'ha_NG'],
      ['pnb', 'پنجابی', 'Western Punjabi', 'rtl', 'pa_PK'],
      ['tl', 'Tagalog', 'Tagalog', 'ltr', 'tl_PH'],
      ['yue', '粵語', 'Cantonese (Yue Chinese)', 'ltr', 'zh_HK'],
      ['wuu', '吴语', 'Wu Chinese', 'ltr', 'zh_CN'],
      ['ko', '한국어', 'Korean', 'ltr', 'ko_KR'],
      ['fa', 'فارسی', 'Persian (Iran)', 'rtl', 'fa_IR'],
      ['it', 'Italiano', 'Italian', 'ltr', 'it_IT'],
      ['jv', 'Basa Jawa', 'Javanese', 'ltr', 'jv_ID'],
    ] as const;
    for (const [code, nativeName, englishName, dir, ogLocale] of added) {
      expect(getLocale(code)).toMatchObject({ code, nativeName, englishName, dir, ogLocale });
    }
  });

  it('marks Arabic variants, Urdu, Persian, and Western Punjabi as right-to-left', () => {
    expect(isRtlLocale('ar')).toBe(true);
    expect(isRtlLocale('ar-EG')).toBe(true);
    expect(isRtlLocale('ur')).toBe(true);
    expect(isRtlLocale('fa')).toBe(true);
    expect(isRtlLocale('pnb')).toBe(true);
    expect(isRtlLocale('en')).toBe(false);
    expect(isRtlLocale('hi')).toBe(false);
    expect(isRtlLocale('ko')).toBe(false);
    expect(isRtlLocale('yue')).toBe(false);
  });

  it('validates locale codes without accepting close imitations', () => {
    expect(isLocale('vi')).toBe(true);
    expect(isLocale('zh-CN')).toBe(true);
    expect(isLocale('ar-EG')).toBe(true);
    expect(isLocale('yue')).toBe(true);
    expect(isLocale('wuu')).toBe(true);
    expect(isLocale('pnb')).toBe(true);
    expect(isLocale('fa')).toBe(true);
    expect(isLocale('zh-cn')).toBe(false);
    expect(isLocale('zh-HK')).toBe(false);
    expect(isLocale('fa-IR')).toBe(false);
    expect(isLocale('pa-PK')).toBe(false);
    expect(isLocale('xx')).toBe(false);
    expect(isLocale('')).toBe(false);
  });
});

describe('translator', () => {
  it('returns source copy for the active locale', () => {
    const t = createTranslator(en);
    expect(t('home.heroTitleLine1')).toBe('Everything you need.');
    expect(t('home.heroTitleLine2')).toBe('Nothing you upload.');
  });

  it('interpolates every placeholder occurrence', () => {
    const t = createTranslator(en);
    expect(t('footer.rights', { year: 2030 })).toContain('2030');
    expect(t('footer.rights', { year: 2030 })).toContain('EpixTools');
    expect(t('footer.rights', { year: 2030 })).not.toContain('Phạm Văn Định');
    expect(t('youtube.downloadButton', { quality: 'HD' })).toBe('Download HD');
  });

  it('does not interpret replacement text as a template', () => {
    const t = createTranslator(en);
    expect(t('youtube.downloadButton', { quality: '$& {year}' })).toBe(
      'Download $& {year}',
    );
  });
});

describe('locale catalogs', () => {
  const sourceKeys = Object.keys(en);

  const PROTECTED_TOKENS = [
    'EpixTools',
    'Google Analytics',
    'Google Tag Manager',
    'YouTube',
    'Wi-Fi',
    'JWT',
    'UUID',
    'MD5',
    'EXIF',
    'WCAG',
    'CSV',
    'ZIP',
    'ICO',
    'AES',
    'PPI',
    'HD',
    'GUID',
    'SSID',
    'WPA2',
    'Argon2',
    'bcrypt',
    'scrypt',
    'localStorage',
    'Math.random',
    'crypto.getRandomValues',
    'XMLHttpRequest',
    'epixtools.com',
    'epixtools-theme',
    'epixtools-analytics-notice',
  ];

  const PROTECTED_LABELS: Record<string, RegExp> = {
    'tag.png': /PNG/,
    'tag.svg': /SVG/,
    'tag.webp': /WebP/i,
    'tag.jpeg': /JPEG/,
    'tag.json': /JSON/,
    'tag.csv': /CSV/,
    'tag.exif': /EXIF/,
    'tag.wcag': /WCAG/,
    'tag.jwt': /JWT/,
    'tag.uuid': /UUID/,
    'tag.md5': /MD5/,
    'tag.base64': /Base64/,
    'tag.ico': /ICO/,
    'tag.gps': /GPS/,
    'tag.hsl': /HSL/,
    'tag.rgb': /RGB/,
    'tag.hex': /HEX/,
    'tag.css': /CSS/,
    'tag.url': /URL/,
    'tag.wifi': /Wi-Fi/,
    'tag.youtube': /YouTube/,
    'tag.sha256': /SHA-256/,
    'tag.sha512': /SHA-512/,
    'sha.algorithmSha256': /SHA-256/,
    'sha.algorithmSha512': /SHA-512/,
    'qr.downloadPng': /PNG/,
    'qr.downloadSvg': /SVG/,
    'compress.formatPng': /PNG/,
    'compress.formatJpeg': /JPEG/,
    'compress.formatWebp': /WebP/i,
  };

  it('provides a catalog for every locale', () => {
    expect(Object.keys(catalogs).sort()).toEqual([...LOCALE_CODES].sort());
  });

  for (const code of EXPECTED_LOCALES) {
    it(`${code} has every key, a non-empty value, and matching placeholders`, () => {
      const catalog = catalogs[code] as Record<string, string> | undefined;
      expect(catalog, `missing catalog ${code}`).toBeDefined();
      if (!catalog) return;

      expect(Object.keys(catalog)).toEqual(sourceKeys);
      for (const key of sourceKeys) {
        const value = catalog[key];
        expect(typeof value, `${code}:${key}`).toBe('string');
        expect(value?.trim().length, `${code}:${key}`).toBeGreaterThan(0);
        expect(placeholders(value ?? ''), `${code}:${key} placeholders`).toEqual(
          placeholders(en[key as keyof typeof en]),
        );
      }
    });
  }

  it('keeps brand and protected technical names intact', () => {
    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      for (const key of sourceKeys) {
        const source = en[key as keyof typeof en];
        for (const token of PROTECTED_TOKENS) {
          if (source.includes(token)) {
            expect(catalog[key], `${code}:${key} keeps ${token}`).toContain(token);
          }
        }
      }
      for (const [key, pattern] of Object.entries(PROTECTED_LABELS)) {
        expect(catalog[key], `${code}:${key} keeps ${pattern.source}`).toMatch(pattern);
      }
    }
  });

  it('renders the locale count from LOCALE_CODES.length in every catalog', () => {
    const count = String(LOCALE_CODES.length);
    const countKeys = [
      'home.heroProofLanguages',
      'home.languagesTitle',
      'home.statLanguagesValue',
      'about.principle3Body',
    ] as const;
    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      for (const key of countKeys) {
        expect(catalog[key], `${code}:${key} placeholder`).toContain('{count}');
        const rendered = t(code, key);
        expect(rendered, `${code}:${key} rendered`).toContain(count);
        expect(rendered, `${code}:${key} unresolved`).not.toContain('{count}');
      }
      expect(t(code, 'home.heroProofLanguages'), `${code} proof`).not.toContain('20');
      if (code === 'en') {
        expect(t('en', 'home.heroProofLanguages')).toBe(`${count} languages`);
        expect(t('en', 'home.languagesTitle')).toBe(`${count} languages. Same simple tools.`);
        expect(t('en', 'home.statLanguagesValue')).toBe(count);
        expect(t('en', 'about.principle3Body')).toContain(`available in ${count} languages`);
      }
    }
  });

  it('never mentions GitHub or GitHub Pages in any localized UI copy', () => {
    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      for (const [key, value] of Object.entries(catalog)) {
        expect(value, `${code}:${key}`).not.toMatch(/github|GitHub Pages/i);
      }
    }
  });

  it('describes always-on Google Analytics truthfully in every catalog', () => {
    expect(en['analyticsNotice.title']).toBe('This site uses Google Analytics.');
    expect(en['analyticsNotice.accept']).toBe('Agree');
    expect(en['analyticsNotice.body']).toBe(
      'Analytics is always on and helps us understand how the site is used. We never send your files, text, or tool inputs to Google.',
    );
    expect(en['analyticsNotice.body']).not.toMatch(/Privacy settings|Allow analytics|Essential only/);
    expect(en['privacy.analyticsBody']).toContain('automatically on every page view');
    expect(en['privacy.analyticsBody']).toContain('There is no opt-out control');
    expect(en['privacy.analyticsBody']).toContain('always on');
    expect(Object.keys(en).some((key) => key.startsWith('consent.'))).toBe(false);

    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      for (const key of ['analyticsNotice.title', 'analyticsNotice.body', 'analyticsNotice.accept']) {
        expect(catalog[key], `${code}:${key}`).toBeTruthy();
        if (code !== 'en') {
          expect(catalog[key], `${code}:${key}`).not.toBe(en[key as keyof typeof en]);
        }
      }
      expect(catalog['analyticsNotice.title'], `${code}: provider`).toContain('Google Analytics');
      expect(catalog['analyticsNotice.body'], `${code}: Google destination`).toContain('Google');
      expect(catalog['analyticsNotice.body'], `${code}: concise notice`).not.toContain('EpixTools');
      expect(catalog['privacy.storageBody'], `${code}: theme key`).toContain('epixtools-theme');
      expect(catalog['privacy.storageBody'], `${code}: notice key`).toContain('epixtools-analytics-notice');
      expect(catalog['privacy.storageBody'], `${code}: acknowledgement value`).toContain('acknowledged');
      expect(catalog['privacy.storageBody'], `${code}: retired key absent`).not.toContain('epixtools-analytics-consent');
      expect(catalog['privacy.analyticsBody'], `${code}: GTM`).toContain('Google Analytics');
      expect(catalog['privacy.analyticsBody'], `${code}: analytics tag manager`).toContain('Google Tag Manager');
      expect(catalog['privacy.analyticsBody'], `${code}: cookies`).toContain('_ga');
      expect(catalog['privacy.analyticsBody'], `${code}: cookie wildcard`).toContain('_ga_*');
      expect(catalog['privacy.effectiveDate'], `${code}: privacy date`).toContain('2026');
      expect(catalog['terms.effectiveDate'], `${code}: terms date`).toContain('2026');
      expect(catalog['footer.rights'], `${code}: rights`).not.toContain('Phạm Văn Định');
    }
  });

  it('keeps creator names and tool-specific legal references out of public copy', () => {
    const publicKeys = sourceKeys.filter(
      (key) =>
        key === 'footer.rights' ||
        key.startsWith('about.') ||
        key.startsWith('contact.') ||
        key.startsWith('privacy.') ||
        key.startsWith('terms.'),
    );
    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      for (const key of publicKeys) {
        const value = catalog[key] ?? '';
        expect(value, `${code}:${key}`).not.toContain('Phạm Văn Định');
        expect(value, `${code}:${key}`).not.toMatch(/YouTube|i\.ytimg\.com|Buy Me a Coffee|Patreon/i);
        expect(value, `${code}:${key}`).not.toMatch(/Vietnam|Việt Nam/i);
      }
    }
  });

  it('ships the new home and directory tag keys in every catalog', () => {
    for (const code of LOCALE_CODES) {
      const catalog = catalogs[code] as Record<string, string>;
      expect(catalog['home.statToolsValue'], `${code}: tool count placeholder`).toBe('{count}');
      expect(catalog['home.statLanguagesValue'], `${code}: language count`).toBe('{count}');
      expect(catalog['home.categoryCount'], `${code}: category count`).toContain('{count}');
      expect(catalog['tools.allTags'], `${code}: all tags`).toContain('{count}');
    }
  });
});
