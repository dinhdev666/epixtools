import type { TranslationKey } from '@/i18n/en';
import type { ToolRouteKey } from './routes';

export const TOOL_FAQ_COUNTS: Record<ToolRouteKey, number> = {
  qr: 3,
  compress: 3,
  youtube: 4,
};

export const TOOL_TIP_COUNTS: Record<ToolRouteKey, number> = {
  qr: 4,
  compress: 4,
  youtube: 3,
};

export function toolKey(route: ToolRouteKey, suffix: string): TranslationKey {
  return `tool.${route}.${suffix}` as TranslationKey;
}

export function featureKey(route: ToolRouteKey, suffix: string): TranslationKey {
  return `${route}.${suffix}` as TranslationKey;
}
