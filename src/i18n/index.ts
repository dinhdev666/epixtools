import { LOCALE_CODES } from './config';
import type { LocaleCode } from './config';
import en from './en';
import type { Messages, TranslationKey } from './en';
import ar from './locales/ar';
import arEG from './locales/ar-EG';
import bn from './locales/bn';
import de from './locales/de';
import es from './locales/es';
import fa from './locales/fa';
import fr from './locales/fr';
import ha from './locales/ha';
import hi from './locales/hi';
import id from './locales/id';
import it from './locales/it';
import ja from './locales/ja';
import jv from './locales/jv';
import ko from './locales/ko';
import mr from './locales/mr';
import pcm from './locales/pcm';
import pnb from './locales/pnb';
import pt from './locales/pt';
import ru from './locales/ru';
import sw from './locales/sw';
import ta from './locales/ta';
import te from './locales/te';
import tl from './locales/tl';
import tr from './locales/tr';
import ur from './locales/ur';
import vi from './locales/vi';
import wuu from './locales/wuu';
import yue from './locales/yue';
import zhCN from './locales/zh-CN';
import { createTranslator } from './translate';
import type { TranslationVars } from './translate';

/**
 * Server/build-side catalogs only. Client islands receive one catalog as a prop.
 */
export const catalogs = {
  en,
  'zh-CN': zhCN,
  hi,
  es,
  ar,
  fr,
  bn,
  pt,
  id,
  ur,
  ru,
  de,
  ja,
  pcm,
  'ar-EG': arEG,
  mr,
  te,
  sw,
  tr,
  ha,
  pnb,
  tl,
  ta,
  vi,
  yue,
  wuu,
  ko,
  fa,
  it,
  jv,
} satisfies Record<LocaleCode, Messages>;

export function getMessages(locale: LocaleCode): Messages {
  return catalogs[locale] ?? catalogs.en;
}

export function t(
  locale: LocaleCode,
  key: TranslationKey,
  vars?: TranslationVars,
): string {
  return createTranslator(getMessages(locale))(key, withLanguageCount(key, vars));
}

const LANGUAGE_COUNT_KEYS: ReadonlySet<TranslationKey> = new Set([
  'home.heroProofLanguages',
  'home.languagesTitle',
  'home.statLanguagesValue',
  'about.principle3Body',
]);

function withLanguageCount(
  key: TranslationKey,
  vars?: TranslationVars,
): TranslationVars | undefined {
  if (!LANGUAGE_COUNT_KEYS.has(key)) return vars;
  return { count: LOCALE_CODES.length, ...vars };
}
