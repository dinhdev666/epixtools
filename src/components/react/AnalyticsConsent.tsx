import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { loadGoogleTagManager, revokeAnalytics } from '@/lib/analytics/browser';
import type { GtmLoadResult } from '@/lib/analytics/browser';
import { CONSENT_STORAGE_KEY } from '@/lib/analytics/consent';
import {
  getConsentSnapshot,
  getConsentServerSnapshot,
  initializeConsent,
  subscribeConsent,
  syncConsentFromStorage,
  updateConsent,
} from '@/lib/analytics/consentClient';

export interface ConsentCopy {
  title: string;
  body: string;
  statusOn: string;
  statusOff: string;
  statusError: string;
  accept: string;
  decline: string;
  revoke: string;
  retry: string;
  close: string;
}

interface AnalyticsConsentProps {
  containerId: string;
  copy: ConsentCopy;
}

const TITLE_ID = 'analytics-consent-title';
const BODY_ID = 'analytics-consent-body';

/**
 * Consent-first analytics boundary. Nothing from Google is requested until the
 * visitor explicitly allows it; withdrawal reloads into a clean document.
 */
export default function AnalyticsConsent({ containerId, copy }: AnalyticsConsentProps) {
  const status = useSyncExternalStore(
    subscribeConsent,
    getConsentSnapshot,
    getConsentServerSnapshot,
  );
  const [manuallyOpen, setManuallyOpen] = useState(false);
  const [closedUndecided, setClosedUndecided] = useState(false);
  const [loadState, setLoadState] = useState<'idle' | GtmLoadResult>('idle');
  const bannerRef = useRef<HTMLElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const focusOnOpenRef = useRef(false);
  const hadLoadFailureRef = useRef(false);
  const open = manuallyOpen || (status === 'undecided' && !closedUndecided);

  // Read the stored choice after hydration so server and client markup agree.
  useEffect(() => {
    initializeConsent();
  }, []);

  const handleGtmSettled = useCallback((result: GtmLoadResult) => {
    setLoadState(result);
    if (result === 'failed') {
      // Tell the visitor instead of claiming analytics is running. Keep the
      // banner open with Retry and Turn off actions.
      hadLoadFailureRef.current = true;
      focusOnOpenRef.current = true;
      setManuallyOpen(true);
    } else if (hadLoadFailureRef.current) {
      // Only a retry after a visible error auto-closes. If the visitor opened
      // settings manually while a slow first load was pending, leave it open.
      hadLoadFailureRef.current = false;
      setManuallyOpen(false);
    }
  }, []);

  // Granting is the only path that injects GTM. The loader is idempotent.
  useEffect(() => {
    if (status === 'granted') {
      loadGoogleTagManager(containerId, document, window, handleGtmSettled);
    }
  }, [status, containerId, handleGtmSettled]);

  // A choice revoked in another tab or while this page sat in bfcache must
  // stop an already-running container, not wait for a fresh navigation.
  useEffect(() => {
    const reconcile = () => {
      const wasGranted = getConsentSnapshot() === 'granted';
      const next = syncConsentFromStorage();
      if (wasGranted && next !== 'granted') revokeAnalytics();
    };
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== null && event.key !== CONSENT_STORAGE_KEY) return;
      reconcile();
    };
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reconcile();
    };
    window.addEventListener('storage', handleStorage);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  // Reflect state on <html> for consumers, tests and banner spacing hooks.
  useEffect(() => {
    const root = document.documentElement;
    if (status === null) {
      delete root.dataset.analyticsConsent;
      return;
    }
    root.dataset.analyticsConsent = status;
    return () => {
      delete root.dataset.analyticsConsent;
    };
  }, [status]);

  // The footer control is static Astro markup outside this React root.
  useEffect(() => {
    const handleFooterClick = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const trigger = target.closest<HTMLElement>('[data-analytics-preferences]');
      if (!trigger) return;
      event.preventDefault();
      returnFocusRef.current = trigger;
      focusOnOpenRef.current = true;
      setManuallyOpen(true);
    };
    document.addEventListener('click', handleFooterClick);
    return () => document.removeEventListener('click', handleFooterClick);
  }, []);

  // Reopening from the footer moves focus into the region; first visit does not.
  useEffect(() => {
    if (!manuallyOpen || !focusOnOpenRef.current) return;
    focusOnOpenRef.current = false;
    bannerRef.current?.focus();
  }, [manuallyOpen]);

  // Escape closes only while focus is inside the non-modal banner and restores
  // the footer trigger. Listening on the document avoids an interaction handler
  // on the landmark element itself.
  useEffect(() => {
    if (!open) return;
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      const banner = bannerRef.current;
      const active = document.activeElement;
      if (!banner || !(active === banner || (active instanceof Node && banner.contains(active)))) {
        return;
      }
      event.stopPropagation();
      setManuallyOpen(false);
      if (status === 'undecided') setClosedUndecided(true);
      const target = returnFocusRef.current;
      returnFocusRef.current = null;
      if (target?.isConnected) target.focus();
    };
    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [open, status]);

  // Reserve room below the document so the fixed banner never buries page controls.
  useEffect(() => {
    const root = document.documentElement;
    const banner = bannerRef.current;
    if (!open || !banner) {
      root.removeAttribute('data-analytics-banner');
      root.style.removeProperty('--analytics-banner-height');
      return;
    }
    root.setAttribute('data-analytics-banner', 'open');
    const syncHeight = () => {
      root.style.setProperty(
        '--analytics-banner-height',
        `${Math.ceil(banner.getBoundingClientRect().height)}px`,
      );
    };
    syncHeight();
    let observer: ResizeObserver | undefined;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(syncHeight);
      observer.observe(banner);
    }
    window.addEventListener('resize', syncHeight);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', syncHeight);
      root.removeAttribute('data-analytics-banner');
      root.style.removeProperty('--analytics-banner-height');
    };
  }, [open, status]);

  const restoreFooterFocus = () => {
    const target = returnFocusRef.current;
    returnFocusRef.current = null;
    if (target?.isConnected) target.focus();
  };

  const closeBanner = () => {
    setManuallyOpen(false);
    if (status === 'undecided') setClosedUndecided(true);
    restoreFooterFocus();
  };

  const allowAnalytics = () => {
    updateConsent('granted');
    setManuallyOpen(false);
    restoreFooterFocus();
  };

  const declineAnalytics = () => {
    updateConsent('denied');
    setManuallyOpen(false);
    restoreFooterFocus();
  };

  const turnOffAnalytics = () => {
    updateConsent('denied');
    setManuallyOpen(false);
    restoreFooterFocus();
    revokeAnalytics();
  };

  const retryAnalytics = () => {
    loadGoogleTagManager(containerId, document, window, handleGtmSettled);
  };

  if (!open || status === null) return null;
  const isGranted = status === 'granted';
  const failed = isGranted && loadState === 'failed';
  const state = failed ? 'failed' : isGranted ? 'granted' : 'off';

  return (
    <div className="analytics-banner">
      <section
        ref={bannerRef}
        className="analytics-banner-inner"
        aria-labelledby={TITLE_ID}
        aria-describedby={BODY_ID}
        tabIndex={-1}
        data-analytics-consent-banner="visible"
        data-consent-state={state}
      >
        <div className="analytics-banner-main">
          <div className="analytics-banner-heading">
            <h2 id={TITLE_ID} className="analytics-banner-title">
              {copy.title}
            </h2>
            <button
              type="button"
              className="btn-icon analytics-banner-close"
              aria-label={copy.close}
              title={copy.close}
              onClick={closeBanner}
            >
              <X size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
          <p className="analytics-status" role="status" aria-live="polite">
            <span className="analytics-status-dot" aria-hidden="true" />
            {failed ? copy.statusError : isGranted ? copy.statusOn : copy.statusOff}
          </p>
          <p id={BODY_ID} className="analytics-banner-body">
            {copy.body}
          </p>
        </div>
        <div className="analytics-banner-actions">
          {failed ? (
            <>
              <button type="button" className="btn btn-primary" onClick={retryAnalytics}>
                {copy.retry}
              </button>
              <button type="button" className="btn btn-secondary analytics-revoke" onClick={turnOffAnalytics}>
                {copy.revoke}
              </button>
            </>
          ) : isGranted ? (
            <button type="button" className="btn btn-secondary analytics-revoke" onClick={turnOffAnalytics}>
              {copy.revoke}
            </button>
          ) : (
            <>
              <button type="button" className="btn btn-primary" onClick={allowAnalytics}>
                {copy.accept}
              </button>
              <button type="button" className="btn btn-secondary" onClick={declineAnalytics}>
                {copy.decline}
              </button>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
