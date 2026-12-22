import type { TranslationKey } from '@/i18n/en';
import { YOUTUBE_ID_PATTERN } from './parse';

export type ThumbnailQualityId = 'hd' | 'sd' | 'hq' | 'mq';

export interface ThumbnailQuality {
  id: ThumbnailQualityId;
  labelKey: TranslationKey;
  file: string;
  width: number;
  height: number;
  /** Natural widths below 60% of the promised size are placeholders or missing variants. */
  minProbeWidth: number;
}

export type ThumbnailDownloadErrorCode = 'invalid' | 'network' | 'http' | 'empty';

export class ThumbnailDownloadError extends Error {
  readonly code: ThumbnailDownloadErrorCode;

  constructor(code: ThumbnailDownloadErrorCode, message: string) {
    super(message);
    this.name = 'ThumbnailDownloadError';
    this.code = code;
  }
}

export const THUMBNAIL_QUALITIES: readonly ThumbnailQuality[] = [
  {
    id: 'hd',
    labelKey: 'youtube.qualityHd',
    file: 'maxresdefault.jpg',
    width: 1280,
    height: 720,
    minProbeWidth: 768,
  },
  {
    id: 'sd',
    labelKey: 'youtube.qualitySd',
    file: 'sddefault.jpg',
    width: 640,
    height: 480,
    minProbeWidth: 384,
  },
  {
    id: 'hq',
    labelKey: 'youtube.qualityHq',
    file: 'hqdefault.jpg',
    width: 480,
    height: 360,
    minProbeWidth: 288,
  },
  {
    id: 'mq',
    labelKey: 'youtube.qualityMq',
    file: 'mqdefault.jpg',
    width: 320,
    height: 180,
    minProbeWidth: 192,
  },
];

const QUALITY_BY_ID = new Map(THUMBNAIL_QUALITIES.map((quality) => [quality.id, quality]));

export function isValidYouTubeId(value: string): boolean {
  return YOUTUBE_ID_PATTERN.test(value);
}

export function getThumbnailQuality(id: ThumbnailQualityId): ThumbnailQuality {
  const quality = QUALITY_BY_ID.get(id);
  if (!quality) throw new ThumbnailDownloadError('invalid', 'Unknown thumbnail quality.');
  return quality;
}

export function thumbnailUrl(videoId: string, quality: ThumbnailQuality): string {
  if (!isValidYouTubeId(videoId)) {
    throw new ThumbnailDownloadError('invalid', 'Invalid YouTube video ID.');
  }
  return `https://i.ytimg.com/vi/${videoId}/${quality.file}`;
}

export function downloadFilename(videoId: string, qualityId: ThumbnailQualityId): string {
  if (!isValidYouTubeId(videoId)) {
    throw new ThumbnailDownloadError('invalid', 'Invalid YouTube video ID.');
  }
  return `youtube-${videoId}-${getThumbnailQuality(qualityId).id}.jpg`;
}

export function isAcceptableProbe(quality: ThumbnailQuality, naturalWidth: number): boolean {
  return Number.isFinite(naturalWidth) && naturalWidth >= quality.minProbeWidth;
}

export function getInitialQuality(
  available: readonly ThumbnailQualityId[],
): ThumbnailQualityId | null {
  const set = new Set(available);
  return THUMBNAIL_QUALITIES.find((quality) => set.has(quality.id))?.id ?? null;
}
