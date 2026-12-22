export const LOCALE_CODES = [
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

export type LocaleCode = (typeof LOCALE_CODES)[number];
export type TextDirection = 'ltr' | 'rtl';

export interface LocaleDefinition {
  code: LocaleCode;
  nativeName: string;
  englishName: string;
  dir: TextDirection;
  ogLocale: string;
}

export const LOCALES: readonly LocaleDefinition[] = [
  { code: 'en', nativeName: 'English', englishName: 'English', dir: 'ltr', ogLocale: 'en_US' },
  { code: 'zh-CN', nativeName: '简体中文', englishName: 'Chinese (Simplified)', dir: 'ltr', ogLocale: 'zh_CN' },
  { code: 'hi', nativeName: 'हिन्दी', englishName: 'Hindi', dir: 'ltr', ogLocale: 'hi_IN' },
  { code: 'es', nativeName: 'Español', englishName: 'Spanish', dir: 'ltr', ogLocale: 'es_ES' },
  { code: 'ar', nativeName: 'العربية', englishName: 'Arabic (Modern Standard)', dir: 'rtl', ogLocale: 'ar_AR' },
  { code: 'fr', nativeName: 'Français', englishName: 'French', dir: 'ltr', ogLocale: 'fr_FR' },
  { code: 'bn', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr', ogLocale: 'bn_IN' },
  { code: 'pt', nativeName: 'Português', englishName: 'Portuguese', dir: 'ltr', ogLocale: 'pt_BR' },
  { code: 'id', nativeName: 'Bahasa Indonesia', englishName: 'Indonesian', dir: 'ltr', ogLocale: 'id_ID' },
  { code: 'ur', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl', ogLocale: 'ur_PK' },
  { code: 'ru', nativeName: 'Русский', englishName: 'Russian', dir: 'ltr', ogLocale: 'ru_RU' },
  { code: 'de', nativeName: 'Deutsch', englishName: 'German', dir: 'ltr', ogLocale: 'de_DE' },
  { code: 'ja', nativeName: '日本語', englishName: 'Japanese', dir: 'ltr', ogLocale: 'ja_JP' },
  { code: 'pcm', nativeName: 'Naijá', englishName: 'Nigerian Pidgin', dir: 'ltr', ogLocale: 'en_NG' },
  { code: 'ar-EG', nativeName: 'العربية المصرية', englishName: 'Arabic (Egyptian)', dir: 'rtl', ogLocale: 'ar_EG' },
  { code: 'mr', nativeName: 'मराठी', englishName: 'Marathi', dir: 'ltr', ogLocale: 'mr_IN' },
  { code: 'te', nativeName: 'తెలుగు', englishName: 'Telugu', dir: 'ltr', ogLocale: 'te_IN' },
  { code: 'sw', nativeName: 'Kiswahili', englishName: 'Swahili', dir: 'ltr', ogLocale: 'sw_KE' },
  { code: 'tr', nativeName: 'Türkçe', englishName: 'Turkish', dir: 'ltr', ogLocale: 'tr_TR' },
  { code: 'ha', nativeName: 'Hausa', englishName: 'Hausa', dir: 'ltr', ogLocale: 'ha_NG' },
  { code: 'pnb', nativeName: 'پنجابی', englishName: 'Western Punjabi', dir: 'rtl', ogLocale: 'pa_PK' },
  { code: 'tl', nativeName: 'Tagalog', englishName: 'Tagalog', dir: 'ltr', ogLocale: 'tl_PH' },
  { code: 'ta', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr', ogLocale: 'ta_IN' },
  { code: 'vi', nativeName: 'Tiếng Việt', englishName: 'Vietnamese', dir: 'ltr', ogLocale: 'vi_VN' },
  { code: 'yue', nativeName: '粵語', englishName: 'Cantonese (Yue Chinese)', dir: 'ltr', ogLocale: 'zh_HK' },
  { code: 'wuu', nativeName: '吴语', englishName: 'Wu Chinese', dir: 'ltr', ogLocale: 'zh_CN' },
  { code: 'ko', nativeName: '한국어', englishName: 'Korean', dir: 'ltr', ogLocale: 'ko_KR' },
  { code: 'fa', nativeName: 'فارسی', englishName: 'Persian (Iran)', dir: 'rtl', ogLocale: 'fa_IR' },
  { code: 'it', nativeName: 'Italiano', englishName: 'Italian', dir: 'ltr', ogLocale: 'it_IT' },
  { code: 'jv', nativeName: 'Basa Jawa', englishName: 'Javanese', dir: 'ltr', ogLocale: 'jv_ID' },
];

export const DEFAULT_LOCALE: LocaleCode = 'en';

const localeByCode = new Map<string, LocaleDefinition>(
  LOCALES.map((locale) => [locale.code, locale]),
);

export function isLocale(value: string): value is LocaleCode {
  return localeByCode.has(value);
}

export function getLocale(value: string): LocaleDefinition {
  return localeByCode.get(value) ?? localeByCode.get(DEFAULT_LOCALE)!;
}

export function isRtlLocale(locale: LocaleCode): boolean {
  return getLocale(locale).dir === 'rtl';
}

export function getLocaleCodes(includeDefault = true): LocaleCode[] {
  return LOCALE_CODES.filter((code) => includeDefault || code !== DEFAULT_LOCALE);
}
