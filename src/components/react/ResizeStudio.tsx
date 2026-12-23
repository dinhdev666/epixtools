import {
  CircleAlert,
  Download,
  Frame,
  ImagePlus,
  LoaderCircle,
  Lock,
  Scaling,
  SlidersHorizontal,
  TriangleAlert,
  Unlock,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, DragEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { Translator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { ImageError, decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import {
  MAX_RESIZE_SIDE,
  MIN_RESIZE,
  linkedResize,
  resizeImageFile,
  scaleByPercent,
  validateDimensions,
} from '@/lib/resize/resize';
import type { ResizeResult } from '@/lib/resize/resize';
import '@/styles/tool-resize.css';

interface ResizeStudioProps {
  locale: string;
  messages: Messages;
}

interface LoadedSource {
  file: File;
  previewUrl: string;
  width: number;
  height: number;
  originalBytes: number;
}

interface ResultView {
  data: ResizeResult;
  previewUrl: string;
}

type FileErrorKey = 'resize.errorType' | 'resize.errorSize' | 'resize.errorDecode';
type ChangedSide = 'width' | 'height';

const PERCENT_PRESETS = [25, 50, 75, 100] as const;
const FORMAT_ORDER: readonly ImageFormat[] = ['webp', 'jpeg', 'png'];
const FORMAT_LABELS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};
const FORMAT_HINTS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatHintWebp',
  jpeg: 'compress.formatHintJpeg',
  png: 'compress.formatHintPng',
};
const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const QUALITY_MIN = 40;
const QUALITY_MAX = 95;
const DEFAULT_QUALITY = 90;
const DEFAULT_FORMAT: ImageFormat = 'webp';

function actionErrorMessage(error: unknown, formatLabel: string, t: Translator): string {
  if (error instanceof ImageError) {
    if (error.code === 'decode') return t('resize.errorDecode');
    if (error.code === 'format') return t('resize.errorFormat', { format: formatLabel });
    return t('resize.errorGeneric');
  }
  if (error instanceof RangeError) {
    return error.message.includes('megapixel') ? t('resize.errorPixels') : t('resize.errorRange');
  }
  return t('resize.errorGeneric');
}

export default function ResizeStudio({ locale, messages }: ResizeStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numberFormatter = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const inputRef = useRef<HTMLInputElement>(null);
  const sourceUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const mountedRef = useRef(true);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [source, setSource] = useState<LoadedSource | null>(null);
  const [width, setWidth] = useState(0);
  const [height, setHeight] = useState(0);
  const [lastChanged, setLastChanged] = useState<ChangedSide>('width');
  const [lock, setLock] = useState(true);
  const [format, setFormat] = useState<ImageFormat>(DEFAULT_FORMAT);
  const [quality, setQuality] = useState(DEFAULT_QUALITY);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<FileErrorKey | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      jobSeqRef.current += 1;
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
        sourceUrlRef.current = null;
      }
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  const controlsLocked = isBusy || isDecoding;
  const validation = validateDimensions({ width, height });
  const dimensionError =
    source && validation !== 'ok'
      ? validation === 'range'
        ? t('resize.errorRange')
        : t('resize.errorPixels')
      : null;
  const targetText =
    source && validation === 'ok'
      ? t('resize.targetLabel', {
          width: numberFormatter.format(width),
          height: numberFormatter.format(height),
        })
      : null;
  const originalText = source
    ? t('resize.originalLabel', {
        width: numberFormatter.format(source.width),
        height: numberFormatter.format(source.height),
        size: formatBytes(source.originalBytes, locale),
      })
    : null;
  const showUpscaleWarning =
    source !== null &&
    validation === 'ok' &&
    (width > source.width || height > source.height);
  const qualityProgress = ((quality - QUALITY_MIN) / (QUALITY_MAX - QUALITY_MIN)) * 100;
  const formatLabel = t(FORMAT_LABELS[format]);
  const widthValue = Number.isFinite(width) ? String(width) : '';
  const heightValue = Number.isFinite(height) ? String(height) : '';

  function clearResult() {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    setActionError(null);
  }

  function openPicker() {
    if (controlsLocked) return;
    inputRef.current?.click();
  }

  async function loadFile(file: File) {
    if (controlsLocked) return;
    const check = validateRasterFile(file);
    if (check !== 'ok') {
      setFileError(check === 'type' ? 'resize.errorType' : 'resize.errorSize');
      return;
    }

    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setFileError(null);
    setIsDecoding(true);
    try {
      const decoded = await decodeImageFile(file);
      let originalWidth: number;
      let originalHeight: number;
      try {
        originalWidth = decoded.width;
        originalHeight = decoded.height;
      } finally {
        decoded.release();
      }
      if (!mountedRef.current || seq !== loadSeqRef.current) return;

      const previewUrl = URL.createObjectURL(file);
      const previousSourceUrl = sourceUrlRef.current;
      sourceUrlRef.current = previewUrl;
      clearResult();
      setSource({
        file,
        previewUrl,
        width: originalWidth,
        height: originalHeight,
        originalBytes: file.size,
      });
      setWidth(originalWidth);
      setHeight(originalHeight);
      setLastChanged('width');
      setLock(true);
      if (previousSourceUrl) URL.revokeObjectURL(previousSourceUrl);
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      // Keep the previous valid image and result when the new file cannot be decoded.
      setFileError('resize.errorDecode');
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setIsDecoding(false);
    }
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (controlsLocked) return;
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (controlsLocked) return;
    const [first] = Array.from(event.dataTransfer.files);
    if (first) void loadFile(first);
  }

  function handleWidthChange(next: number) {
    if (controlsLocked || !source) return;
    clearResult();
    setWidth(next);
    setLastChanged('width');
    if (lock && Number.isFinite(next)) {
      const linked = linkedResize(
        { width: source.width, height: source.height },
        { width: next, height },
        'width',
        true,
      );
      setHeight(linked.height);
    }
  }

  function handleHeightChange(next: number) {
    if (controlsLocked || !source) return;
    clearResult();
    setHeight(next);
    setLastChanged('height');
    if (lock && Number.isFinite(next)) {
      const linked = linkedResize(
        { width: source.width, height: source.height },
        { width, height: next },
        'height',
        true,
      );
      setWidth(linked.width);
    }
  }

  function handleToggleLock() {
    if (controlsLocked || !source) return;
    clearResult();
    const next = !lock;
    setLock(next);
    if (next && Number.isFinite(width) && Number.isFinite(height)) {
      const linked = linkedResize(
        { width: source.width, height: source.height },
        { width, height },
        lastChanged,
        true,
      );
      setWidth(linked.width);
      setHeight(linked.height);
    }
  }

  function handlePercent(percent: number) {
    if (controlsLocked || !source) return;
    clearResult();
    const next = scaleByPercent({ width: source.width, height: source.height }, percent);
    setWidth(next.width);
    setHeight(next.height);
    setLastChanged('width');
  }

  function handleFormat(next: ImageFormat) {
    if (controlsLocked || next === format) return;
    clearResult();
    setFormat(next);
  }

  function handleQuality(next: number) {
    if (controlsLocked || !Number.isFinite(next)) return;
    clearResult();
    setQuality(next);
  }

  async function handleResize() {
    if (controlsLocked || !source || validation !== 'ok') return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const request = { width, height, format, quality };
    const requestedFormatLabel = formatLabel;
    setIsBusy(true);
    setActionError(null);
    try {
      const data = await resizeImageFile(source.file, request);
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      const previewUrl = URL.createObjectURL(data.blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = previewUrl;
      setResult({ data, previewUrl });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionErrorMessage(error, requestedFormatLabel, t));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (controlsLocked || !result) return;
    downloadBlob(result.data.blob, result.data.filename);
  }

  const resultMeta = result
    ? t('resize.resultMeta', {
        width: numberFormatter.format(result.data.width),
        height: numberFormatter.format(result.data.height),
        size: formatBytes(result.data.outputBytes, locale),
      })
    : null;

  return (
    <div
      className={`studio glass-strong resize-studio${isDragging ? ' is-dragging' : ''}`}
      role="region"
      aria-label={t('tool.resize.name')}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      onDragEnd={() => setIsDragging(false)}
    >
      <input
        ref={inputRef}
        type="file"
        accept={INPUT_ACCEPT}
        hidden
        aria-label={t('resize.dropAria')}
        disabled={controlsLocked}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = '';
          if (file) void loadFile(file);
        }}
      />

      {fileError && (
        <p className="notice notice-danger resize-alert" role="alert">
          <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
          <span>{t(fileError)}</span>
        </p>
      )}

      {!source && (
        <button
          type="button"
          className={`dropzone resize-dropzone${isDragging ? ' is-dragging' : ''}`}
          onClick={openPicker}
          disabled={controlsLocked}
        >
          <span className="dropzone-icon resize-dropzone-icon" aria-hidden="true">
            <Scaling size={27} strokeWidth={1.65} />
          </span>
          <span className="dropzone-title">
            {isDragging ? t('resize.dropActive') : t('resize.dropTitle')}
          </span>
          <span className="dropzone-or">{t('resize.dropOr')}</span>
          <span className="btn btn-primary dropzone-cta">
            <ImagePlus size={17} strokeWidth={1.9} aria-hidden="true" />
            {t('resize.choose')}
          </span>
          <span className="dropzone-hint">{t('resize.dropHint')}</span>
        </button>
      )}

      {source && originalText && (
        <div className="resize-workspace">
          <div className="resize-source glass-inset">
            <span className="resize-thumb">
              <img src={source.previewUrl} alt={source.file.name} draggable={false} />
            </span>
            <div className="resize-source-copy">
              <span className="resize-source-name" title={source.file.name}>
                {source.file.name}
              </span>
              <p className="resize-original">{originalText}</p>
              {isDragging && (
                <p className="resize-drop-cue" role="status">
                  {t('resize.dropActive')}
                </p>
              )}
            </div>
            <button
              type="button"
              className="btn btn-secondary btn-sm resize-change"
              disabled={controlsLocked}
              onClick={openPicker}
            >
              <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('resize.changeImage')}</span>
            </button>
          </div>

          <div className="resize-layout">
            <aside className="resize-settings glass-inset" aria-label={t('resize.settingsTitle')}>
              <h2 className="settings-heading resize-settings-heading">
                <SlidersHorizontal size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('resize.settingsTitle')}
              </h2>

              <div className="setting resize-dimensions">
                <div className="resize-dimension-grid">
                  <div className="resize-field">
                    <label className="setting-label" htmlFor="resize-width">
                      {t('resize.widthLabel')}
                    </label>
                    <input
                      id="resize-width"
                      className="field-input resize-input"
                      type="number"
                      inputMode="numeric"
                      min={MIN_RESIZE}
                      max={MAX_RESIZE_SIDE}
                      step={1}
                      value={widthValue}
                      disabled={controlsLocked}
                      aria-invalid={dimensionError !== null}
                      aria-describedby={dimensionError ? 'resize-error' : undefined}
                      onChange={(event) => handleWidthChange(event.currentTarget.valueAsNumber)}
                    />
                  </div>
                  <div className="resize-field">
                    <label className="setting-label" htmlFor="resize-height">
                      {t('resize.heightLabel')}
                    </label>
                    <input
                      id="resize-height"
                      className="field-input resize-input"
                      type="number"
                      inputMode="numeric"
                      min={MIN_RESIZE}
                      max={MAX_RESIZE_SIDE}
                      step={1}
                      value={heightValue}
                      disabled={controlsLocked}
                      aria-invalid={dimensionError !== null}
                      aria-describedby={dimensionError ? 'resize-error' : undefined}
                      onChange={(event) => handleHeightChange(event.currentTarget.valueAsNumber)}
                    />
                  </div>
                </div>

                {dimensionError && (
                  <p className="resize-error" id="resize-error" role="alert">
                    <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                    <span>{dimensionError}</span>
                  </p>
                )}

                <button
                  id="resize-lock"
                  type="button"
                  className="resize-lock"
                  aria-pressed={lock}
                  disabled={controlsLocked}
                  onClick={handleToggleLock}
                >
                  {lock ? (
                    <Lock size={15} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <Unlock size={15} strokeWidth={2} aria-hidden="true" />
                  )}
                  <span>{t('resize.lockAspect')}</span>
                </button>
              </div>

              <div className="setting resize-percent-setting">
                <span className="setting-label" id="resize-percent-label">
                  {t('resize.percentLabel')}
                </span>
                <div
                  className="resize-percent-row"
                  role="group"
                  aria-labelledby="resize-percent-label"
                >
                  {PERCENT_PRESETS.map((percent) => {
                    const label = t('resize.percentValue', { value: percent });
                    return (
                      <button
                        key={percent}
                        type="button"
                        className="resize-percent"
                        aria-label={label}
                        disabled={controlsLocked}
                        onClick={() => handlePercent(percent)}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {(targetText || showUpscaleWarning) && (
                <div className="resize-target-block" aria-live="polite">
                  {targetText && <p className="resize-target">{targetText}</p>}
                  {showUpscaleWarning && (
                    <p className="notice notice-warning resize-warning">
                      <TriangleAlert size={15} strokeWidth={2} aria-hidden="true" />
                      <span>{t('resize.upscaleWarning')}</span>
                    </p>
                  )}
                </div>
              )}

              <div className="resize-section">
                <div className="setting">
                  <span className="setting-label" id="resize-format-label">
                    {t('compress.formatLabel')}
                  </span>
                  <div
                    className="segmented segmented-fill resize-format-group"
                    role="group"
                    aria-labelledby="resize-format-label"
                  >
                    {FORMAT_ORDER.map((option) => (
                      <button
                        key={option}
                        type="button"
                        className="segmented-option resize-format-option"
                        aria-pressed={format === option}
                        disabled={controlsLocked}
                        onClick={() => handleFormat(option)}
                      >
                        {t(FORMAT_LABELS[option])}
                      </button>
                    ))}
                  </div>
                  <p className="setting-hint">{t(FORMAT_HINTS[format])}</p>
                </div>

                <div className="setting">
                  <div className="setting-label-row">
                    <label className="setting-label" htmlFor="resize-quality">
                      {t('compress.qualityLabel')}
                    </label>
                    <span className="setting-value resize-quality-value" dir="ltr">
                      {numberFormatter.format(quality)}%
                    </span>
                  </div>
                  <input
                    id="resize-quality"
                    className="range resize-quality"
                    type="range"
                    min={QUALITY_MIN}
                    max={QUALITY_MAX}
                    step={1}
                    value={quality}
                    disabled={controlsLocked || format === 'png'}
                    style={{ '--range-progress': `${qualityProgress}%` } as CSSProperties}
                    onChange={(event) => handleQuality(event.currentTarget.valueAsNumber)}
                  />
                  <p className="setting-hint">
                    {format === 'png'
                      ? t('compress.formatHintPng')
                      : t('compress.qualityHint')}
                  </p>
                </div>
              </div>

              <button
                type="button"
                className="btn btn-primary resize-action"
                disabled={controlsLocked || validation !== 'ok'}
                aria-busy={isBusy}
                onClick={() => void handleResize()}
              >
                {isBusy ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Scaling size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {isBusy ? t('resize.actionBusy') : t('resize.action')}
              </button>

              {actionError && (
                <p className="notice notice-danger resize-action-error" role="alert">
                  <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                  <span>{actionError}</span>
                </p>
              )}
            </aside>

            <section className="resize-output" aria-labelledby="resize-output-title">
              <h2 className="settings-heading resize-output-heading" id="resize-output-title">
                <Frame size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('resize.outputTitle')}
              </h2>
              <div className={`resize-result glass-inset${result ? '' : ' is-empty'}`}>
                {result && resultMeta ? (
                  <>
                    <div className="resize-preview-frame">
                      <img
                        className="resize-preview"
                        src={result.previewUrl}
                        alt={result.data.filename}
                        draggable={false}
                      />
                    </div>
                    <div className="resize-result-body">
                      <div className="resize-result-copy">
                        <p className="resize-result-meta" role="status">
                          {resultMeta}
                        </p>
                        <p className="resize-result-name" title={result.data.filename}>
                          {result.data.filename}
                        </p>
                      </div>
                      <button
                        type="button"
                        className="btn btn-primary resize-download"
                        disabled={controlsLocked}
                        onClick={handleDownload}
                      >
                        <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                        {t('resize.download')}
                      </button>
                    </div>
                  </>
                ) : (
                  <div className="resize-empty">
                    <span className="resize-empty-icon" aria-hidden="true">
                      <Frame size={30} strokeWidth={1.5} />
                    </span>
                    <p className="resize-empty-title">{t('resize.emptyTitle')}</p>
                    <p className="resize-empty-body">{t('resize.emptyBody')}</p>
                  </div>
                )}
              </div>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
