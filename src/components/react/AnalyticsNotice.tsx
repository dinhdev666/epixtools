import { useEffect, useRef, useState } from 'react';
import { loadGoogleTagManager } from '@/lib/analytics/browser';
import {
  acknowledgeNotice,
  clearLegacyConsent,
  isNoticeAcknowledged,
} from '@/lib/analytics/notice';
import type { NoticeStorage } from '@/lib/analytics/notice';

export interface AnalyticsNoticeCopy {
  title: string;
  body: string;
  accept: string;
}

interface AnalyticsNoticeProps {
  containerId: string;
  copy: AnalyticsNoticeCopy;
}

const TITLE_ID = 'analytics-notice-title';
const BODY_ID = 'analytics-notice-body';

function browserStorage(): NoticeStorage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/**
 * Google Analytics is always on when the build enables it. This island loads
 * the official container once on mount and shows an informational notice with
 * a single acknowledgement action until the visitor dismisses it.
 */
export default function AnalyticsNotice({ containerId, copy }: AnalyticsNoticeProps) {
  const [open, setOpen] = useState(false);
  const bannerRef = useRef<HTMLElement>(null);

  useEffect(() => {
    const storage = browserStorage();
    clearLegacyConsent(storage);
    loadGoogleTagManager(containerId, document, window);
    if (isNoticeAcknowledged(storage)) return;
    // Defer the open state to the next frame so hydration settles first.
    const frame = requestAnimationFrame(() => setOpen(true));
    return () => cancelAnimationFrame(frame);
  }, [containerId]);

  // Reserve room below the document so the fixed notice never buries page controls.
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
  }, [open]);

  const acknowledge = () => {
    acknowledgeNotice(browserStorage());
    setOpen(false);
  };

  if (!open) return null;

  return (
    <div className="analytics-banner">
      <section
        ref={bannerRef}
        className="analytics-banner-inner"
        aria-labelledby={TITLE_ID}
        aria-describedby={BODY_ID}
        data-analytics-notice="open"
      >
        <div className="analytics-banner-main">
          <h2 id={TITLE_ID} className="analytics-banner-title">
            {copy.title}
          </h2>
          <p id={BODY_ID} className="analytics-banner-body">
            {copy.body}
          </p>
        </div>
        <div className="analytics-banner-actions">
          <button type="button" className="btn btn-primary" onClick={acknowledge}>
            {copy.accept}
          </button>
        </div>
      </section>
    </div>
  );
}
