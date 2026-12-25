export const NOTICE_STORAGE_KEY = 'epixtools-analytics-notice';
export const NOTICE_ACKNOWLEDGED = 'acknowledged';
/** Retired choice key. It is ignored for loading and removed when a page mounts. */
export const LEGACY_CONSENT_STORAGE_KEY = 'epixtools-analytics-consent';

export interface NoticeStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem?(key: string): void;
}

export function isNoticeAcknowledged(storage: NoticeStorage | undefined): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(NOTICE_STORAGE_KEY) === NOTICE_ACKNOWLEDGED;
  } catch {
    return false;
  }
}

/** Persist acknowledgement only. Failure means the notice returns next visit. */
export function acknowledgeNotice(storage: NoticeStorage | undefined): boolean {
  if (!storage) return false;
  try {
    storage.setItem(NOTICE_STORAGE_KEY, NOTICE_ACKNOWLEDGED);
    return true;
  } catch {
    return false;
  }
}

export function clearLegacyConsent(storage: NoticeStorage | undefined): void {
  if (!storage) return;
  try {
    storage.removeItem?.(LEGACY_CONSENT_STORAGE_KEY);
  } catch {
    // Unreadable storage is treated as unacknowledged; analytics still loads.
  }
}
