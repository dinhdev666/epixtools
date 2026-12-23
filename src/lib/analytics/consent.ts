export const CONSENT_STORAGE_KEY = 'epixtools-analytics-consent';

export type AnalyticsConsent = 'granted' | 'denied';

export interface ConsentStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function parseConsent(value: string | null | undefined): AnalyticsConsent | undefined {
  return value === 'granted' || value === 'denied' ? value : undefined;
}

export function readConsent(storage: ConsentStorage | undefined): AnalyticsConsent | undefined {
  if (!storage) return undefined;
  try {
    return parseConsent(storage.getItem(CONSENT_STORAGE_KEY));
  } catch {
    return undefined;
  }
}

/**
 * Persist the visitor's explicit choice. When a denial cannot be written,
 * removing an older grant is the safest fallback: the next page is then
 * undecided (off by default) instead of re-enabling analytics.
 */
export function storeConsent(
  storage: ConsentStorage | undefined,
  value: AnalyticsConsent,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(CONSENT_STORAGE_KEY, value);
    return true;
  } catch {
    if (value === 'denied') {
      try {
        storage.removeItem?.(CONSENT_STORAGE_KEY);
      } catch {
        // Storage is unavailable; the caller still reloads into the off default.
      }
    }
    return false;
  }
}
