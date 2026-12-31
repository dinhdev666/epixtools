import {
  CircleAlert,
  Download,
  FileText,
  ImagePlus,
  ImageUp,
  Info,
  LoaderCircle,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import { detectImageFormat } from '@/lib/image/format';
import { validateRasterFile } from '@/lib/image/io';
import {
  PDF_MARGIN_DEFAULT_MM,
  PDF_MARGIN_MAX_MM,
  PDF_MARGIN_MIN_MM,
  PDF_MAX_IMAGES,
  PDF_MIN_IMAGES,
  PdfError,
  buildPdfFromFiles,
} from '@/lib/imgpdf/imgpdf';
import type { PdfOrientation, PdfPageSize, PdfResult } from '@/lib/imgpdf/imgpdf';
import '@/styles/tool-kit.css';
import '@/styles/tool-imgpdf.css';

interface ImgPdfStudioProps {
  locale: string;
  messages: Messages;
}

type Text = (key: string, vars?: TranslationVars) => string;

interface PdfItem {
  id: number;
  file: File;
  previewUrl: string;
}

const INPUT_ACCEPT = 'image/jpeg,image/png,image/webp';

const PAGE_SIZES: readonly PdfPageSize[] = ['a4', 'letter'];
const ORIENTATIONS: readonly PdfOrientation[] = ['auto', 'portrait', 'landscape'];

const PAGE_SIZE_LABELS: Record<PdfPageSize, string> = {
  a4: 'imgpdf.pageSizeA4',
  letter: 'imgpdf.pageSizeLetter',
};

const ORIENTATION_LABELS: Record<PdfOrientation, string> = {
  auto: 'imgpdf.orientationAuto',
  portrait: 'imgpdf.orientationPortrait',
  landscape: 'imgpdf.orientationLandscape',
};

export default function ImgPdfStudio({ locale, messages }: ImgPdfStudioProps) {
  const t = useMemo(() => createTranslator(messages) as Text, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const idRef = useRef(0);
  const urlsRef = useRef<Set<string>>(new Set());
  const jobSeqRef = useRef(0);

  const [items, setItems] = useState<PdfItem[]>([]);
  const [pageSize, setPageSize] = useState<PdfPageSize>('a4');
  const [orientation, setOrientation] = useState<PdfOrientation>('auto');
  const [marginMm, setMarginMm] = useState(PDF_MARGIN_DEFAULT_MM);
  const [result, setResult] = useState<PdfResult | null>(null);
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
    };
  }, []);

  const controlsLocked = isBusy;

  function clearResult() {
    setResult(null);
    setActionError(null);
  }

  function openPicker() {
    if (controlsLocked || items.length >= PDF_MAX_IMAGES) return;
    inputRef.current?.click();
  }

  function addFiles(fileList: FileList | File[] | null) {
    if (controlsLocked) return;
    const incoming = fileList ? Array.from(fileList) : [];
    if (incoming.length === 0) return;
    const next = [...items];
    let error: string | null = null;
    for (const file of incoming) {
      if (next.length >= PDF_MAX_IMAGES) {
        error = 'imgpdf.errorCount';
        break;
      }
      const check = validateRasterFile(file);
      if (check !== 'ok' || !detectImageFormat(file)) {
        error = check === 'size' ? 'imgpdf.errorSize' : 'imgpdf.errorType';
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
    if (error instanceof PdfError) {
      switch (error.code) {
        case 'count':
          return t('imgpdf.errorCount');
        case 'type':
          return t('imgpdf.errorType');
        case 'size':
          return t('imgpdf.errorSize');
        case 'decode':
          return t('imgpdf.errorDecode');
        default:
          return t('imgpdf.errorGeneric');
      }
    }
    return t('imgpdf.errorGeneric');
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (controlsLocked || items.length < PDF_MIN_IMAGES) return;
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    clearResult();
    setIsBusy(true);
    try {
      const data = await buildPdfFromFiles(
        items.map((item) => item.file),
        { pageSize, orientation, marginMm },
      );
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setResult(data);
    } catch (error) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setActionError(actionMessage(error));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsBusy(false);
    }
  }

  function handleDownload() {
    if (controlsLocked || !result) return;
    downloadBlob(result.blob, result.filename);
  }

  const statusText = isBusy ? t('imgpdf.actionBusy') : result ? t('imgpdf.statusReady') : '';

  return (
    <section
      className="studio glass-strong kit-studio imgpdf-studio"
      aria-label={t('tool.imgpdf.name')}
    >
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        multiple
        tabIndex={-1}
        aria-label={t('imgpdf.chooseImages')}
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
                  {t(isDragging ? 'imgpdf.dropActive' : 'imgpdf.dropTitle')}
                </span>
                <span className="kit-dropzone-hint">{t('imgpdf.hint')}</span>
              </span>
              <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
                {t('imgpdf.chooseImages')}
              </span>
            </button>
          ) : (
            <>
              <div className="imgpdf-add-row">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm imgpdf-add"
                  onClick={openPicker}
                  disabled={controlsLocked || items.length >= PDF_MAX_IMAGES}
                >
                  <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                  {t('imgpdf.addImages')}
                </button>
                <p className="kit-result-meta imgpdf-count">
                  {t('imgpdf.imagesCount', { count: items.length })}
                </p>
              </div>
              <ul className="imgpdf-items" aria-label={t('imgpdf.imagesLabel')}>
                {items.map((item, index) => (
                  <li key={item.id} className="imgpdf-item">
                    <img
                      className="imgpdf-item-thumb"
                      src={item.previewUrl}
                      alt=""
                      title={item.file.name}
                    />
                    <button
                      type="button"
                      className="imgpdf-item-remove"
                      onClick={() => removeItem(item.id)}
                      disabled={controlsLocked}
                      aria-label={t('imgpdf.removeImage', { index: index + 1 })}
                      title={t('imgpdf.removeImage', { index: index + 1 })}
                    >
                      <X size={14} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {fileError && (
            <div className="notice notice-danger kit-error-box imgpdf-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}

          <div className="kit-switch">
            <span id="imgpdf-page-size-label" className="field-label kit-switch-label">
              {t('imgpdf.pageSizeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="imgpdf-page-size-label"
            >
              {PAGE_SIZES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={pageSize === option}
                  disabled={controlsLocked}
                  onClick={() => {
                    if (pageSize === option) return;
                    clearResult();
                    setPageSize(option);
                  }}
                >
                  {t(PAGE_SIZE_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-switch">
            <span id="imgpdf-orientation-label" className="field-label kit-switch-label">
              {t('imgpdf.orientationLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="imgpdf-orientation-label"
            >
              {ORIENTATIONS.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={orientation === option}
                  disabled={controlsLocked}
                  onClick={() => {
                    if (orientation === option) return;
                    clearResult();
                    setOrientation(option);
                  }}
                >
                  {t(ORIENTATION_LABELS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="imgpdf-margin">
              {t('imgpdf.marginLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="imgpdf-margin"
                className="kit-range"
                type="range"
                min={PDF_MARGIN_MIN_MM}
                max={PDF_MARGIN_MAX_MM}
                step={1}
                value={marginMm}
                disabled={controlsLocked}
                aria-valuetext={t('imgpdf.marginValue', { value: marginMm })}
                onChange={(event) => {
                  clearResult();
                  setMarginMm(Number(event.currentTarget.value));
                }}
              />
              <span className="kit-range-value">
                {t('imgpdf.marginValue', { value: marginMm })}
              </span>
            </div>
          </div>

          <button
            type="submit"
            className="btn btn-primary kit-action"
            disabled={controlsLocked || items.length < PDF_MIN_IMAGES}
          >
            {isBusy ? (
              <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <FileText size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {isBusy ? t('imgpdf.actionBusy') : t('imgpdf.action')}
          </button>
        </form>

        <div className="kit-result glass-inset" aria-busy={isBusy}>
          <h2 className="kit-result-title">
            <FileText size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('imgpdf.resultTitle')}
          </h2>
          {actionError && (
            <div className="notice notice-danger kit-error-box imgpdf-action-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}
          {result ? (
            <>
              <div className="imgpdf-result-card">
                <span className="imgpdf-result-icon" aria-hidden="true">
                  <FileText size={30} strokeWidth={1.7} />
                </span>
                <div className="imgpdf-result-info">
                  <p className="imgpdf-result-name" dir="auto">
                    {result.filename}
                  </p>
                  <p className="kit-result-meta">
                    {t('imgpdf.resultMeta', {
                      pages: numbers.format(result.pageCount),
                      size: formatBytes(result.outputBytes, locale),
                    })}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary imgpdf-download"
                onClick={handleDownload}
                disabled={isBusy}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('imgpdf.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isBusy ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <FileText size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('imgpdf.emptyTitle')}</p>
              <p className="kit-empty-body">{t('imgpdf.emptyBody')}</p>
            </div>
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('imgpdf.notice')}
      </p>
    </section>
  );
}
