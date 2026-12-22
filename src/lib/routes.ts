import { DEFAULT_LOCALE, LOCALES } from '@/i18n/config';
import type { LocaleCode } from '@/i18n/config';

export const ROUTE_KEYS = ['home', 'qr', 'compress', 'youtube'] as const;
export type RouteKey = (typeof ROUTE_KEYS)[number];

export const TOOL_SLUGS = ['qr-code', 'compress-image', 'youtube-thumbnail'] as const;
export type ToolSlug = (typeof TOOL_SLUGS)[number];
export type ToolRouteKey = Exclude<RouteKey, 'home'>;

const ROUTE_PATHS: Record<RouteKey, string> = {
  home: '/',
  qr: '/tools/qr-code/',
  compress: '/tools/compress-image/',
  youtube: '/tools/youtube-thumbnail/',
};

const TOOL_ROUTES: Record<ToolSlug, ToolRouteKey> = {
  'qr-code': 'qr',
  'compress-image': 'compress',
  'youtube-thumbnail': 'youtube',
};

const TOOL_ROUTE_TO_SLUG: Record<ToolRouteKey, ToolSlug> = {
  qr: 'qr-code',
  compress: 'compress-image',
  youtube: 'youtube-thumbnail',
};

export function localizePath(locale: LocaleCode, route: RouteKey): string {
  const routePath = ROUTE_PATHS[route];
  if (locale === DEFAULT_LOCALE) return routePath;
  return routePath === '/' ? `/${locale}/` : `/${locale}${routePath}`;
}

export function toolPath(slug: string): string | null {
  if (!isToolSlug(slug)) return null;
  return ROUTE_PATHS[TOOL_ROUTES[slug]];
}

export function localizeToolPath(locale: LocaleCode, slug: string): string | null {
  if (!isToolSlug(slug)) return null;
  return localizePath(locale, TOOL_ROUTES[slug]);
}

export function isToolSlug(value: string): value is ToolSlug {
  return (TOOL_SLUGS as readonly string[]).includes(value);
}

export function getToolRoute(slug: ToolSlug): ToolRouteKey {
  return TOOL_ROUTES[slug];
}

export function getToolSlug(route: ToolRouteKey): ToolSlug {
  return TOOL_ROUTE_TO_SLUG[route];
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
