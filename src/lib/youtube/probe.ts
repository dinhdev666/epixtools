import {
  THUMBNAIL_QUALITIES,
  isAcceptableProbe,
  thumbnailUrl,
} from './thumbnails';
import type { ThumbnailQuality, ThumbnailQualityId } from './thumbnails';

export const PROBE_TIMEOUT_MS = 8000;

/** Ask the browser to load one public thumbnail; reject 404s, placeholders, and timeouts. */
export function probeThumbnail(
  videoId: string,
  quality: ThumbnailQuality,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<boolean> {
  if (typeof Image === 'undefined') return Promise.resolve(false);
  return new Promise((resolve) => {
    const image = new Image();
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      image.onload = null;
      image.onerror = null;
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    image.onload = () => finish(isAcceptableProbe(quality, image.naturalWidth));
    image.onerror = () => finish(false);
    image.referrerPolicy = 'no-referrer';
    image.src = thumbnailUrl(videoId, quality);
  });
}

/** Probe all four sizes in parallel, returning only those genuinely available. */
export async function findAvailableQualities(
  videoId: string,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<ThumbnailQualityId[]> {
  const results = await Promise.all(
    THUMBNAIL_QUALITIES.map(async (quality) => ({
      id: quality.id,
      ok: await probeThumbnail(videoId, quality, timeoutMs),
    })),
  );
  return results.filter((result) => result.ok).map((result) => result.id);
}
