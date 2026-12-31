import {
  ArrowRightLeft,
  CircleAlert,
  Download,
  ImagePlus,
  Info,
  LoaderCircle,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import {
  CONVERT_DEFAULT_QUALITY,
  CONVERT_QUALITY_MAX,
  CONVERT_QUALITY_MIN,
  CONVERT_TARGETS,
  ConvertError,
  convertImageFile,
  defaultConvertTarget,
} from '@/lib/convert/convert';
import type { ConvertResult } from '@/lib/convert/convert';
import { downloadBlob } from '@/lib/download';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import { detectImageFormat } from '@/lib/image/format';
import '@/styles/tool-kit.css';

interface ConvertStudioProps {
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
  data: ConvertResult;
  previewUrl: string;
}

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

export default function ConvertStudio({ locale, messages }: ConvertStudioProps) {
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
  const [target, setTarget] = useState<ImageFormat>('webp');
  const [quality, setQuality] = useState(CONVERT_DEFAULT_QUALITY);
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
      setFileError(check === 'type' ? 'convert.errorType' : 'convert.errorSize');
      return;
    }
    const format = detectImageFormat(file);
    if (!format) {
      setFileError('convert.errorType');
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
      setSource({ file, previewUrl, format, width, height, size: file.size });
      setTarget(defaultConvertTarget(format));
      setQuality(CONVERT_DEFAULT_QUALITY);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setFileError('convert.errorDecode');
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

  function handleTarget(next: ImageFormat) {
    if (controlsLocked || !source || next === source.format || next === target) return;
    clearResult();
    setTarget(next);
  }

  function handleQuality(next: number) {
    if (controlsLocked || !Number.isFinite(next)) return;
    clearResult();
    setQuality(next);
  }

  function actionMessage(error: unknown, formatLabel: string): string {
    if (error instanceof ConvertError) {
      if (error.code === 'type') return t('convert.errorType');
      if (error.code === 'size') return t('convert.errorSize');
      if (error.code === 'same') return t('convert.errorSame');
      if (error.code === 'decode') return t('convert.errorDecode');
      if (error.code === 'format') return t('convert.errorFormat', { format: formatLabel });
      if (error.code === 'read') return t('convert.errorRead');
    }
    return t('convert.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || !source) return;
    if (target === source.format) {
      setActionError(t('convert.errorSame'));
      return;
    }
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedFormatLabel = t(FORMAT_LABELS[target]);
    clearResult();
    setIsBusy(true);
    try {
      const data = await convertImageFile(source.file, { format: target, quality });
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

  const statusText = isBusy
    ? t('convert.actionBusy')
    : result
      ? t('convert.resultMeta', {
          format: t(FORMAT_LABELS[result.data.format]),
          width: numbers.format(result.data.width),
          height: numbers.format(result.data.height),
          size: formatBytes(result.data.outputBytes, locale),
        })
      : '';

  return (
    <section className="studio glass-strong kit-studio convert-studio" aria-label={t('tool.convert.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('convert.chooseImage')}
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
                    {t('convert.sourceLabel', {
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
                {t('convert.changeImage')}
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
                  <ImagePlus size={26} strokeWidth={1.8} />
                )}
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">{t('convert.dropTitle')}</span>
                <span className="kit-dropzone-hint">{t('convert.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('convert.chooseImage')}
              </span>
            </button>
          )}

          <div className="kit-switch">
            <span id="convert-target-label" className="field-label kit-switch-label">
              {t('convert.targetLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-format-switch"
              role="group"
              aria-labelledby="convert-target-label"
            >
              {CONVERT_TARGETS.map((format) => (
                <button
                  key={format}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={target === format}
                  disabled={controlsLocked || !source || source.format === format}
                  onClick={() => handleTarget(format)}
                >
                  {t(FORMAT_LABELS[format])}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">{t(FORMAT_HINTS[target])}</p>
          </div>

          {target !== 'png' && (
            <div className="kit-field">
              <label className="field-label" htmlFor="convert-quality">
                {t('convert.qualityLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="convert-quality"
                  className="kit-range"
                  type="range"
                  min={CONVERT_QUALITY_MIN}
                  max={CONVERT_QUALITY_MAX}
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
              <p className="field-hint kit-hint">{t('convert.qualityHint')}</p>
            </div>
          )}

          {fileError && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}
          {actionError && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={controlsLocked || !source}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <ArrowRightLeft size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('convert.actionBusy') : t('convert.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <ArrowRightLeft size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('convert.resultTitle')}
          </h2>
          {result ? (
            <>
              <div className="kit-preview">
                <img
                  className="kit-image-preview"
                  src={result.previewUrl}
                  alt={t('convert.resultTitle')}
                />
              </div>
              <p className="kit-result-meta">
                {t('convert.resultMeta', {
                  format: t(FORMAT_LABELS[result.data.format]),
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  size: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <p className="kit-size-compare">
                {t('convert.sizeComparison', {
                  original: formatBytes(result.data.originalBytes, locale),
                  output: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary kit-action"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('convert.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <ArrowRightLeft size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('convert.emptyTitle')}</p>
              <p className="kit-empty-body">{t('convert.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('convert.notice')}
      </p>
    </section>
  );
}
