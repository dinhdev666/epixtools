import {
  ArrowLeftRight,
  Check,
  CircleAlert,
  Copy,
  Download,
  Eraser,
  Info,
  Table2,
  Upload,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChangeEvent, DragEvent, SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import {
  CSV_DELIMITERS,
  CSV_MAX_CHARS,
  CsvError,
  csvToJson,
  jsonToCsv,
} from '@/lib/csv/csv';
import type { CsvDelimiter, CsvErrorCode } from '@/lib/csv/csv';
import SelectControl from '@/components/ui/SelectControl';
import '@/styles/tool-kit.css';
import '@/styles/tool-data-extra.css';

interface CsvStudioProps {
  locale: string;
  messages: Messages;
}

type Direction = 'csv-to-json' | 'json-to-csv';
type ResultKind = 'json' | 'csv';

interface CsvStudioResult {
  text: string;
  rowCount: number;
  columnCount: number;
  kind: ResultKind;
}

const COPY_RESET_MS = 2000;

const DELIMITER_LABELS: Record<CsvDelimiter, TranslationKey> = {
  ',': 'csv.delimiterComma',
  ';': 'csv.delimiterSemicolon',
  '\t': 'csv.delimiterTab',
  '|': 'csv.delimiterPipe',
};

const DELIMITER_OPTIONS: ReadonlyArray<{
  value: CsvDelimiter;
  labelKey: TranslationKey;
}> = CSV_DELIMITERS.map((value) => ({ value, labelKey: DELIMITER_LABELS[value] }));

const CSV_ERROR_KEYS: Record<CsvErrorCode, TranslationKey> = {
  empty: 'csv.errorEmpty',
  'too-large': 'csv.errorTooLarge',
  quote: 'csv.errorQuote',
  rows: 'csv.errorRows',
  columns: 'csv.errorColumns',
  json: 'csv.errorJson',
  'json-shape': 'csv.errorJsonShape',
  'no-data': 'csv.errorNoData',
};

function csvErrorKey(error: unknown): TranslationKey {
  if (error instanceof CsvError) return CSV_ERROR_KEYS[error.code] ?? 'csv.errorGeneric';
  return 'csv.errorGeneric';
}

export default function CsvStudio({ locale, messages }: CsvStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const fileInputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef(0);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [direction, setDirection] = useState<Direction>('csv-to-json');
  const [input, setInput] = useState('');
  const [delimiter, setDelimiter] = useState<CsvDelimiter>(',');
  const [header, setHeader] = useState(true);
  const [result, setResult] = useState<CsvStudioResult | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      requestRef.current += 1;
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function clearCopyTimer() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
  }

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    clearCopyTimer();
    setCopied(false);
    setCopyFailed(false);
  }

  function clearOutcome() {
    resetCopyFeedback();
    setResult(null);
    setError(null);
  }

  function resetFilePicker() {
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  function handleDirection(next: Direction) {
    if (next === direction) return;
    requestRef.current += 1;
    clearOutcome();
    setDirection(next);
    setInput('');
    setFileName(null);
    setIsDragging(false);
    resetFilePicker();
  }

  function handleDelimiter(next: CsvDelimiter) {
    if (next === delimiter) return;
    clearOutcome();
    setDelimiter(next);
  }

  function handleHeader(next: boolean) {
    if (next === header) return;
    clearOutcome();
    setHeader(next);
  }

  function handleInput(next: string) {
    clearOutcome();
    setFileName(null);
    setInput(next);
  }

  function openFilePicker() {
    fileInputRef.current?.click();
  }

  async function loadFile(file: File) {
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    clearOutcome();
    setInput('');
    setFileName(file.name);
    setIsDragging(false);

    if (file.size > CSV_MAX_CHARS) {
      setError('csv.errorTooLarge');
      return;
    }

    try {
      const text = await file.text();
      if (requestId !== requestRef.current) return;
      setInput(text);
    } catch {
      if (requestId !== requestRef.current) return;
      setError('csv.errorGeneric');
    }
  }

  function handleFileInput(event: ChangeEvent<HTMLInputElement>) {
    const inputElement = event.currentTarget;
    const file = inputElement.files?.[0] ?? null;
    // Clear the picker so choosing the same file again still fires a change event.
    inputElement.value = '';
    if (file) void loadFile(file);
  }

  function handleDragOver(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    if (!isDragging) setIsDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLButtonElement>) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || !event.currentTarget.contains(next)) {
      setIsDragging(false);
    }
  }

  function handleDrop(event: DragEvent<HTMLButtonElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0] ?? null;
    if (file) void loadFile(file);
  }

  function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearOutcome();

    if (input.trim().length === 0) {
      setError('csv.errorEmpty');
      return;
    }

    try {
      if (direction === 'csv-to-json') {
        const converted = csvToJson(input, { delimiter, header });
        setResult({
          text: converted.json,
          rowCount: converted.rowCount,
          columnCount: converted.columnCount,
          kind: 'json',
        });
      } else {
        const converted = jsonToCsv(input, { delimiter });
        setResult({
          text: converted.csv,
          rowCount: converted.rowCount,
          columnCount: converted.columnCount,
          kind: 'csv',
        });
      }
    } catch (caught) {
      setError(csvErrorKey(caught));
    }
  }

  function handleClear() {
    requestRef.current += 1;
    clearOutcome();
    setInput('');
    setFileName(null);
    setIsDragging(false);
    resetFilePicker();
  }

  async function handleCopy() {
    if (!result) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    clearCopyTimer();
    setCopied(false);
    setCopyFailed(false);
    const ok = await writeClipboard(result.text);
    if (seq !== copySeqRef.current) return;
    if (ok) {
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    } else {
      setCopyFailed(true);
    }
  }

  function handleDownload() {
    if (!result) return;
    const isJson = result.kind === 'json';
    const blob = new Blob([result.text], {
      type: isJson ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
    });
    downloadBlob(blob, isJson ? 'converted.json' : 'converted.csv');
  }

  const isCsvInput = direction === 'csv-to-json';
  const inputLabelKey: TranslationKey = isCsvInput
    ? 'csv.inputLabelCsv'
    : 'csv.inputLabelJson';
  const placeholderKey: TranslationKey = isCsvInput
    ? 'csv.placeholderCsv'
    : 'csv.placeholderJson';
  const canClear =
    input.length > 0 || fileName !== null || result !== null || error !== null;
  const statusText = copied ? t('common.copied') : '';

  return (
    <section
      className="studio glass-strong kit-studio csv-studio"
      aria-label={t('tool.csv.name')}
    >
      <div className="kit-layout">
        <form className="kit-controls glass-inset csv-controls" onSubmit={handleRun} noValidate>
          <div className="kit-switch">
            <span id="csv-direction-label" className="field-label kit-switch-label">
              {t('csv.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch csv-direction-switch"
              role="group"
              aria-labelledby="csv-direction-label"
            >
              <button
                type="button"
                className="segmented-option kit-mode-option"
                aria-pressed={direction === 'csv-to-json'}
                onClick={() => handleDirection('csv-to-json')}
              >
                {t('csv.modeCsvToJson')}
              </button>
              <button
                type="button"
                className="segmented-option kit-mode-option"
                aria-pressed={direction === 'json-to-csv'}
                onClick={() => handleDirection('json-to-csv')}
              >
                {t('csv.modeJsonToCsv')}
              </button>
            </div>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="csv-input">
              {t(inputLabelKey)}
            </label>
            <textarea
              id="csv-input"
              className="field-textarea kit-textarea csv-textarea"
              value={input}
              placeholder={t(placeholderKey)}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="csv-delimiter">
              {t('csv.delimiterLabel')}
            </label>
            <SelectControl
              id="csv-delimiter"
              className="kit-select"
              value={delimiter}
              options={DELIMITER_OPTIONS.map(({ value, labelKey }) => ({
                value,
                label: t(labelKey),
              }))}
              onChange={(value) => handleDelimiter(value as CsvDelimiter)}
            />
          </div>

          {isCsvInput && (
            <label className="kit-check csv-header-check" htmlFor="csv-header">
              <input
                id="csv-header"
                type="checkbox"
                checked={header}
                onChange={(event) => handleHeader(event.currentTarget.checked)}
              />
              <span>{t('csv.headerLabel')}</span>
            </label>
          )}

          <div className="kit-field csv-file-field">
            <input
              ref={fileInputRef}
              id="csv-file"
              className="kit-file-input"
              type="file"
              hidden
              accept=".csv,.json,text/csv,application/json"
              aria-label={t('csv.chooseFile')}
              onChange={handleFileInput}
            />
            <button
              type="button"
              className={`kit-dropzone csv-dropzone${isDragging ? ' is-dragging' : ''}${
                fileName ? ' has-file' : ''
              }`}
              onClick={openFilePicker}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onDragEnd={() => setIsDragging(false)}
            >
              <span className="kit-dropzone-icon" aria-hidden="true">
                <Upload size={21} strokeWidth={1.8} />
              </span>
              <span className="kit-dropzone-copy">
                <span className="kit-dropzone-title csv-dropzone-title" title={fileName ?? undefined}>
                  {fileName ?? t('csv.chooseFile')}
                </span>
                <span className="kit-dropzone-hint">{t('csv.fileHint')}</span>
              </span>
            </button>
          </div>

          <div className="kit-actions">
            <button type="submit" className="btn btn-primary kit-action">
              <ArrowLeftRight size={17} strokeWidth={2} aria-hidden="true" />
              {t('csv.action')}
            </button>
            <button
              type="button"
              className="btn btn-secondary csv-clear"
              disabled={!canClear}
              onClick={handleClear}
            >
              <Eraser size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('common.clear')}
            </button>
          </div>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Table2 size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('csv.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          {result && (
            <>
              <p className="kit-result-meta">
                {t('csv.resultMeta', {
                  rows: numbers.format(result.rowCount),
                  columns: numbers.format(result.columnCount),
                })}
              </p>
              <textarea
                id="csv-output"
                className="field-textarea kit-textarea csv-output"
                value={result.text}
                readOnly
                dir="ltr"
                spellCheck={false}
                wrap="soft"
                aria-label={t('csv.resultTitle')}
              />
              <div className="kit-copy-row">
                <button
                  type="button"
                  className={`btn btn-primary csv-copy${copied ? ' is-copied' : ''}`}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {t('common.copy')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary csv-download"
                  onClick={handleDownload}
                >
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t(result.kind === 'json' ? 'csv.downloadJson' : 'csv.downloadCsv')}
                </button>
              </div>
            </>
          )}

          {!result && !error && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Table2 size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('csv.emptyTitle')}</p>
              <p className="kit-empty-body">{t('csv.emptyBody')}</p>
            </div>
          )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('csv.notice')}
      </p>
    </section>
  );
}
