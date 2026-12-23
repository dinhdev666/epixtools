import type { LocaleCode } from '@/i18n/config';
import { getMessages } from '@/i18n';
import { createTranslator } from '@/i18n/translate';
import { localizePath } from '@/lib/routes';
import { categoryKey, tagKey, toolMetaKey } from '@/lib/tools/catalog';
import { TOOLS } from '@/lib/tools/registry';
import type { ToolSearchEntry } from './types';

/** Build the localized discovery index for one locale (used at build time). */
export function buildToolSearchIndex(locale: LocaleCode): ToolSearchEntry[] {
  const t = createTranslator(getMessages(locale));
  return TOOLS.map((tool) => ({
    id: tool.id,
    slug: tool.slug,
    path: localizePath(locale, tool.id),
    title: t(toolMetaKey(tool.id, 'name')),
    description: t(toolMetaKey(tool.id, 'cardDescription')),
    category: tool.category,
    categoryLabel: t(categoryKey(tool.category)),
    tags: [...tool.tags],
    tagLabels: tool.tags.map((tag) => t(tagKey(tag))),
    icon: tool.icon,
    featured: tool.featured,
    isNew: tool.isNew,
  }));
}
