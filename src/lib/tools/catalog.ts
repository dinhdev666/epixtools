import type { TranslationKey } from '@/i18n/en';
import type { ToolCategoryId, ToolRouteKey, ToolTagId } from './registry';

export type ToolMetaSuffix = 'name' | 'cardDescription' | 'cta';

export function toolMetaKey(tool: ToolRouteKey, suffix: ToolMetaSuffix): TranslationKey {
  return `tool.${tool}.${suffix}` as TranslationKey;
}

export function categoryKey(category: ToolCategoryId): TranslationKey {
  return `category.${category}` as TranslationKey;
}

export function tagKey(tag: ToolTagId): TranslationKey {
  return `tag.${tag}` as TranslationKey;
}
