import { readConsent, storeConsent } from './consent';
import type { ConsentStorage } from './consent';

export type ConsentStatus = 'undecided' | 'granted' | 'denied';
export type ConsentSnapshot = ConsentStatus | null;

function browserStorage(): ConsentStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/*
 * Tiny per-page external store shared by the consent island and directory UI.
 * `null` is the pre-hydration/server snapshot; `undecided` means storage held
 * no valid choice, so the banner should ask. Browser reads stay outside React
 * state so hydration cannot cause cascading effect renders.
 */
let snapshot: ConsentSnapshot = null;
const listeners = new Set<() => void>();

function emitConsent(): void {
  for (const listener of [...listeners]) listener();
}

export function initializeConsent(): void {
  if (snapshot !== null) return;
  snapshot = readConsent(browserStorage()) ?? 'undecided';
  emitConsent();
}

export function updateConsent(value: 'granted' | 'denied'): void {
  storeConsent(browserStorage(), value);
  snapshot = value;
  emitConsent();
}

/**
 * Re-read storage after a cross-tab change or bfcache restore. Returns the
 * fresh status so a previously granted page can stop an already-loaded GTM.
 */
export function syncConsentFromStorage(): ConsentStatus {
  const next = readConsent(browserStorage()) ?? 'undecided';
  if (snapshot !== next) {
    snapshot = next;
    emitConsent();
  }
  return next;
}

export function subscribeConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getConsentSnapshot(): ConsentSnapshot {
  return snapshot;
}

export function getConsentServerSnapshot(): ConsentSnapshot {
  return null;
}
