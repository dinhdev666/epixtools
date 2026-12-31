import {
  Check,
  CircleAlert,
  Copy,
  ImagePlus,
  ImageUp,
  Info,
  LoaderCircle,
  SwatchBook,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { formatHsl, formatRgb } from '@/lib/color/color';
import { formatBytes } from '@/lib/compress/format';
import { detectImageFormat } from '@/lib/image/format';
import { decodeImageFile, validateRasterFile } from '@/lib/image/io';
import type { ImageFormat } from '@/lib/image/io';
import {
  DEFAULT_PALETTE_COLORS,
  MAX_PALETTE_COLORS,
  MIN_PALETTE_COLORS,
  PaletteError,
  clampPaletteCount,
  extractPaletteFromFile,
} from '@/lib/palette/palette';
import type { PaletteFileResult } from '@/lib/palette/palette';
import '@/styles/tool-kit.css';
import '@/styles/tool-image-extra.css';

interface PaletteStudioProps {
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

const FORMAT_LABELS: Record<ImageFormat, TranslationKey> = {
  webp: 'compress.formatWebp',
  jpeg: 'compress.formatJpeg',
  png: 'compress.formatPng',
};

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';

export default function PaletteStudio({ locale, messages }: PaletteStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const shares = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const sourceUrlRef = useRef<string | null>(null);
  const loadSeqRef = useRef(0);
  const jobSeqRef = useRef(0);
  const copySeqRef = useRef(0);

  const [source, setSource] = useState<SourceImage | null>(null);
  const [count, setCount] = useState(DEFAULT_PALETTE_COLORS);
  const [result, setResult] = useState<PaletteFileResult | null>(null);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<TranslationKey | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      loadSeqRef.current += 1;
      jobSeqRef.current += 1;
      copySeqRef.current += 1;
      if (sourceUrlRef.current) {
        URL.revokeObjectURL(sourceUrlRef.current);
        sourceUrlRef.current = null;
      }
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function clearResult() {
    setResult(null);
    setActionError(null);
    resetCopyFeedback();
  }

  function openPicker() {
    if (isExtracting) return;
    inputRef.current?.click();
  }

  async function loadFile(file: File) {
    if (isExtracting) return;
    const check = validateRasterFile(file);
    if (check !== 'ok') {
      setFileError(check === 'type' ? 'palette.errorType' : 'palette.errorSize');
      return;
    }
    const detectedFormat = detectImageFormat(file);
    if (!detectedFormat) {
      setFileError('palette.errorType');
      return;
    }
    const seq = loadSeqRef.current + 1;
    loadSeqRef.current = seq;
    setFileError(null);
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
      // A new source is authoritative: invalidate any extraction started while it decoded.
      jobSeqRef.current += 1;
      setIsExtracting(false);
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
      setFileError('palette.errorDecode');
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
    if (isExtracting) return;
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
    if (isExtracting) return;
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void loadFile(file);
  }

  function handleCount(next: number) {
    if (isExtracting || !Number.isFinite(next)) return;
    const clamped = clampPaletteCount(next);
    if (clamped === count) return;
    clearResult();
    setCount(clamped);
  }

  function actionMessage(error: unknown): string {
    if (error instanceof PaletteError) {
      switch (error.code) {
        case 'type':
          return t('palette.errorType');
        case 'size':
          return t('palette.errorSize');
        case 'decode':
          return t('palette.errorDecode');
        case 'empty':
          return t('palette.errorEmpty');
        default:
          return t('palette.errorGeneric');
      }
    }
    return t('palette.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isExtracting || !source) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    const requestedCount = count;
    clearResult();
    setIsExtracting(true);
    try {
      const data = await extractPaletteFromFile(source.file, requestedCount);
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setResult({ colors: data.colors, width: data.width, height: data.height });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionMessage(error));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsExtracting(false);
    }
  }

  async function handleCopy(key: string, text: string) {
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    setCopiedKey(null);
    setCopyFailed(false);
    const copied = await writeClipboard(text);
    if (!mountedRef.current || seq !== copySeqRef.current) return;
    if (copied) setCopiedKey(key);
    else setCopyFailed(true);
  }

  const cssVariables = result
    ? `:root {\n${result.colors
        .map((color, index) => `  --color-${index + 1}: ${color.hex};`)
        .join('\n')}\n}`
    : '';
  const copyStatus =
    copiedKey === 'css' ? t('palette.copiedCss') : copiedKey ? t('common.copied') : '';

  return (
    <section
      className="studio glass-strong kit-studio palette-studio"
      aria-label={t('tool.palette.name')}
    >
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        tabIndex={-1}
        aria-label={t('palette.chooseImage')}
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
                    {t('palette.sourceLabel', {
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
                disabled={isExtracting}
              >
                <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('palette.changeImage')}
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
              disabled={isExtracting}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                <ImageUp size={26} strokeWidth={1.8} />
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">
                  {t(isDragging ? 'palette.dropActive' : 'palette.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('palette.imageHint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('palette.chooseImage')}
              </span>
            </button>
          )}

          <div className="kit-field">
            <label className="field-label" htmlFor="palette-count">
              {t('palette.countLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="palette-count"
                className="kit-range"
                type="range"
                min={MIN_PALETTE_COLORS}
                max={MAX_PALETTE_COLORS}
                step={1}
                value={count}
                disabled={isExtracting}
                aria-valuetext={t('palette.countValue', { count: numbers.format(count) })}
                onChange={(event) => handleCount(Number(event.currentTarget.value))}
              />
              <span className="kit-range-value palette-count-value">
                {t('palette.countValue', { count: numbers.format(count) })}
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary kit-action palette-action"
            disabled={isExtracting || !source}
          >
            {isExtracting ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <SwatchBook size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isExtracting ? t('palette.actionBusy') : t('palette.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isExtracting}>
          <h2 className="kit-result-title">
            <SwatchBook size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('palette.resultTitle')}
          </h2>
          {fileError && (
            <div className="notice notice-danger kit-error-box palette-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}
          {actionError && (
            <div className="notice notice-danger kit-error-box palette-action-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}
          {copyFailed && (
            <div className="notice notice-danger kit-error-box palette-copy-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}
          {result ? (
            <>
              <p className="kit-result-meta">
                {t('palette.resultCount', {
                  count: numbers.format(result.colors.length),
                  width: numbers.format(result.width),
                  height: numbers.format(result.height),
                })}
              </p>
              <ul className="palette-card-list">
                {result.colors.map((color, index) => {
                  const copyKey = `hex-${index}`;
                  const isCopied = copiedKey === copyKey;
                  return (
                    <li key={`${color.hex}-${index}`} className="palette-card">
                      <div
                        className="palette-swatch"
                        role="img"
                        aria-label={color.hex}
                        style={{ backgroundColor: color.hex }}
                      />
                      <div className="palette-card-body">
                        <div className="palette-values">
                          <code className="palette-value palette-hex" dir="ltr">
                            {color.hex}
                          </code>
                          <code className="palette-value palette-rgb" dir="ltr">
                            {formatRgb(color.rgb)}
                          </code>
                          <code className="palette-value palette-hsl" dir="ltr">
                            {formatHsl(color.hsl)}
                          </code>
                        </div>
                        <p className="palette-share">
                          {t('palette.colorShare', { share: shares.format(color.share * 100) })}
                        </p>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm palette-copy${
                            isCopied ? ' is-copied' : ''
                          }`}
                          onClick={() => void handleCopy(copyKey, color.hex)}
                        >
                          {isCopied ? (
                            <Check size={15} strokeWidth={2.1} aria-hidden="true" />
                          ) : (
                            <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                          )}
                          {isCopied ? t('common.copied') : t('palette.copyHex')}
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
              <section className="palette-css-block" aria-labelledby="palette-css-title">
                <div className="palette-css-head">
                  <h3 id="palette-css-title" className="palette-css-title">
                    {t('palette.cssTitle')}
                  </h3>
                  <button
                    type="button"
                    className={`btn btn-secondary btn-sm palette-copy-css${
                      copiedKey === 'css' ? ' is-copied' : ''
                    }`}
                    onClick={() => void handleCopy('css', cssVariables)}
                  >
                    {copiedKey === 'css' ? (
                      <Check size={15} strokeWidth={2.1} aria-hidden="true" />
                    ) : (
                      <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {copiedKey === 'css' ? t('palette.copiedCss') : t('palette.copyAllCss')}
                  </button>
                </div>
                <pre className="palette-css" dir="ltr">{cssVariables}</pre>
              </section>
            </>
          ) : !fileError && !actionError ? (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isExtracting ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <SwatchBook size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('palette.emptyTitle')}</p>
              <p className="kit-empty-body">{t('palette.emptyBody')}</p>
            </div>
          ) : null}
          <p className="kit-status palette-copied" role="status" aria-live="polite">
            {copyStatus}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('palette.notice')}
      </p>
    </section>
  );
}
