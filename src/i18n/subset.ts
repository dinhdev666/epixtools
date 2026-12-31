import type { LocaleCode } from './config';
import type { Messages, TranslationKey } from './en';
import { getMessages } from './index';

/**
 * Strings the sticky header, appearance/language menus and quick search need.
 * Keeping this subset separate prevents the whole growing catalog from being
 * serialized into the header island on every page.
 */
export const SHELL_KEYS = [
  'common.close',
  'common.external',
  'theme.label',
  'theme.light',
  'theme.system',
  'theme.dark',
  'theme.triggerAria',
  'nav.brandAria',
  'nav.home',
  'nav.tools',
  'nav.about',
  'nav.contact',
  'nav.privacy',
  'nav.terms',
  'nav.donate',
  'nav.allTools',
  'nav.mainLabel',
  'nav.openMenu',
  'nav.closeMenu',
  'nav.chooseLanguage',
  'nav.languageSearch',
  'nav.languageEmpty',
  'nav.currentLanguage',
  'search.open',
  'search.dialogLabel',
  'search.placeholder',
  'search.hint',
  'search.loading',
  'search.error',
  'search.retry',
  'search.suggested',
  'search.resultsLabel',
  'search.resultsCount',
  'search.noResultsTitle',
  'search.noResultsBody',
  'search.seeAll',
  'search.close',
  'search.clear',
  'tools.new',
] as const satisfies readonly TranslationKey[];

export type ShellMessages = Pick<Messages, (typeof SHELL_KEYS)[number]>;

export const DIRECTORY_KEYS = [
  'common.close',
  'search.clear',
  'tools.searchLabel',
  'tools.searchPlaceholder',
  'tools.categoryLabel',
  'tools.tagsLabel',
  'tools.allTags',
  'tools.tagSearchLabel',
  'tools.tagSearchPlaceholder',
  'tools.noTagsFound',
  'tools.showMoreTags',
  'tools.allCategories',
  'tools.clearFilters',
  'tools.resultsCount',
  'tools.emptyTitle',
  'tools.emptyBody',
  'tools.new',
  'tool.open',
] as const satisfies readonly TranslationKey[];

export type DirectoryMessages = Pick<Messages, (typeof DIRECTORY_KEYS)[number]>;

export function pickMessages<K extends TranslationKey>(
  messages: Messages,
  keys: readonly K[],
): Pick<Messages, K> {
  const picked = {} as Record<K, string>;
  for (const key of keys) picked[key] = messages[key];
  return picked;
}

export function getShellMessages(locale: LocaleCode): ShellMessages {
  return pickMessages(getMessages(locale), SHELL_KEYS);
}

export function getDirectoryMessages(locale: LocaleCode): DirectoryMessages {
  return pickMessages(getMessages(locale), DIRECTORY_KEYS);
}
