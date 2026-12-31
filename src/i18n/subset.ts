import type { LocaleCode } from './config';
import type { Messages, TranslationKey } from './en';
import { getMessages } from './index';
import type { ToolRouteKey } from '@/lib/tools/registry';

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
  'search.loading',
  'search.error',
  'search.retry',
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
/** Extra translation namespaces some studios reuse from neighbouring tools. */
const TOOL_EXTRA_PREFIXES: Partial<Record<ToolRouteKey, readonly string[]>> = {
  contrast: ['color'],
  convert: ['compress'],
  crop: ['compress'],
  exif: ['compress'],
  palette: ['compress'],
  resize: ['compress'],
  rotate: ['compress', 'convert'],
  jwt: ['timestamp'],
  sha: ['md5'],
};

/**
 * Only the active studio's own namespace, its registry copy and shared common
 * strings are serialized into the tool page island. Other tool namespaces are
 * included only where a studio explicitly reuses them.
 */
export function getToolMessages(locale: LocaleCode, route: ToolRouteKey): Messages {
  const extras = TOOL_EXTRA_PREFIXES[route] ?? [];
  const prefixes = [route + '.', 'tool.' + route + '.', 'common.', ...extras.map((prefix) => prefix + '.')];
  const picked: Record<string, string> = {};
  for (const [key, value] of Object.entries(getMessages(locale))) {
    if (prefixes.some((prefix) => key.startsWith(prefix))) picked[key] = value;
  }
  return picked as Messages;
}
