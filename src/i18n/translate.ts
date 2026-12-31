import en from './en';
import type { Messages, TranslationKey } from './en';

export type TranslationVars = Record<string, string | number>;

export type Translator = (key: TranslationKey, vars?: TranslationVars) => string;

/**
 * Build a tiny translator around an already-loaded message catalog.
 * Client islands receive one catalog as a prop, so they never bundle all 30 locales.
 */
export function createTranslator(messages: Partial<Messages>): Translator {
  return (key, vars) => {
    const template = messages[key] ?? en[key] ?? key;
    if (!vars) return template;
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
      Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
    );
  };
}
