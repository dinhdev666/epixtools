import {
  CircleAlert,
  Download,
  Droplets,
  ImagePlus,
  ImageUp,
  Info,
  LoaderCircle,
  RotateCcw,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ChangeEvent,
  DragEvent,
  SubmitEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { detectImageFormat } from '@/lib/image/format';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import {
  BLUR_STRENGTH_DEFAULT,
  BLUR_STRENGTH_MAX,
  BLUR_STRENGTH_MIN,
  BlurError,
  blurImageFile,
  clampBlurQuality,
  clampBlurRegion,
  defaultBlurRegion,
  regionFromPoints,
} from '@/lib/blur/blur';
import type { BlurMode, BlurRegion, BlurResult } from '@/lib/blur/blur';
import '@/styles/tool-kit.css';
import '@/styles/tool-blur.css';

interface BlurStudioProps {
  locale: string;
  messages: Messages;
}

type Text = (key: string, vars?: TranslationVars) => string;
type OutputFormat = 'png' | 'jpeg';

interface SourceImage {
  file: File;
  previewUrl: string;
  format: ImageFormat;
  width: number;
  height: number;
  size: number;
}

interface ResultView {
  data: BlurResult;
  previewUrl: string;
}

interface DragState {
  pointerId: number;
  startX: number;
  startY: number;
}

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const OUTPUT_FORMATS: readonly OutputFormat[] = ['png', 'jpeg'];
const MODES: readonly BlurMode[] = ['blur', 'pixelate'];

const FORMAT_LABELS: Record<ImageFormat, string> = {
  png: 'blur.formatPng',
  jpeg: 'blur.formatJpeg',
  webp: 'blur.formatWebp',
};

const MODE_LABELS: Record<BlurMode, string> = {
  blur: 'blur.modeBlur',
  pixelate: 'blur.modePixelate',
};

export default function BlurStudio({ locale, messages }: BlurStudioProps) {
  const t = useMemo(() => createTranslator(messages) as Text, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DragState | null>(null);
  const mountedRef = useRef(true);
  const sourceUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [region, setRegion] = useState<BlurRegion | null>(null);
  const [mode, setMode] = useState<BlurMode>('blur');
  const [strength, setStrength] = useState(BLUR_STRENGTH_DEFAULT);
  const [format, setFormat] = useState<OutputFormat>('png');
  const [quality, setQuality] = useState(90);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      jobSeqRef.current += 1;
      dragRef.current = null;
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
      setFileError(check === 'type' ? 'blur.errorType' : 'blur.errorSize');
      return;
    }
    const detectedFormat = detectImageFormat(file);
    if (!detectedFormat) {
      setFileError('blur.errorType');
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
      setSource({ file, previewUrl, format: detectedFormat, width, height, size: file.size });
      setRegion(defaultBlurRegion(width, height));
      dragRef.current = null;
      setIsDragging(false);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setFileError('blur.errorDecode');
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

  function pointFromEvent(event: { clientX: number; clientY: number }): { x: number; y: number } | null {
    const stage = stageRef.current;
    if (!stage || !source) return null;
    const rect = stage.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: Math.min(source.width, Math.max(0, ((event.clientX - rect.left) / rect.width) * source.width)),
      y: Math.min(source.height, Math.max(0, ((event.clientY - rect.top) / rect.height) * source.height)),
    };
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || controlsLocked || !source) return;
    const point = pointFromEvent(event);
    if (!point) return;
    event.preventDefault();
    dragRef.current = { pointerId: event.pointerId, startX: point.x, startY: point.y };
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works inside the stage.
    }
    clearResult();
    setRegion(regionFromPoints(point.x, point.y, point.x, point.y, source.width, source.height));
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !source) return;
    const point = pointFromEvent(event);
    if (!point) return;
    setRegion(regionFromPoints(drag.startX, drag.startY, point.x, point.y, source.width, source.height));
  }

  function handlePointerEnd(event: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function handleRegionField(field: keyof BlurRegion, value: string) {
    if (!source || !region) return;
    const parsed = Number(value);
    if (!Number.isFinite(parsed)) return;
    clearResult();
    setRegion(clampBlurRegion({ ...region, [field]: parsed }, source.width, source.height));
  }

  function handleResetRegion() {
    if (!source || controlsLocked) return;
    clearResult();
    setRegion(defaultBlurRegion(source.width, source.height));
  }

  function actionMessage(error: unknown, formatLabel: string): string {
    if (error instanceof BlurError) {
      switch (error.code) {
        case 'type':
          return t('blur.errorType');
        case 'size':
          return t('blur.errorSize');
        case 'decode':
          return t('blur.errorDecode');
        case 'region':
          return t('blur.errorRegion');
        case 'format':
          return t('blur.errorFormat', { format: formatLabel });
        default:
          return t('blur.errorGeneric');
      }
    }
    return t('blur.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || !source || !region) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedFormatLabel = t(FORMAT_LABELS[format]);
    clearResult();
    setIsBusy(true);
    try {
      const data = await blurImageFile(source.file, {
        region,
        mode,
        strength,
        format,
        quality: clampBlurQuality(quality),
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

  const statusText = isBusy ? t('blur.actionBusy') : result ? t('blur.statusReady') : '';

  return (
    <section className="studio glass-strong kit-studio blur-studio" aria-label={t('tool.blur.name')}>
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('blur.chooseImage')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          {source ? (
            <>
              <div className="kit-file-card">
                <div className="kit-file-row">
                  <img className="kit-thumb" src={source.previewUrl} alt="" />
                  <div className="kit-file-meta">
                    <p className="kit-file-name" title={source.file.name} dir="auto">
                      {source.file.name}
                    </p>
                    <p className="kit-file-size">
                      {t('blur.sourceLabel', {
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
                  {t('blur.changeImage')}
                </button>
              </div>

              <div className="kit-preview blur-preview">
                <div
                  ref={stageRef}
                  className="blur-stage"
                  role="group"
                  aria-label={t('blur.stageLabel')}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerEnd}
                  onPointerCancel={handlePointerEnd}
                  onLostPointerCapture={handlePointerEnd}
                >
                  <img
                    className="blur-stage-image"
                    src={source.previewUrl}
                    alt={t('blur.stageImageAlt')}
                    draggable={false}
                  />
                  {region && (
                    <div
                      className="blur-box"
                      aria-hidden="true"
                      style={{
                        left: `${(region.x / source.width) * 100}%`,
                        top: `${(region.y / source.height) * 100}%`,
                        width: `${(region.width / source.width) * 100}%`,
                        height: `${(region.height / source.height) * 100}%`,
                      }}
                    />
                  )}
                </div>
              </div>
            </>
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
                  {t(isDragging ? 'blur.dropActive' : 'blur.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('blur.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('blur.chooseImage')}
              </span>
            </button>
          )}
          {fileError && (
            <div className="notice notice-danger kit-error-box blur-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}

          <div className="kit-switch">
            <span id="blur-mode-label" className="field-label kit-switch-label">
              {t('blur.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="blur-mode-label"
            >
              {MODES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  disabled={controlsLocked || !source}
                  onClick={() => {
                    if (mode === option) return;
                    clearResult();
                    setMode(option);
                  }}
                >
                  {t(MODE_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="blur-strength">
              {t('blur.strengthLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="blur-strength"
                className="kit-range"
                type="range"
                min={BLUR_STRENGTH_MIN}
                max={BLUR_STRENGTH_MAX}
                step={1}
                value={strength}
                disabled={controlsLocked || !source}
                aria-valuetext={t('blur.strengthValue', { value: strength })}
                onChange={(event) => {
                  clearResult();
                  setStrength(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">{t('blur.strengthValue', { value: strength })}</span>
            </div>
            <p className="field-hint kit-hint">{t('blur.strengthHint')}</p>
          </div>

          <fieldset
            className="kit-fieldset blur-region-fieldset"
            disabled={controlsLocked || !source || !region}
          >
            <legend className="kit-legend">{t('blur.regionLegend')}</legend>
            {region && source && (
              <p className="kit-result-meta blur-selection-meta">
                {t('blur.selectionMeta', {
                  width: numbers.format(region.width),
                  height: numbers.format(region.height),
                })}
              </p>
            )}
            <div className="blur-region-grid">
              <div className="kit-field">
                <label className="field-label" htmlFor="blur-region-x">
                  {t('blur.regionX')}
                </label>
                <input
                  id="blur-region-x"
                  className="field-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={source?.width ?? 1}
                  step={1}
                  value={region?.x ?? 0}
                  onChange={(event) => handleRegionField('x', event.currentTarget.value)}
                />
              </div>
              <div className="kit-field">
                <label className="field-label" htmlFor="blur-region-y">
                  {t('blur.regionY')}
                </label>
                <input
                  id="blur-region-y"
                  className="field-input"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={source?.height ?? 1}
                  step={1}
                  value={region?.y ?? 0}
                  onChange={(event) => handleRegionField('y', event.currentTarget.value)}
                />
              </div>
              <div className="kit-field">
                <label className="field-label" htmlFor="blur-region-width">
                  {t('blur.regionWidth')}
                </label>
                <input
                  id="blur-region-width"
                  className="field-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={source?.width ?? 1}
                  step={1}
                  value={region?.width ?? 1}
                  onChange={(event) => handleRegionField('width', event.currentTarget.value)}
                />
              </div>
              <div className="kit-field">
                <label className="field-label" htmlFor="blur-region-height">
                  {t('blur.regionHeight')}
                </label>
                <input
                  id="blur-region-height"
                  className="field-input"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={source?.height ?? 1}
                  step={1}
                  value={region?.height ?? 1}
                  onChange={(event) => handleRegionField('height', event.currentTarget.value)}
                />
              </div>
            </div>
            <p className="field-hint kit-hint">{t('blur.dragHint')}</p>
            <button
              type="button"
              className="btn btn-secondary btn-sm blur-reset"
              onClick={handleResetRegion}
              disabled={controlsLocked || !source}
            >
              <RotateCcw size={15} strokeWidth={1.9} aria-hidden="true" />
              {t('blur.resetRegion')}
            </button>
          </fieldset>

          <div className="kit-switch">
            <span id="blur-format-label" className="field-label kit-switch-label">
              {t('blur.formatLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-format-switch"
              role="group"
              aria-labelledby="blur-format-label"
            >
              {OUTPUT_FORMATS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={format === option}
                  disabled={controlsLocked || !source}
                  onClick={() => {
                    if (format === option) return;
                    clearResult();
                    setFormat(option);
                  }}
                >
                  {t(FORMAT_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          {format === 'jpeg' && (
            <div className="kit-field">
              <label className="field-label" htmlFor="blur-quality">
                {t('blur.qualityLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="blur-quality"
                  className="kit-range"
                  type="range"
                  min={40}
                  max={100}
                  step={1}
                  value={quality}
                  disabled={controlsLocked || !source}
                  aria-valuetext={t('blur.qualityValue', { value: quality })}
                  onChange={(event) => {
                    clearResult();
                    setQuality(Number(event.currentTarget.value));
                  }}
                />
                <span className="kit-range-value">
                  {t('blur.qualityValue', { value: quality })}
                </span>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={controlsLocked || !source || !region}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Droplets size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('blur.actionBusy') : t('blur.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <Droplets size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('blur.resultTitle')}
          </h2>
          {actionError && (
            <div className="notice notice-danger kit-error-box blur-action-error" role="alert">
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
                  alt={t('blur.previewLabel')}
                />
              </div>
              <p className="kit-result-meta">
                {t('blur.resultMeta', {
                  format: t(FORMAT_LABELS[result.data.format]),
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  size: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary blur-download"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('blur.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <Droplets size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('blur.emptyTitle')}</p>
              <p className="kit-empty-body">{t('blur.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('blur.notice')}
      </p>
    </section>
  );
}
