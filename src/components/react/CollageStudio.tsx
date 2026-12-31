import {
  CircleAlert,
  Download,
  ImagePlus,
  ImageUp,
  Info,
  LayoutGrid,
  LoaderCircle,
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
import { validateRasterFile } from '@/lib/image/io';
import {
  COLLAGE_CELL_DEFAULT,
  COLLAGE_CELL_MAX,
  COLLAGE_CELL_MIN,
  COLLAGE_COLUMNS,
  COLLAGE_GAP_DEFAULT,
  COLLAGE_GAP_MAX,
  COLLAGE_GAP_MIN,
  COLLAGE_MAX_IMAGES,
  COLLAGE_MIN_IMAGES,
  COLLAGE_QUALITY_DEFAULT,
  COLLAGE_QUALITY_MAX,
  COLLAGE_QUALITY_MIN,
  CollageError,
  buildCollage,
} from '@/lib/collage/collage';
import type { CollageColumns, CollageResult } from '@/lib/collage/collage';
import '@/styles/tool-kit.css';
import '@/styles/tool-collage.css';

interface CollageStudioProps {
  locale: string;
  messages: Messages;
}

type Text = (key: string, vars?: TranslationVars) => string;
type OutputFormat = 'png' | 'jpeg';

interface CollageItem {
  id: number;
  file: File;
  previewUrl: string;
}

interface ResultView {
  data: CollageResult;
  previewUrl: string;
}

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';
const OUTPUT_FORMATS: readonly OutputFormat[] = ['png', 'jpeg'];

const FORMAT_LABELS: Record<OutputFormat, string> = {
  png: 'collage.formatPng',
  jpeg: 'collage.formatJpeg',
};

const COLUMN_LABELS: Record<CollageColumns, string> = {
  auto: 'collage.columnsAuto',
  1: 'collage.columns1',
  2: 'collage.columns2',
  3: 'collage.columns3',
};

export default function CollageStudio({ locale, messages }: CollageStudioProps) {
  const t = useMemo(() => createTranslator(messages) as Text, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const idRef = useRef(0);
  const urlsRef = useRef<Set<string>>(new Set());
  const resultUrlRef = useRef<string | null>(null);
  const jobSeqRef = useRef(0);

  const [items, setItems] = useState<CollageItem[]>([]);
  const [columns, setColumns] = useState<CollageColumns>('auto');
  const [cellSize, setCellSize] = useState(COLLAGE_CELL_DEFAULT);
  const [gap, setGap] = useState(COLLAGE_GAP_DEFAULT);
  const [background, setBackground] = useState('#FFFFFF');
  const [format, setFormat] = useState<OutputFormat>('png');
  const [quality, setQuality] = useState(COLLAGE_QUALITY_DEFAULT);
  const [result, setResult] = useState<ResultView | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    const urls = urlsRef.current;
    return () => {
      mountedRef.current = false;
      jobSeqRef.current += 1;
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
      if (resultUrlRef.current) {
        URL.revokeObjectURL(resultUrlRef.current);
        resultUrlRef.current = null;
      }
    };
  }, []);

  const controlsLocked = isBusy;

  function clearResult() {
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = null;
    }
    setResult(null);
    setActionError(null);
  }

  function openPicker() {
    if (controlsLocked || items.length >= COLLAGE_MAX_IMAGES) return;
    inputRef.current?.click();
  }

  function addFiles(fileList: FileList | File[] | null) {
    if (controlsLocked) return;
    const incoming = fileList ? Array.from(fileList) : [];
    if (incoming.length === 0) return;
    const next = [...items];
    let error: string | null = null;
    for (const file of incoming) {
      if (next.length >= COLLAGE_MAX_IMAGES) {
        error = 'collage.errorCount';
        break;
      }
      const check = validateRasterFile(file);
      if (check !== 'ok' || !detectImageFormat(file)) {
        error = check === 'size' ? 'collage.errorSize' : 'collage.errorType';
        continue;
      }
      idRef.current += 1;
      const previewUrl = URL.createObjectURL(file);
      urlsRef.current.add(previewUrl);
      next.push({ id: idRef.current, file, previewUrl });
    }
    setItems(next);
    setFileError(error);
    setIsDragging(false);
    if (next.length !== items.length) clearResult();
  }

  function removeItem(id: number) {
    if (controlsLocked) return;
    const target = items.find((item) => item.id === id);
    if (!target) return;
    URL.revokeObjectURL(target.previewUrl);
    urlsRef.current.delete(target.previewUrl);
    setItems(items.filter((item) => item.id !== id));
    setFileError(null);
    clearResult();
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : null;
    input.value = '';
    addFiles(files);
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
    addFiles(event.dataTransfer.files);
  }

  function actionMessage(error: unknown): string {
    if (error instanceof CollageError) {
      switch (error.code) {
        case 'count':
          return t('collage.errorCount');
        case 'type':
          return t('collage.errorType');
        case 'size':
          return t('collage.errorSize');
        case 'decode':
          return t('collage.errorDecode');
        default:
          return t('collage.errorGeneric');
      }
    }
    return t('collage.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || items.length < COLLAGE_MIN_IMAGES) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    clearResult();
    setIsBusy(true);
    try {
      const data = await buildCollage(
        items.map((item) => item.file),
        { columns, cellSize, gap, background, format, quality },
      );
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      const previewUrl = URL.createObjectURL(data.blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = previewUrl;
      setResult({ data, previewUrl });
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionMessage(error));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (controlsLocked || !result) return;
    downloadBlob(result.data.blob, result.data.filename);
  }

  const statusText = isBusy ? t('collage.actionBusy') : result ? t('collage.statusReady') : '';

  return (
    <section
      className="studio glass-strong kit-studio collage-studio"
      aria-label={t('tool.collage.name')}
    >
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        multiple
        tabIndex={-1}
        aria-label={t('collage.chooseImages')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          {items.length === 0 ? (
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
                <ImageUp size={26} strokeWidth={1.8} />
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title">
                  {t(isDragging ? 'collage.dropActive' : 'collage.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('collage.hint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('collage.chooseImages')}
              </span>
            </button>
          ) : (
            <>
              <div className="collage-add-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm collage-add"
                  onClick={openPicker}
                  disabled={controlsLocked || items.length >= COLLAGE_MAX_IMAGES}
                >
                  <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('collage.addImages')}
                </button>
                <p className="kit-result-meta collage-count">
                  {t('collage.imagesCount', { count: items.length })}
                </p>
              </div>
              <ul className="collage-items" aria-label={t('collage.imagesLabel')}>
                {items.map((item, index) => (
                  <li key={item.id} className="collage-item">
                    <img
                      className="collage-item-thumb"
                      src={item.previewUrl}
                      alt=""
                      title={item.file.name}
                    />
                    <button
                      type="button"
                      className="collage-item-remove"
                      onClick={() => removeItem(item.id)}
                      disabled={controlsLocked}
                      aria-label={t('collage.removeImage', { index: index + 1 })}
                      title={t('collage.removeImage', { index: index + 1 })}
                    >
                      <X size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {fileError && (
            <div className="notice notice-danger kit-error-box collage-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}

          <div className="kit-switch">
            <span id="collage-columns-label" className="field-label kit-switch-label">
              {t('collage.columnsLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="collage-columns-label"
            >
              {COLLAGE_COLUMNS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={columns === option}
                  disabled={controlsLocked}
                  onClick={() => {
                    if (columns === option) return;
                    clearResult();
                    setColumns(option);
                  }}
                >
                  {t(COLUMN_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="collage-cell-size">
              {t('collage.cellSizeLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="collage-cell-size"
                className="kit-range"
                type="range"
                min={COLLAGE_CELL_MIN}
                max={COLLAGE_CELL_MAX}
                step={16}
                value={cellSize}
                disabled={controlsLocked}
                aria-valuetext={t('collage.cellSizeValue', { value: cellSize })}
                onChange={(event) => {
                  clearResult();
                  setCellSize(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('collage.cellSizeValue', { value: cellSize })}
              </span>
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="collage-gap">
              {t('collage.gapLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="collage-gap"
                className="kit-range"
                type="range"
                min={COLLAGE_GAP_MIN}
                max={COLLAGE_GAP_MAX}
                step={1}
                value={gap}
                disabled={controlsLocked}
                aria-valuetext={t('collage.gapValue', { value: gap })}
                onChange={(event) => {
                  clearResult();
                  setGap(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">{t('collage.gapValue', { value: gap })}</span>
            </div>
          </div>

          <div className="kit-field">
            <span className="field-label">{t('collage.backgroundLabel')}</span>
            <div className="kit-color-input-row">
              <ColorPicker
                id="collage-background"
                className="kit-color-picker"
                value={background}
                label={t('collage.backgroundLabel')}
                messages={messages}
                disabled={controlsLocked}
                onChange={(next) => {
                  clearResult();
                  setBackground(next);
                }}
              />
              <code className="collage-color-hex" dir="ltr">
                {background}
              </code>
            </div>
          </div>

          <div className="kit-switch">
            <span id="collage-format-label" className="field-label kit-switch-label">
              {t('collage.formatLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-format-switch"
              role="group"
              aria-labelledby="collage-format-label"
            >
              {OUTPUT_FORMATS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={format === option}
                  disabled={controlsLocked}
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
              <label className="field-label" htmlFor="collage-quality">
                {t('collage.qualityLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="collage-quality"
                  className="kit-range"
                  type="range"
                  min={COLLAGE_QUALITY_MIN}
                  max={COLLAGE_QUALITY_MAX}
                  step={1}
                  value={quality}
                  disabled={controlsLocked}
                  aria-valuetext={t('collage.qualityValue', { value: quality })}
                  onChange={(event) => {
                    clearResult();
                    setQuality(Number(event.currentTarget.value));
                  }}
                />
                <span className="kit-range-value">
                  {t('collage.qualityValue', { value: quality })}
                </span>
              </div>
            </div>
          )}

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={controlsLocked || items.length < COLLAGE_MIN_IMAGES}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <LayoutGrid size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('collage.actionBusy') : t('collage.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <LayoutGrid size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('collage.resultTitle')}
          </h2>
          {actionError && (
            <div className="notice notice-danger kit-error-box collage-action-error" role="alert">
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
                  alt={t('collage.previewLabel')}
                />
              </div>
              <p className="kit-result-meta">
                {t('collage.resultMeta', {
                  width: numbers.format(result.data.width),
                  height: numbers.format(result.data.height),
                  size: formatBytes(result.data.outputBytes, locale),
                })}
              </p>
              <button
                type="button"
                className="btn btn-primary collage-download"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('collage.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <LayoutGrid size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('collage.emptyTitle')}</p>
              <p className="kit-empty-body">{t('collage.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('collage.notice')}
      </p>
    </section>
  );
}
