import type { LocaleCode } from './config';
import en from './en';
import type { Messages, TranslationKey } from './en';
import ar from './locales/ar';
import arEG from './locales/ar-EG';
import bn from './locales/bn';
import de from './locales/de';
import es from './locales/es';
import fr from './locales/fr';
import hi from './locales/hi';
import id from './locales/id';
import ja from './locales/ja';
import mr from './locales/mr';
import pcm from './locales/pcm';
import pt from './locales/pt';
import ru from './locales/ru';
import ta from './locales/ta';
import te from './locales/te';
import tr from './locales/tr';
import ur from './locales/ur';
import vi from './locales/vi';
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
  tr,
  ta,
  vi,
} as Record<LocaleCode, Messages>;

export function getMessages(locale: LocaleCode): Messages {
  return catalogs[locale] ?? catalogs.en;
}

export function t(
  locale: LocaleCode,
  key: TranslationKey,
  vars?: TranslationVars,
): string {
  return createTranslator(getMessages(locale))(key, vars);
}
