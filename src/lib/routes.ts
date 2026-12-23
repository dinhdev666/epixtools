import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';
import type { LocaleCode } from '@/i18n/config';
import {
  TOOL_IDS,
  TOOL_SLUGS,
  getToolById,
  getToolRoute,
  getToolSlug,
  isToolId,
  isToolSlug,
} from '@/lib/tools/registry';
import type { ToolRouteKey, ToolSlug } from '@/lib/tools/registry';

export { TOOL_IDS, TOOL_SLUGS, getToolRoute, getToolSlug, isToolId, isToolSlug };
export type { ToolRouteKey, ToolSlug };

export const PAGE_ROUTE_KEYS = ['home', 'tools', 'about', 'privacy', 'terms', 'contact'] as const;
export type PageRouteKey = (typeof PAGE_ROUTE_KEYS)[number];

export const ROUTE_KEYS = [...PAGE_ROUTE_KEYS, ...TOOL_IDS] as const;
export type RouteKey = (typeof ROUTE_KEYS)[number];

const PAGE_PATHS: Record<PageRouteKey, string> = {
  home: '/',
  tools: '/tools/',
  about: '/about/',
  privacy: '/privacy/',
  terms: '/terms/',
  contact: '/contact/',
};

const ROUTE_PATHS = {
  ...PAGE_PATHS,
  ...Object.fromEntries(TOOL_IDS.map((id) => [id, getToolById(id).path])),
} as Record<RouteKey, string>;

export function localizePath(locale: LocaleCode, route: RouteKey): string {
  const routePath = ROUTE_PATHS[route];
  if (locale === DEFAULT_LOCALE) return routePath;
  return routePath === '/' ? `/${locale}/` : `/${locale}${routePath}`;
}

export function toolPath(slug: string): string | null {
  return isToolSlug(slug) ? ROUTE_PATHS[getToolRoute(slug)] : null;
}

export function localizeToolPath(locale: LocaleCode, slug: string): string | null {
  if (!isToolSlug(slug)) return null;
  return localizePath(locale, getToolRoute(slug));
}

export interface AlternateLink {
  locale: LocaleCode;
  href: string;
}

export function getAlternates(route: RouteKey): AlternateLink[] {
  return LOCALES.map(({ code }) => ({
    locale: code,
    href: localizePath(code, route),
  }));
}

export function absoluteUrl(site: URL | string, path: string): string {
  return new URL(path, site).href;
}
