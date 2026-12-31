import {
  Check,
  CircleAlert,
  Download,
  ImageOff,
  Info,
  Link2,
  LoaderCircle,
  Play,
  Search,
  X,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  THUMBNAIL_QUALITIES,
  downloadYouTubeThumbnail,
  extractYouTubeId,
  findAvailableQualities,
  getInitialQuality,
  getThumbnailQuality,
  thumbnailUrl,
} from '@/lib/youtube';
import type { ThumbnailQualityId } from '@/lib/youtube';

interface ThumbnailStudioProps {
  locale: string;
  messages: Messages;
}

type LoadState = 'idle' | 'loading' | 'ready' | 'error';
type DownloadState = 'idle' | 'working' | 'success' | 'error';

export default function ThumbnailStudio({ messages }: ThumbnailStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const requestSeq = useRef(0);

  const [url, setUrl] = useState('');
  const [fieldError, setFieldError] = useState(false);
  const [loadState, setLoadState] = useState<LoadState>('idle');
  const [videoId, setVideoId] = useState<string | null>(null);
  const [available, setAvailable] = useState<ThumbnailQualityId[]>([]);
  const [selected, setSelected] = useState<ThumbnailQualityId | null>(null);
  const [downloadState, setDownloadState] = useState<DownloadState>('idle');

  const selectedQuality = selected ? getThumbnailQuality(selected) : null;
  const previewUrl =
    loadState === 'ready' && videoId && selectedQuality && available.includes(selectedQuality.id)
      ? thumbnailUrl(videoId, selectedQuality)
      : null;
  const selectedLabel = selectedQuality ? t(selectedQuality.labelKey) : '';

  function resetResult() {
    requestSeq.current += 1;
    setFieldError(false);
    setLoadState('idle');
    setVideoId(null);
    setAvailable([]);
    setSelected(null);
    setDownloadState('idle');
  }

  function handleInput(value: string) {
    setUrl(value);
    if (fieldError) setFieldError(false);
    // Drop the previous preview as soon as the link no longer points at the
    // video whose thumbnails are on screen.
    if (value.trim() === '' || extractYouTubeId(value) !== videoId) {
      resetResult();
    }
  }

  function handleClear() {
    setUrl('');
    resetResult();
  }

  async function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loadState === 'loading') return;
    const id = extractYouTubeId(url);
    if (!id) {
      resetResult();
      setFieldError(true);
      return;
    }

    const seq = requestSeq.current + 1;
    requestSeq.current = seq;
    setFieldError(false);
    setLoadState('loading');
    setVideoId(id);
    setAvailable([]);
    setSelected(null);
    setDownloadState('idle');

    const found = await findAvailableQualities(id);
    if (seq !== requestSeq.current) return;
    if (found.length === 0) {
      setLoadState('error');
      return;
    }
    setAvailable(found);
    setSelected(getInitialQuality(found));
    setLoadState('ready');
  }

  function handleQuality(id: ThumbnailQualityId) {
    if (!available.includes(id)) return;
    setSelected(id);
    setDownloadState('idle');
  }

  async function handleDownload() {
    if (!videoId || !selected || !previewUrl || downloadState === 'working') return;
    setDownloadState('working');
    try {
      await downloadYouTubeThumbnail(videoId, selected);
      setDownloadState('success');
    } catch {
      setDownloadState('error');
    }
  }

  return (
    <div
      className="studio glass-strong youtube-studio"
      role="region"
      aria-label={t('tool.youtube.name')}
    >
      <form className="youtube-form" onSubmit={handleSubmit} noValidate>
        <label className="field-label" htmlFor="youtube-url">
          {t('youtube.formLabel')}
        </label>
        <div className="youtube-form-row">
          <div className="input-wrap has-leading has-action">
            <Link2 className="input-leading" size={17} strokeWidth={1.9} aria-hidden="true" />
            <input
              id="youtube-url"
              className="field-input"
              type="url"
              inputMode="url"
              enterKeyHint="go"
              placeholder={t('youtube.placeholder')}
              value={url}
              onChange={(event) => handleInput(event.target.value)}
              aria-invalid={fieldError || undefined}
              aria-describedby={fieldError ? 'youtube-url-error' : 'youtube-url-hint'}
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
            />
            {url.length > 0 && (
              <button
                type="button"
                className="input-action"
                aria-label={t('youtube.clear')}
                title={t('youtube.clear')}
                onClick={handleClear}
              >
                <X size={17} strokeWidth={1.9} aria-hidden="true" />
              </button>
            )}
          </div>
          <button
            type="submit"
            className="btn btn-primary btn-lg youtube-submit"
            disabled={loadState === 'loading'}
            aria-busy={loadState === 'loading'}
          >
            {loadState === 'loading' ? (
              <LoaderCircle className="spin" size={18} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Search size={18} strokeWidth={1.9} aria-hidden="true" />
            )}
            {loadState === 'loading' ? t('youtube.submitting') : t('youtube.submit')}
          </button>
        </div>
        {fieldError ? (
          <p id="youtube-url-error" className="field-error" role="alert">
            <CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
            {t('youtube.invalid')}
          </p>
        ) : (
          <p id="youtube-url-hint" className="field-hint">
            {t('youtube.hint')}
          </p>
        )}
      </form>

      <div className="youtube-result">
        {loadState === 'idle' && (
          <div className="youtube-empty">
            <div className="empty-frame" aria-hidden="true">
              <span className="empty-play">
                <Play size={15} fill="currentColor" strokeWidth={1.5} />
              </span>
            </div>
            <p className="youtube-empty-title">{t('youtube.emptyTitle')}</p>
            <p className="youtube-empty-body">{t('youtube.emptyBody')}</p>
          </div>
        )}

        {loadState === 'loading' && (
          <div className="youtube-empty is-loading" role="status" aria-live="polite">
            <span className="youtube-state-icon" aria-hidden="true">
              <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
            </span>
            <p className="youtube-empty-state-text">{t('youtube.submitting')}</p>
          </div>
        )}

        {loadState === 'error' && (
          <div className="youtube-empty is-error" role="alert">
            <span className="youtube-state-icon" aria-hidden="true">
              <CircleAlert size={26} strokeWidth={1.8} />
            </span>
            <p className="youtube-empty-state-text">{t('youtube.noThumbs')}</p>
          </div>
        )}

        {loadState === 'ready' && previewUrl && selectedQuality && videoId && (
          <div className="youtube-ready">
            <div className="youtube-result-layout">
              <div className="youtube-preview-frame">
                <img
                  src={previewUrl}
                  alt={t('youtube.previewAlt', { id: videoId })}
                  draggable={false}
                />
                <span className="preview-quality-badge">
                  <Play size={9} fill="currentColor" strokeWidth={1.5} aria-hidden="true" />
                  {selectedLabel} · {selectedQuality.width} × {selectedQuality.height}
                </span>
              </div>

              <div className="youtube-picker">
                <div className="picker-head">
                  <h2 id="youtube-result-title" className="picker-title">
                    {t('youtube.resultTitle')}
                  </h2>
                  <span className="video-id-chip">{videoId}</span>
                </div>

                {!available.includes('hd') && (
                  <p className="notice notice-info" role="status">
                    <Info size={15} strokeWidth={1.9} aria-hidden="true" />
                    <span>{t('youtube.noHd')}</span>
                  </p>
                )}

                <div
                  className="quality-grid"
                  role="group"
                  aria-labelledby="youtube-result-title"
                >
                  {THUMBNAIL_QUALITIES.map((quality) => {
                    const isAvailable = available.includes(quality.id);
                    const isSelected = selected === quality.id;
                    return (
                      <button
                        key={quality.id}
                        type="button"
                        className="quality-option"
                        aria-pressed={isSelected}
                        disabled={!isAvailable}
                        onClick={() => handleQuality(quality.id)}
                      >
                        <span className="quality-thumb" aria-hidden="true">
                          {isAvailable ? (
                            <img
                              src={thumbnailUrl(videoId, quality)}
                              alt=""
                              loading="lazy"
                              draggable={false}
                            />
                          ) : (
                            <span className="quality-thumb-missing">
                              <ImageOff size={18} strokeWidth={1.6} />
                            </span>
                          )}
                        </span>
                        <span className="quality-info">
                          <span className="quality-name">{t(quality.labelKey)}</span>
                          <span className="quality-dims" dir="ltr">
                            {quality.width} × {quality.height}
                          </span>
                          {!isAvailable && (
                            <span className="quality-unavailable">
                              {t('youtube.qualityUnavailable')}
                            </span>
                          )}
                        </span>
                        {isSelected && (
                          <span className="quality-check" aria-hidden="true">
                            <Check size={12} strokeWidth={2.4} />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <button
                  type="button"
                  className="btn btn-primary btn-lg youtube-download"
                  disabled={downloadState === 'working'}
                  aria-busy={downloadState === 'working'}
                  onClick={handleDownload}
                >
                  {downloadState === 'working' ? (
                    <LoaderCircle className="spin" size={18} strokeWidth={2} aria-hidden="true" />
                  ) : downloadState === 'success' ? (
                    <Check size={18} strokeWidth={2.1} aria-hidden="true" />
                  ) : (
                    <Download size={18} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {downloadState === 'working'
                    ? t('youtube.downloading')
                    : downloadState === 'success'
                      ? t('youtube.downloaded')
                      : t('youtube.downloadButton', { quality: selectedLabel })}
                </button>

                {downloadState === 'error' && (
                  <p className="notice notice-danger youtube-download-status" role="alert">
                    <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{t('youtube.downloadError')}</span>
                  </p>
                )}
                {downloadState === 'success' && (
                  <p className="notice notice-success youtube-download-status" role="status">
                    <Check size={15} strokeWidth={2.1} aria-hidden="true" />
                    <span>{t('youtube.downloaded')}</span>
                  </p>
                )}
              </div>
            </div>

            <p className="youtube-notice">
              <Info size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('youtube.notice')}</span>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
