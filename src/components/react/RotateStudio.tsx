import {
  CircleAlert,
  Download,
  FlipHorizontal2,
  FlipVertical2,
  ImagePlus,
  ImageUp,
  Info,
  LoaderCircle,
  RotateCw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { detectImageFormat } from '@/lib/image/format';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import {
  ROTATE_DEGREES,
  ROTATE_DEFAULT_QUALITY,
  ROTATE_QUALITY_MAX,
  ROTATE_QUALITY_MIN,
  RotateError,
  rotateImageFile,
} from '@/lib/rotate/rotate';
import type { RotateDegrees, RotateResult } from '@/lib/rotate/rotate';
import '@/styles/tool-kit.css';
import '@/styles/tool-image-extra.css';

interface RotateStudioProps {
  locale: string;
  messages: Messages;
}

interface SourceImage {
  file: File;
  previewUrl: string;
  format: ImageFormat;
  width: number;
  height: number;
  size: number;
}

interface ResultView {
  data: RotateResult;
  previewUrl: string;
}

const FORMAT_LABELS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};

const ROTATION_LABELS: Record<RotateDegrees, TranslationKey> = {
  0: 'rotate.rot0',
  90: 'rotate.rot90',
  180: 'rotate.rot180',
  270: 'rotate.rot270',
};

const OUTPUT_FORMATS = ['png', 'jpeg', 'webp'] as const satisfies readonly ImageFormat[];
const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';

export default function RotateStudio({ locale, messages }: RotateStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const sourceUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [rotation, setRotation] = useState<RotateDegrees>(0);
  const [flipHorizontal, setFlipHorizontal] = useState(false);
  const [flipVertical, setFlipVertical] = useState(false);
  const [format, setFormat] = useState<ImageFormat>('png');
  const [quality, setQuality] = useState(ROTATE_DEFAULT_QUALITY);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<TranslationKey | null>(null);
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
      setFileError(check === 'type' ? 'rotate.errorType' : 'rotate.errorSize');
      return;
    }
    const detectedFormat = detectImageFormat(file);
    if (!detectedFormat) {
      setFileError('rotate.errorType');
      return;
    }
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setFileError(null);
    setIsDecoding(true);
    try {
      const decoded = await decodeImageFile(file);
      let width: number;
      let height: number;
      try {
        width = decoded.width;
        height = decoded.height;
      } finally {
        decoded.release();
      }
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      const previewUrl = URL.createObjectURL(file);
      const previousUrl = sourceUrlRef.current;
      sourceUrlRef.current = previewUrl;
      clearResult();
      setSource({
        file,
        previewUrl,
        format: detectedFormat,
        width,
        height,
        size: file.size,
      });
      setRotation(0);
      setFlipHorizontal(false);
      setFlipVertical(false);
      setFormat(detectedFormat);
      setQuality(ROTATE_DEFAULT_QUALITY);
      setIsDragging(false);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setFileError('rotate.errorDecode');
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setIsDecoding(false);
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) void loadFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (controlsLocked) return;
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) setIsDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    if (controlsLocked) return;
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void loadFile(file);
  }

  function handleRotation(next: RotateDegrees) {
    if (controlsLocked || !source || next === rotation) return;
    clearResult();
    setRotation(next);
  }

  function handleFlipHorizontal() {
    if (controlsLocked || !source) return;
    clearResult();
    setFlipHorizontal((value) => !value);
  }

  function handleFlipVertical() {
    if (controlsLocked || !source) return;
    clearResult();
    setFlipVertical((value) => !value);
  }

  function handleFormat(next: ImageFormat) {
    if (controlsLocked || !source || next === format) return;
    clearResult();
    setFormat(next);
  }

  function handleQuality(next: number) {
    if (controlsLocked || !source || !Number.isFinite(next) || next === quality) return;
    clearResult();
    setQuality(next);
  }

  function actionMessage(error: unknown, formatLabel: string): string {
    if (error instanceof RotateError) {
      switch (error.code) {
        case 'type':
          return t('rotate.errorType');
        case 'size':
          return t('rotate.errorSize');
        case 'decode':
          return t('rotate.errorDecode');
        case 'format':
          return t('rotate.errorFormat', { format: formatLabel });
        case 'read':
          return t('rotate.errorRead');
        default:
          return t('rotate.errorGeneric');
      }
    }
    return t('rotate.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || !source) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedFormatLabel = t(FORMAT_LABELS[format]);
    clearResult();
    setIsBusy(true);
    try {
      const data = await rotateImageFile(source.file, {
        rotation,
        flipHorizontal,
        flipVertical,
        format,
        quality,
      });
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      const previewUrl = URL.createObjectURL(data.blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = previewUrl;
      setResult({ data, previewUrl });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionMessage(error, requestedFormatLabel));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (controlsLocked || !result) return;
    downloadBlob(result.data.blob, result.data.filename);
  }

  const statusText = isBusy ? t('rotate.actionBusy') : '';

  return (
    <section className="studio glass-strong kit-studio rotate-studio" aria-label={t('tool.rotate.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('rotate.chooseImage')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          {source ? (
            <div className="kit-file-card">
              <div className="kit-file-row">
                <img className="kit-thumb" src={source.previewUrl} alt="" />
                <div className="kit-file-meta">
                  <p className="kit-file-name" title={source.file.name} dir="auto">
                    {source.file.name}
                  </p>
                  <p className="kit-file-size">
                    {t('rotate.sourceLabel', {
                      format: t(FORMAT_LABELS[source.format]),
                      width: numbers.format(source.width),
                      height: numbers.format(source.height),
                      size: formatBytes(source.size, locale),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm kit-file-change"
                onClick={openPicker}
                disabled={controlsLocked}
              >
                <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('rotate.changeImage')}
              </button>
            </div>
          ) : (
            <button
              type="button"
              className={`kit-dropzone${isDragging ? ' is-dragging' : ''}`}
              onClick={openPicker}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              disabled={controlsLocked}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                {isDecoding ? (
                  <LoaderCircle className="spin" size={26} strokeWidth={1.8} />
                ) : (
                  <ImageUp size={26} strokeWidth={1.8} />
                )}
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">
                  {t(isDragging ? 'rotate.dropActive' : 'rotate.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('rotate.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('rotate.chooseImage')}
              </span>
            </button>
          )}

          <div className="kit-switch">
            <span id="rotate-rotation-label" className="field-label kit-switch-label">
              {t('rotate.rotationLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="rotate-rotation-label"
            >
              {ROTATE_DEGREES.map((degree) => (
                <button
                  key={degree}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={rotation === degree}
                  disabled={controlsLocked || !source}
                  onClick={() => handleRotation(degree)}
                >
                  {t(ROTATION_LABELS[degree])}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">{t('rotate.rotationHint')}</p>
          </div>

          <div className="kit-switch">
            <span id="rotate-flip-label" className="field-label kit-switch-label">
              {t('rotate.flipLabel')}
            </span>
            <div className="rotate-flip-row" role="group" aria-labelledby="rotate-flip-label">
              <button
                type="button"
                className="btn btn-secondary rotate-flip"
                aria-pressed={flipHorizontal}
                disabled={controlsLocked || !source}
                onClick={handleFlipHorizontal}
              >
                <FlipHorizontal2 size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('rotate.flipHorizontal')}
              </button>
              <button
                type="button"
                className="btn btn-secondary rotate-flip"
                aria-pressed={flipVertical}
                disabled={controlsLocked || !source}
                onClick={handleFlipVertical}
              >
                <FlipVertical2 size={17} strokeWidth={1.9} aria-hidden="true" />
                {t('rotate.flipVertical')}
              </button>
            </div>
          </div>

          <div className="kit-switch">
            <span id="rotate-format-label" className="field-label kit-switch-label">
              {t('rotate.formatLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-format-switch"
              role="group"
              aria-labelledby="rotate-format-label"
            >
              {OUTPUT_FORMATS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={format === option}
                  disabled={controlsLocked || !source}
                  onClick={() => handleFormat(option)}
                >
                  {t(FORMAT_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          {format !== 'png' && (
            <div className="kit-field">
              <label className="field-label" htmlFor="rotate-quality">
                {t('rotate.qualityLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="rotate-quality"
                  className="kit-range"
                  type="range"
                  min={ROTATE_QUALITY_MIN}
                  max={ROTATE_QUALITY_MAX}
                  step={1}
                  value={quality}
                  disabled={controlsLocked || !source}
                  aria-valuetext={t('convert.qualityValue', { value: quality })}
                  onChange={(event) => handleQuality(Number(event.currentTarget.value))}
                />
                <span className="kit-range-value">
                  {t('convert.qualityValue', { value: quality })}
                </span>
              </div>
              <p className="field-hint kit-hint">{t('rotate.qualityHint')}</p>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action rotate-action"
            disabled={controlsLocked || !source}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <RotateCw size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('rotate.actionBusy') : t('rotate.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <RotateCw size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('rotate.resultTitle')}
          </h2>
          {fileError && (
            <div className="notice notice-danger kit-error-box rotate-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}
          {actionError && (
            <div className="notice notice-danger kit-error-box rotate-action-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}
          {result ? (
            <>
              <div className="kit-preview">
                <img
                  className="kit-image-preview"
                  src={result.previewUrl}
                  alt={t('rotate.previewLabel')}
                />
              </div>
              <p className="kit-result-meta">
                {t('rotate.resultMeta', {
                  format: t(FORMAT_LABELS[result.data.format]),
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  size: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary rotate-download"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('rotate.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <RotateCw size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('rotate.emptyTitle')}</p>
              <p className="kit-empty-body">{t('rotate.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status rotate-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('rotate.notice')}
      </p>
    </section>
  );
}
