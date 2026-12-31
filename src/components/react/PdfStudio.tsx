import {
  CircleAlert,
  Download,
  FileText,
  FileUp,
  Info,
  LoaderCircle,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { formatBytes } from '@/lib/compress/format';
import { downloadBlob } from '@/lib/download';
import {
  PDF_MAX_FILES,
  PDF_MAX_FILE_BYTES,
  PdfToolkitError,
  deletePdfPages,
  extractPdfPages,
  getPdfPageCount,
  mergePdfs,
  parsePdfPageRanges,
  reorderPdfPages,
  rotatePdfPages,
} from '@/lib/pdf/pdf';
import type { PdfRotation, PdfToolkitErrorCode } from '@/lib/pdf/pdf';
import '@/styles/tool-kit.css';
import '@/styles/tool-pdf.css';

interface PdfStudioProps {
  locale: string;
  messages: Messages;
}

type Text = (key: string, vars?: TranslationVars) => string;

type PdfMode = 'merge' | 'extract' | 'reorder' | 'delete' | 'rotate';

type RotateScope = 'all' | 'selected';

interface PdfFileItem {
  id: number;
  file: File;
  pageCount: number;
}

interface PdfResult {
  bytes: Uint8Array;
  blob: Blob;
  pages: number;
  filename: string;
}

const INPUT_ACCEPT = 'application/pdf';

const MODES: readonly PdfMode[] = ['merge', 'extract', 'reorder', 'delete', 'rotate'];

const MODE_KEYS: Record<PdfMode, string> = {
  merge: 'pdf.modeMerge',
  extract: 'pdf.modeExtract',
  reorder: 'pdf.modeReorder',
  delete: 'pdf.modeDelete',
  rotate: 'pdf.modeRotate',
};

const ROTATIONS: readonly PdfRotation[] = [90, 180, 270];

const ROTATION_KEYS: Record<PdfRotation, string> = {
  90: 'pdf.rotate90',
  180: 'pdf.rotate180',
  270: 'pdf.rotate270',
};

const RESULT_NAMES: Record<PdfMode, string> = {
  merge: 'merged.pdf',
  extract: 'extracted-pages.pdf',
  reorder: 'reordered-pages.pdf',
  delete: 'deleted-pages.pdf',
  rotate: 'rotated-pages.pdf',
};

const ERROR_KEYS: Record<PdfToolkitErrorCode, string> = {
  'no-files': 'pdf.errorNoFiles',
  'too-many-files': 'pdf.errorTooManyFiles',
  'empty-file': 'pdf.errorInvalidFile',
  'file-too-large': 'pdf.errorFileTooLarge',
  'invalid-pdf': 'pdf.errorInvalidFile',
  'encrypted-pdf': 'pdf.errorEncrypted',
  'too-many-pages': 'pdf.errorRange',
  'invalid-page': 'pdf.errorInvalidPages',
  'invalid-selection': 'pdf.errorRange',
  'invalid-rotation': 'pdf.errorGeneric',
  'save-failed': 'pdf.errorGeneric',
};

function errorKeyFor(error: unknown, fallback: string): string {
  return error instanceof PdfToolkitError ? ERROR_KEYS[error.code] : fallback;
}

async function readBytes(file: File): Promise<Uint8Array> {
  return new Uint8Array(await file.arrayBuffer());
}

export default function PdfStudio({ locale, messages }: PdfStudioProps) {
  const t = useMemo(() => createTranslator(messages) as Text, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const mountedRef = useRef(true);
  const idRef = useRef(0);
  const jobSeqRef = useRef(0);

  const [items, setItems] = useState<PdfFileItem[]>([]);
  const [mode, setMode] = useState<PdfMode>('merge');
  const [pageOrderText, setPageOrderText] = useState('');
  const [deleteText, setDeleteText] = useState('');
  const [rotateText, setRotateText] = useState('');
  const [rotation, setRotation] = useState<PdfRotation>(90);
  const [rotateScope, setRotateScope] = useState<RotateScope>('all');
  const [result, setResult] = useState<PdfResult | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isReading, setIsReading] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      jobSeqRef.current += 1;
    };
  }, []);

  const locked = isReading || isWorking;

  function clearResult() {
    setResult(null);
    setActionError(null);
  }

  function openPicker() {
    if (locked || items.length >= PDF_MAX_FILES) return;
    inputRef.current?.click();
  }

  async function addFiles(fileList: FileList | File[] | null) {
    if (locked) return;
    const incoming = fileList ? Array.from(fileList) : [];
    setIsDragging(false);
    if (incoming.length === 0) return;
    const current = items;
    if (current.length >= PDF_MAX_FILES) {
      setFileError('pdf.errorTooManyFiles');
      return;
    }
    setFileError(null);
    setIsReading(true);
    let error: string | null = null;
    const added: PdfFileItem[] = [];
    try {
      for (const file of incoming) {
        if (current.length + added.length >= PDF_MAX_FILES) {
          error = 'pdf.errorTooManyFiles';
          break;
        }
        if (file.type !== '' && file.type !== INPUT_ACCEPT) {
          error = 'pdf.errorInvalidFile';
          continue;
        }
        if (file.size > PDF_MAX_FILE_BYTES) {
          error = 'pdf.errorFileTooLarge';
          continue;
        }
        if (file.size === 0) {
          error = 'pdf.errorInvalidFile';
          continue;
        }
        try {
          const pageCount = await getPdfPageCount(await readBytes(file));
          idRef.current += 1;
          added.push({ id: idRef.current, file, pageCount });
        } catch (caught) {
          error = errorKeyFor(caught, 'pdf.errorInvalidFile');
        }
      }
    } finally {
      if (mountedRef.current) setIsReading(false);
    }
    if (!mountedRef.current) return;
    if (added.length > 0) {
      setItems([...current, ...added]);
      clearResult();
    }
    if (error) setFileError(error);
  }

  function removeItem(id: number) {
    if (locked) return;
    setItems(items.filter((item) => item.id !== id));
    setFileError(null);
    clearResult();
  }

  function clearFiles() {
    if (locked) return;
    setItems([]);
    setFileError(null);
    clearResult();
  }

  function changeMode(next: PdfMode) {
    if (next === mode) return;
    clearResult();
    setMode(next);
  }

  function handleClear() {
    if (locked) return;
    setPageOrderText('');
    setDeleteText('');
    setRotateText('');
    setFileError(null);
    clearResult();
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = input.files ? Array.from(input.files) : null;
    input.value = '';
    void addFiles(files);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    if (locked) return;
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
    void addFiles(event.dataTransfer.files);
  }

  async function buildResult(): Promise<PdfResult | null> {
    let bytes: Uint8Array;
    let pages: number;
    const filename = RESULT_NAMES[mode];
    if (mode === 'merge') {
      const inputs: Uint8Array[] = [];
      for (const item of items) inputs.push(await readBytes(item.file));
      bytes = await mergePdfs(inputs);
      pages = items.reduce((sum, item) => sum + item.pageCount, 0);
    } else {
      const source = items[0];
      if (!source) throw new PdfToolkitError('no-files');
      const sourceBytes = await readBytes(source.file);
      if (mode === 'extract') {
        pages = parsePdfPageRanges(pageOrderText, source.pageCount).length;
        bytes = await extractPdfPages(sourceBytes, pageOrderText);
      } else if (mode === 'reorder') {
        const order = parsePdfPageRanges(pageOrderText, source.pageCount);
        bytes = await reorderPdfPages(sourceBytes, order);
        pages = order.length;
      } else if (mode === 'delete') {
        const toDelete = parsePdfPageRanges(deleteText, source.pageCount);
        if (toDelete.length >= source.pageCount) {
          setActionError(t('pdf.errorEmptyResult'));
          return null;
        }
        bytes = await deletePdfPages(sourceBytes, toDelete);
        pages = source.pageCount - toDelete.length;
      } else {
        const selected =
          rotateScope === 'all' ? 'all' : parsePdfPageRanges(rotateText, source.pageCount);
        bytes = await rotatePdfPages(sourceBytes, rotation, selected);
        pages = source.pageCount;
      }
    }
    const blob = new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });
    return { bytes, blob, pages, filename };
  }

  async function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    if (items.length === 0) {
      setActionError(t('pdf.errorNoFiles'));
      return;
    }
    const runId = jobSeqRef.current + 1;
    jobSeqRef.current = runId;
    setResult(null);
    setActionError(null);
    setIsWorking(true);
    try {
      const output = await buildResult();
      if (output === null) return;
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setResult(output);
    } catch (caught) {
      if (!mountedRef.current || runId !== jobSeqRef.current) return;
      setResult(null);
      setActionError(t(errorKeyFor(caught, 'pdf.errorGeneric')));
    } finally {
      if (mountedRef.current && runId === jobSeqRef.current) setIsWorking(false);
    }
  }

  function handleDownload() {
    if (locked || !result) return;
    downloadBlob(result.blob, result.filename);
  }

  const summary = result
    ? t('pdf.resultSummary', {
        pages: numbers.format(result.pages),
        size: formatBytes(result.bytes.byteLength, locale),
      })
    : '';
  const statusText = isWorking ? t('pdf.actionBusy') : result ? t('pdf.statusResult', { summary }) : '';
  const canClear =
    pageOrderText !== '' ||
    deleteText !== '' ||
    rotateText !== '' ||
    fileError !== null ||
    actionError !== null ||
    result !== null;

  return (
    <section
      className="studio glass-strong kit-studio pdf-studio"
      aria-label={t('tool.pdf.name')}
    >
      <input
        ref={inputRef}
        className="kit-file-input"
        type="file"
        accept={INPUT_ACCEPT}
        multiple
        tabIndex={-1}
        aria-label={t('pdf.chooseFiles')}
        onChange={handleFileInput}
      />
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          <button
            type="button"
            className={`kit-dropzone pdf-dropzone${isDragging ? ' is-dragging' : ''}`}
            onClick={openPicker}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            disabled={locked || items.length >= PDF_MAX_FILES}
          >
            <span className="kit-dropzone-icon" aria-hidden="true">
              <FileUp size={26} strokeWidth={1.8} />
            </span>
            <span className="kit-dropzone-copy">
              <span className="kit-dropzone-title">{t('pdf.dropTitle')}</span>
              <span className="kit-dropzone-hint">{t('pdf.dropHint')}</span>
            </span>
            <span className="btn btn-primary btn-sm kit-choose" aria-hidden="true">
              {t('pdf.chooseFiles')}
            </span>
          </button>

          <div className="pdf-files-section">
            <div className="pdf-files-head">
              <h2 className="kit-section-title">{t('pdf.filesLabel')}</h2>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={clearFiles}
                disabled={locked || items.length === 0}
              >
                <Trash2 size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('pdf.clearFiles')}
              </button>
            </div>
            {items.length === 0 ? (
              <p className="kit-result-meta pdf-no-files">{t('pdf.noFiles')}</p>
            ) : (
              <ul className="pdf-files" aria-label={t('pdf.filesLabel')}>
                {items.map((item) => (
                  <li key={item.id} className="pdf-file">
                    <span className="kit-file-badge" aria-hidden="true">
                      <FileText size={20} strokeWidth={1.8} />
                    </span>
                    <div className="kit-file-meta">
                      <p className="kit-file-name" dir="auto">
                        {item.file.name}
                      </p>
                      <p className="kit-file-size">
                        {t('pdf.filePages', { count: numbers.format(item.pageCount) })}
                        {' · '}
                        {formatBytes(item.file.size, locale)}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="pdf-file-remove"
                      onClick={() => removeItem(item.id)}
                      disabled={locked}
                      aria-label={t('pdf.removeFile', { name: item.file.name })}
                      title={t('pdf.removeFile', { name: item.file.name })}
                    >
                      <X size={15} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {fileError && (
            <div className="notice notice-danger kit-error-box pdf-file-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(fileError)}</p>
            </div>
          )}

          <div className="kit-switch">
            <span id="pdf-mode-label" className="field-label kit-switch-label">
              {t('pdf.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch pdf-mode-switch"
              role="group"
              aria-labelledby="pdf-mode-label"
            >
              {MODES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  disabled={locked}
                  onClick={() => changeMode(option)}
                >
                  {t(MODE_KEYS[option])}
                </button>
              ))}
            </div>
          </div>

          {(mode === 'extract' || mode === 'reorder') && (
            <div className="kit-field">
              <label className="field-label" htmlFor="pdf-page-order">
                {t('pdf.pageOrderLabel')}
              </label>
              <input
                id="pdf-page-order"
                className="field-input pdf-selection-input"
                type="text"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('pdf.pageOrderPlaceholder')}
                value={pageOrderText}
                disabled={locked}
                aria-invalid={actionError !== null}
                aria-describedby="pdf-page-order-hint"
                onChange={(event) => {
                  clearResult();
                  setPageOrderText(event.currentTarget.value);
                }}
              />
              <p id="pdf-page-order-hint" className="field-hint kit-hint">
                {t('pdf.pageOrderHint')}
              </p>
            </div>
          )}

          {mode === 'delete' && (
            <div className="kit-field">
              <label className="field-label" htmlFor="pdf-delete-pages">
                {t('pdf.deletePagesLabel')}
              </label>
              <input
                id="pdf-delete-pages"
                className="field-input pdf-selection-input"
                type="text"
                dir="ltr"
                autoComplete="off"
                spellCheck={false}
                placeholder={t('pdf.deletePagesPlaceholder')}
                value={deleteText}
                disabled={locked}
                aria-invalid={actionError !== null}
                aria-describedby="pdf-delete-pages-hint"
                onChange={(event) => {
                  clearResult();
                  setDeleteText(event.currentTarget.value);
                }}
              />
              <p id="pdf-delete-pages-hint" className="field-hint kit-hint">
                {t('pdf.pageOrderHint')}
              </p>
            </div>
          )}

          {mode === 'rotate' && (
            <>
              <div className="kit-switch">
                <span id="pdf-rotate-label" className="field-label kit-switch-label">
                  {t('pdf.rotateLabel')}
                </span>
                <div
                  className="segmented segmented-fill kit-mode-switch pdf-rotate-switch"
                  role="group"
                  aria-labelledby="pdf-rotate-label"
                >
                  {ROTATIONS.map((option) => (
                    <button
                      key={option}
                      type="button"
                      className="segmented-option kit-mode-option"
                      aria-pressed={rotation === option}
                      disabled={locked}
                      onClick={() => {
                        if (rotation === option) return;
                        clearResult();
                        setRotation(option);
                      }}
                    >
                      {t(ROTATION_KEYS[option])}
                    </button>
                  ))}
                </div>
              </div>

              <div className="kit-switch">
                <span id="pdf-rotate-scope-label" className="field-label kit-switch-label">
                  {t('pdf.rotatePagesLabel')}
                </span>
                <div
                  className="segmented segmented-fill kit-mode-switch pdf-rotate-switch"
                  role="group"
                  aria-labelledby="pdf-rotate-scope-label"
                >
                  {(['all', 'selected'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className="segmented-option kit-mode-option"
                      aria-pressed={rotateScope === option}
                      disabled={locked}
                      onClick={() => {
                        if (rotateScope === option) return;
                        clearResult();
                        setRotateScope(option);
                      }}
                    >
                      {t(option === 'all' ? 'pdf.rotateAll' : 'pdf.rotateSelected')}
                    </button>
                  ))}
                </div>
              </div>

              {rotateScope === 'selected' && (
                <div className="kit-field">
                  <label className="field-label" htmlFor="pdf-rotate-pages">
                    {t('pdf.rotateSelected')}
                  </label>
                  <input
                    id="pdf-rotate-pages"
                    className="field-input pdf-selection-input"
                    type="text"
                    dir="ltr"
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={t('pdf.pageOrderPlaceholder')}
                    value={rotateText}
                    disabled={locked}
                    aria-invalid={actionError !== null}
                    aria-describedby="pdf-rotate-pages-hint"
                    onChange={(event) => {
                      clearResult();
                      setRotateText(event.currentTarget.value);
                    }}
                  />
                  <p id="pdf-rotate-pages-hint" className="field-hint kit-hint">
                    {t('pdf.pageOrderHint')}
                  </p>
                </div>
              )}
            </>
          )}

          <div className="kit-actions pdf-actions">
            <button
              type="submit"
              className="btn btn-primary kit-action"
              disabled={locked || items.length === 0}
            >
              {isWorking ? (
                <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
              ) : (
                <FileText size={17} strokeWidth={2} aria-hidden="true" />
              )}
              {isWorking ? t('pdf.actionBusy') : t('pdf.action')}
            </button>
            <button
              type="button"
              className="btn btn-secondary pdf-clear"
              onClick={handleClear}
              disabled={locked || !canClear}
            >
              {t('pdf.clear')}
            </button>
          </div>
        </form>

        <div className="kit-result glass-inset" aria-busy={isWorking}>
          <h2 className="kit-result-title">
            <FileText size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('pdf.resultTitle')}
          </h2>

          {actionError && (
            <div className="notice notice-danger kit-error-box pdf-action-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{actionError}</p>
            </div>
          )}

          {result ? (
            <>
              <div className="pdf-result-card">
                <span className="pdf-result-icon" aria-hidden="true">
                  <FileText size={30} strokeWidth={1.7} />
                </span>
                <div className="pdf-result-info">
                  <p className="pdf-result-name" dir="auto">
                    {result.filename}
                  </p>
                  <p className="kit-result-meta">{summary}</p>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary pdf-download"
                onClick={handleDownload}
                disabled={locked}
              >
                <Download size={17} strokeWidth={2} aria-hidden="true" />
                {t('pdf.download')}
              </button>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                {isWorking ? (
                  <LoaderCircle className="spin" size={24} strokeWidth={1.8} />
                ) : (
                  <FileText size={24} strokeWidth={1.8} />
                )}
              </span>
              <p className="kit-empty-title">{t('pdf.emptyTitle')}</p>
              <p className="kit-empty-body">{t('pdf.emptyBody')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('pdf.notice')}
      </p>
    </section>
  );
}
