import { resolveAnalyticsConfig } from '@/lib/analytics/config';

/**
 * Build-time analytics settings. Change the default container in
 * src/lib/analytics/config.ts or override it with PUBLIC_GTM_CONTAINER_ID.
 * Google tags, GA4 measurement IDs and triggers live in the GTM container.
 */
export const ANALYTICS = resolveAnalyticsConfig(import.meta.env);
