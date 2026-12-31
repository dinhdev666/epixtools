import {
  CircleAlert,
  Download,
  ImagePlus,
  ImageUp,
  Info,
  LoaderCircle,
  Stamp,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import ColorPicker from '@/components/ui/ColorPicker';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { detectImageFormat } from '@/lib/image/format';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import {
  WATERMARK_FONT_MAX,
  WATERMARK_FONT_MIN,
  WATERMARK_LOGO_OPACITY_DEFAULT,
  WATERMARK_LOGO_SCALE_MAX,
  WATERMARK_LOGO_SCALE_MIN,
  WATERMARK_OPACITY_DEFAULT,
  WATERMARK_POSITIONS,
  WATERMARK_QUALITY_DEFAULT,
  WATERMARK_QUALITY_MAX,
  WATERMARK_QUALITY_MIN,
  WATERMARK_TEXT_MAX_LENGTH,
  WatermarkError,
  watermarkImageFile,
} from '@/lib/watermark/watermark';
import type {
  WatermarkPosition,
  WatermarkResult,
  WatermarkSettings,
} from '@/lib/watermark/watermark';
import '@/styles/tool-kit.css';
import '@/styles/tool-watermark.css';

interface WatermarkStudioProps {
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

interface LogoImage {
  file: File;
  previewUrl: string;
}

interface ResultView {
  data: WatermarkResult;
  previewUrl: string;
}

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const OUTPUT_FORMATS: readonly OutputFormat[] = ['png', 'jpeg'];

const FORMAT_LABELS: Record<ImageFormat, string> = {
  png: 'watermark.formatPng',
  jpeg: 'watermark.formatJpeg',
  webp: 'watermark.formatWebp',
};

const POSITION_LABELS: Record<WatermarkPosition, string> = {
  'top-left': 'watermark.posTopLeft',
  'top-center': 'watermark.posTopCenter',
  'top-right': 'watermark.posTopRight',
  'middle-left': 'watermark.posMiddleLeft',
  center: 'watermark.posCenter',
  'middle-right': 'watermark.posMiddleRight',
  'bottom-left': 'watermark.posBottomLeft',
  'bottom-center': 'watermark.posBottomCenter',
  'bottom-right': 'watermark.posBottomRight',
};

export default function WatermarkStudio({ locale, messages }: WatermarkStudioProps) {
  const t = useMemo(() => createTranslator(messages) as Text, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const sourceUrlRef = useRef<string | null>(null);
  const logoUrlRef = useRef<string | null>(null);
  const resultUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const logoSeqRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [logo, setLogo] = useState<LogoImage | null>(null);
  const [text, setText] = useState('');
  const [color, setColor] = useState('#FFFFFF');
  const [opacity, setOpacity] = useState(WATERMARK_OPACITY_DEFAULT);
  const [fontSize, setFontSize] = useState(8);
  const [position, setPosition] = useState<WatermarkPosition>('bottom-right');
  const [logoScale, setLogoScale] = useState(18);
  const [logoOpacity, setLogoOpacity] = useState(WATERMARK_LOGO_OPACITY_DEFAULT);
  const [format, setFormat] = useState<OutputFormat>('png');
  const [quality, setQuality] = useState(WATERMARK_QUALITY_DEFAULT);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      logoSeqRef.current += 1;
      jobSeqRef.current += 1;
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
        sourceUrlRef.current = null;
      }
      if (logoUrlRef.current) {
        URL.revokeObjectURL(logoUrlRef.current);
        logoUrlRef.current = null;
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

  function openLogoPicker() {
    if (controlsLocked) return;
    logoInputRef.current?.click();
  }

  async function loadFile(file: File) {
    if (controlsLocked) return;
    const check = validateRasterFile(file);
    if (check !== 'ok' || !detectImageFormat(file)) {
      setFileError(check === 'size' ? 'watermark.errorSize' : 'watermark.errorType');
      return;
    }
    const detectedFormat = detectImageFormat(file);
    if (!detectedFormat) {
      setFileError('watermark.errorType');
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
      setIsDragging(false);
      if (previousUrl) URL.revokeObjectURL(previousUrl);
    } catch {
      if (!mountedRef.current || seq !== loadSeqRef.current) return;
      setFileError('watermark.errorDecode');
    } finally {
      if (mountedRef.current && seq === loadSeqRef.current) setIsDecoding(false);
    }
  }

  async function loadLogo(file: File) {
    if (controlsLocked) return;
    const check = validateRasterFile(file);
    if (check !== 'ok' || !detectImageFormat(file)) {
      setLogoError(check === 'size' ? 'watermark.logoErrorSize' : 'watermark.logoErrorType');
      return;
    }
    const seq = logoSeqRef.current + 1;
    logoSeqRef.current = seq;
    setLogoError(null);
    try {
      const decoded = await decodeImageFile(file);
      decoded.release();
      if (!mountedRef.current || seq !== logoSeqRef.current) return;
    } catch {
      if (mountedRef.current && seq === logoSeqRef.current) {
        setLogoError('watermark.logoErrorDecode');
      }
      return;
    }
    const previewUrl = URL.createObjectURL(file);
    const previousUrl = logoUrlRef.current;
    logoUrlRef.current = previewUrl;
    clearResult();
    setLogo({ file, previewUrl });
    if (previousUrl) URL.revokeObjectURL(previousUrl);
  }

  function removeLogo() {
    if (controlsLocked) return;
    logoSeqRef.current += 1;
    if (logoUrlRef.current) {
      URL.revokeObjectURL(logoUrlRef.current);
      logoUrlRef.current = null;
    }
    setLogo(null);
    setLogoError(null);
    clearResult();
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) void loadFile(file);
  }

  function handleLogoInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0] ?? null;
    input.value = '';
    if (file) void loadLogo(file);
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

  function actionMessage(error: unknown, formatLabel: string): string {
    if (error instanceof WatermarkError) {
      switch (error.code) {
        case 'type':
          return t('watermark.errorType');
        case 'size':
          return t('watermark.errorSize');
        case 'text':
          return t('watermark.errorText');
        case 'color':
          return t('watermark.errorColor');
        case 'empty':
          return t('watermark.errorEmpty');
        case 'logoType':
          return t('watermark.logoErrorType');
        case 'logoSize':
          return t('watermark.logoErrorSize');
        case 'logoDecode':
          return t('watermark.logoErrorDecode');
        case 'decode':
          return t('watermark.errorDecode');
        case 'format':
          return t('watermark.errorFormat', { format: formatLabel });
        default:
          return t('watermark.errorGeneric');
      }
    }
    return t('watermark.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || !source) return;
    if (!text.trim() && !logo) {
      clearResult();
      setActionError(t('watermark.errorEmpty'));
      return;
    }
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedFormatLabel = t(FORMAT_LABELS[format]);
    clearResult();
    setIsBusy(true);
    try {
      const settings: Partial<WatermarkSettings> = {
        text,
        color,
        opacity,
        fontSize,
        position,
        logoScale,
        logoOpacity,
      };
      const data = await watermarkImageFile(source.file, {
        settings,
        logo: logo?.file ?? null,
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

  const statusText = isBusy
    ? t('watermark.actionBusy')
    : result
      ? t('watermark.statusReady')
      : '';

  return (
    <section
      className="studio glass-strong kit-studio watermark-studio"
      aria-label={t('tool.watermark.name')}
    >
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('watermark.chooseImage')}
        onChange={handleFileInput}
      />
      <input
        ref={logoInputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('watermark.logoChoose')}
        onChange={handleLogoInput}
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
                    {t('watermark.sourceLabel', {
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
                {t('watermark.changeImage')}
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
                  {t(isDragging ? 'watermark.dropActive' : 'watermark.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('watermark.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('watermark.chooseImage')}
              </span>
            </button>
          )}
          {fileError && (
            <div className="notice notice-danger kit-error-box watermark-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}

          <div className="kit-field">
            <label className="field-label" htmlFor="watermark-text">
              {t('watermark.textLabel')}
            </label>
            <input
              id="watermark-text"
              className="field-input"
              type="text"
              dir="auto"
              maxLength={WATERMARK_TEXT_MAX_LENGTH}
              value={text}
              placeholder={t('watermark.textPlaceholder')}
              disabled={controlsLocked}
              aria-describedby="watermark-text-hint"
              onChange={(event) => {
                clearResult();
                setText(event.currentTarget.value);
              }}
            />
            <p id="watermark-text-hint" className="field-hint kit-hint">
              {t('watermark.textHint')}
            </p>
          </div>

          <div className="kit-field">
            <span className="field-label">{t('watermark.colorLabel')}</span>
            <div className="kit-color-input-row">
              <ColorPicker
                id="watermark-color"
                className="kit-color-picker"
                value={color}
                label={t('watermark.colorLabel')}
                messages={messages}
                disabled={controlsLocked}
                onChange={(next) => {
                  clearResult();
                  setColor(next);
                }}
              />
              <code className="watermark-color-hex" dir="ltr">
                {color}
              </code>
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="watermark-opacity">
              {t('watermark.opacityLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="watermark-opacity"
                className="kit-range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={opacity}
                disabled={controlsLocked}
                aria-valuetext={t('watermark.opacityValue', { value: opacity })}
                onChange={(event) => {
                  clearResult();
                  setOpacity(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('watermark.opacityValue', { value: opacity })}
              </span>
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="watermark-font-size">
              {t('watermark.fontSizeLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="watermark-font-size"
                className="kit-range"
                type="range"
                min={WATERMARK_FONT_MIN}
                max={WATERMARK_FONT_MAX}
                step={1}
                value={fontSize}
                disabled={controlsLocked}
                aria-valuetext={t('watermark.fontSizeValue', { value: fontSize })}
                onChange={(event) => {
                  clearResult();
                  setFontSize(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('watermark.fontSizeValue', { value: fontSize })}
              </span>
            </div>
          </div>

          <div className="kit-switch">
            <span id="watermark-position-label" className="field-label kit-switch-label">
              {t('watermark.positionLabel')}
            </span>
            <div
              className="watermark-positions"
              dir="ltr"
              role="group"
              aria-labelledby="watermark-position-label"
            >
              {WATERMARK_POSITIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  dir="auto"
                  className="watermark-pos"
                  aria-pressed={position === option}
                  disabled={controlsLocked}
                  onClick={() => {
                    if (position === option) return;
                    clearResult();
                    setPosition(option);
                  }}
                >
                  {t(POSITION_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-switch">
            <span id="watermark-logo-label" className="field-label kit-switch-label">
              {t('watermark.logoTitle')}
            </span>
            {logo ? (
              <div className="kit-file-card watermark-logo-card">
                <div className="kit-file-row">
                  <img className="kit-thumb" src={logo.previewUrl} alt="" />
                  <div className="kit-file-meta">
                    <p className="kit-file-name" title={logo.file.name} dir="auto">
                      {logo.file.name}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm watermark-logo-remove"
                    onClick={removeLogo}
                    disabled={controlsLocked}
                    aria-label={t('watermark.logoRemove')}
                  >
                    <X size={15} strokeWidth={2} aria-hidden="true" />
                    {t('watermark.logoRemove')}
                  </button>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm kit-file-change"
                  onClick={openLogoPicker}
                  disabled={controlsLocked}
                >
                  <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('watermark.logoChange')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="watermark-logo-drop"
                onClick={openLogoPicker}
                disabled={controlsLocked}
              >
                <ImagePlus size={18} strokeWidth={1.9} aria-hidden="true" />
                <span className="watermark-logo-drop-copy">
                  <span className="watermark-logo-drop-title">{t('watermark.logoChoose')}</span>
                  <span className="watermark-logo-drop-hint">{t('watermark.logoHint')}</span>
                </span>
              </button>
            )}
            {logoError && (
              <p className="watermark-inline-error" role="alert">
                {t(logoError)}
              </p>
            )}
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="watermark-logo-scale">
              {t('watermark.logoScaleLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="watermark-logo-scale"
                className="kit-range"
                type="range"
                min={WATERMARK_LOGO_SCALE_MIN}
                max={WATERMARK_LOGO_SCALE_MAX}
                step={1}
                value={logoScale}
                disabled={controlsLocked || !logo}
                aria-valuetext={t('watermark.logoScaleValue', { value: logoScale })}
                onChange={(event) => {
                  clearResult();
                  setLogoScale(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('watermark.logoScaleValue', { value: logoScale })}
              </span>
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="watermark-logo-opacity">
              {t('watermark.logoOpacityLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="watermark-logo-opacity"
                className="kit-range"
                type="range"
                min={0}
                max={100}
                step={1}
                value={logoOpacity}
                disabled={controlsLocked || !logo}
                aria-valuetext={t('watermark.logoOpacityValue', { value: logoOpacity })}
                onChange={(event) => {
                  clearResult();
                  setLogoOpacity(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('watermark.logoOpacityValue', { value: logoOpacity })}
              </span>
            </div>
          </div>

          <div className="kit-switch">
            <span id="watermark-format-label" className="field-label kit-switch-label">
              {t('watermark.formatLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-format-switch"
              role="group"
              aria-labelledby="watermark-format-label"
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
              <label className="field-label" htmlFor="watermark-quality">
                {t('watermark.qualityLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="watermark-quality"
                  className="kit-range"
                  type="range"
                  min={WATERMARK_QUALITY_MIN}
                  max={WATERMARK_QUALITY_MAX}
                  step={1}
                  value={quality}
                  disabled={controlsLocked || !source}
                  aria-valuetext={t('watermark.qualityValue', { value: quality })}
                  onChange={(event) => {
                    clearResult();
                    setQuality(Number(event.currentTarget.value));
                  }}
                />
                <span className="kit-range-value">
                  {t('watermark.qualityValue', { value: quality })}
                </span>
              </div>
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
              <Stamp size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('watermark.actionBusy') : t('watermark.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <Stamp size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('watermark.resultTitle')}
          </h2>
          {actionError && (
            <div className="notice notice-danger kit-error-box watermark-action-error" role="alert">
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
                  alt={t('watermark.previewLabel')}
                />
              </div>
              <p className="kit-result-meta">
                {t('watermark.resultMeta', {
                  format: t(FORMAT_LABELS[result.data.format]),
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  size: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary watermark-download"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('watermark.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <Stamp size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('watermark.emptyTitle')}</p>
              <p className="kit-empty-body">{t('watermark.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('watermark.notice')}
      </p>
    </section>
  );
}
