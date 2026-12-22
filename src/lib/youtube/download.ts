import { downloadBlob } from '@/lib/download';
import {
  ThumbnailDownloadError,
  downloadFilename,
  getThumbnailQuality,
  isValidYouTubeId,
  thumbnailUrl,
} from './thumbnails';
import type { ThumbnailQualityId } from './thumbnails';

/** Fetch a public thumbnail straight from YouTube's image CDN. */
export async function fetchThumbnailBlob(
  videoId: string,
  qualityId: ThumbnailQualityId,
  fetcher: typeof fetch = fetch,
): Promise<Blob> {
  if (!isValidYouTubeId(videoId)) {
    throw new ThumbnailDownloadError('invalid', 'Invalid YouTube video ID.');
  }
  const quality = getThumbnailQuality(qualityId);
  const url = thumbnailUrl(videoId, quality);

  let response: Response;
  try {
    response = await fetcher(url, {
      mode: 'cors',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
  } catch {
    throw new ThumbnailDownloadError('network', 'Could not reach the thumbnail server.');
  }
  if (!response.ok) {
    throw new ThumbnailDownloadError('http', `Thumbnail server responded ${response.status}.`);
  }

  let blob: Blob;
  try {
    blob = await response.blob();
  } catch {
    throw new ThumbnailDownloadError('network', 'Could not read the thumbnail response.');
  }
  if (blob.size === 0) {
    throw new ThumbnailDownloadError('empty', 'The thumbnail response was empty.');
  }
  if (blob.type && !blob.type.toLowerCase().startsWith('image/')) {
    throw new ThumbnailDownloadError('invalid', 'The response was not an image.');
  }
  return blob;
}

export async function downloadYouTubeThumbnail(
  videoId: string,
  qualityId: ThumbnailQualityId,
  fetcher: typeof fetch = fetch,
): Promise<void> {
  const blob = await fetchThumbnailBlob(videoId, qualityId, fetcher);
  downloadBlob(blob, downloadFilename(videoId, qualityId));
}
