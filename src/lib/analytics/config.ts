export const DEFAULT_GTM_CONTAINER_ID = 'GTM-NH2ZN8H6';

/** GTM web container IDs: uppercase letters and digits after the prefix. */
const GTM_CONTAINER_ID_PATTERN = /^GTM-[A-Z0-9]{4,20}$/;

export interface AnalyticsEnvironment {
  PROD?: boolean;
  PUBLIC_ANALYTICS_ENABLED?: string;
  PUBLIC_GTM_CONTAINER_ID?: string;
}

export type AnalyticsConfig =
  | { enabled: true; containerId: string }
  | { enabled: false; containerId: string | null };

export function normalizeGtmContainerId(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return GTM_CONTAINER_ID_PATTERN.test(normalized) ? normalized : null;
}

function readBooleanFlag(value: string | undefined): boolean | undefined {
  const normalized = value?.trim().toLowerCase();
  if (normalized === 'true') return true;
  if (normalized === 'false') return false;
  return undefined;
}

/**
 * Production builds enable always-on Google Analytics; development builds stay
 * off unless explicitly enabled via PUBLIC_ANALYTICS_ENABLED=true. An invalid
 * container ID always disables analytics rather than guessing at a destination.
 */
export function resolveAnalyticsConfig(env: AnalyticsEnvironment): AnalyticsConfig {
  const requested = readBooleanFlag(env.PUBLIC_ANALYTICS_ENABLED) ?? env.PROD === true;
  const override = env.PUBLIC_GTM_CONTAINER_ID?.trim();
  const containerId = normalizeGtmContainerId(
    override ? override : DEFAULT_GTM_CONTAINER_ID,
  );
  if (requested && containerId) return { enabled: true, containerId };
  return { enabled: false, containerId };
}
