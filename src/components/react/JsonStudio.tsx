import {
  Check,
  CircleAlert,
  Copy,
  Download,
  FileCheck2,
  FileJson,
  Info,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import { JsonFormatError, formatJson } from '@/lib/json/format';
import type { JsonIndent, JsonMode, JsonResult } from '@/lib/json/format';
import SelectControl from '@/components/ui/SelectControl';
import '@/styles/tool-kit.css';

interface JsonStudioProps {
  locale: string;
  messages: Messages;
}

interface JsonErrorView {
  message: string;
  hint?: string;
}

const MODES: ReadonlyArray<{ value: JsonMode; label: TranslationKey }> = [
  { value: 'pretty', label: 'json.modeFormat' },
  { value: 'minify', label: 'json.modeMinify' },
  { value: 'validate', label: 'json.modeValidate' },
];

const ACTION_KEYS: Record<JsonMode, TranslationKey> = {
  pretty: 'json.actionFormat',
  minify: 'json.actionMinify',
  validate: 'json.actionValidate',
};

const COPY_RESET_MS = 2000;

export default function JsonStudio({ locale, messages }: JsonStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<JsonMode>('pretty');
  const [indent, setIndent] = useState<JsonIndent>(2);
  const [result, setResult] = useState<JsonResult | null>(null);
  const [error, setError] = useState<JsonErrorView | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function clearOutcome() {
    resetCopyFeedback();
    setResult(null);
    setError(null);
  }

  function handleInput(next: string) {
    clearOutcome();
    setInput(next);
  }

  function handleMode(next: JsonMode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function handleIndent(next: JsonIndent) {
    if (next === indent) return;
    clearOutcome();
    setIndent(next);
  }

  function handleRun(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    clearOutcome();
    try {
      const next = formatJson(input, { mode, indent });
      setResult(next);
    } catch (caught) {
      if (caught instanceof JsonFormatError) {
        if (caught.code === 'empty') {
          setError({ message: t('json.errorEmpty') });
        } else if (caught.code === 'size') {
          setError({ message: t('json.errorSize') });
        } else if (caught.code === 'output-size') {
          setError({ message: t('json.errorOutputSize') });
        } else if (caught.code === 'depth') {
          setError({ message: t('json.errorDepth') });
        } else {
          setError({
            message: t('json.errorInvalid', {
              line: numbers.format(caught.line ?? 1),
              column: numbers.format(caught.column ?? 1),
            }),
            hint: t('json.errorHint'),
          });
        }
      } else {
        setError({ message: t('json.errorGeneric') });
      }
    }
  }

  async function handleCopy() {
    const output = result?.output;
    if (!output) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(output);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    copyTimerRef.current = window.setTimeout(() => {
      if (copySeqRef.current !== seq) return;
      setCopied(false);
      setCopyFailed(false);
      copyTimerRef.current = null;
    }, COPY_RESET_MS);
  }

  function handleDownload() {
    if (!result?.output) return;
    const blob = new Blob([result.output], { type: 'application/json;charset=utf-8' });
    downloadBlob(blob, result.mode === 'minify' ? 'minified.json' : 'formatted.json');
  }

  const statsText = result
    ? t('json.resultMeta', {
        lines: numbers.format(result.lines),
        characters: numbers.format(result.characters),
      })
    : null;
  const statusText = copied
    ? t('json.copied')
    : result
      ? result.mode === 'validate'
        ? t('json.validTitle')
        : (statsText ?? '')
      : '';

  return (
    <section className="studio glass-strong kit-studio json-studio" aria-label={t('tool.json.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleRun} noValidate>
          <div className="kit-field">
            <label className="field-label" htmlFor="json-input">
              {t('json.inputLabel')}
            </label>
            <textarea
              id="json-input"
              className="field-textarea kit-textarea"
              value={input}
              placeholder={t('json.placeholder')}
              aria-describedby="json-input-hint"
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
            <p id="json-input-hint" className="field-hint kit-hint">
              {t('json.inputHint')}
            </p>
          </div>

          <div className="kit-switch">
            <span id="json-mode-label" className="field-label kit-switch-label">
              {t('json.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="json-mode-label"
            >
              {MODES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option.value}
                  onClick={() => handleMode(option.value)}
                >
                  {t(option.label)}
                </button>
              ))}
            </div>
          </div>

          {mode === 'pretty' && (
            <div className="kit-field">
              <label className="field-label" htmlFor="json-indent">
                {t('json.indentLabel')}
              </label>
              <SelectControl
                id="json-indent"
                value={String(indent)}
                options={[
                  { value: '2', label: t('json.indentTwo') },
                  { value: '4', label: t('json.indentFour') },
                ]}
                onChange={(value) => handleIndent(Number(value) as JsonIndent)}
              />
            </div>
          )}

          <button type="submit" className="btn btn-primary kit-action">
            <FileJson size={17} strokeWidth={2} aria-hidden="true" />
            {t(ACTION_KEYS[mode])}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <FileJson size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('json.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error.message}</p>
              {error.hint && <p>{error.hint}</p>}
            </div>
          )}

          {result?.mode === 'validate' && (
            <div className="kit-valid-card">
              <span className="kit-valid-icon" aria-hidden="true">
                <FileCheck2 size={24} strokeWidth={1.9} />
              </span>
              <p className="kit-valid-title">{t('json.validTitle')}</p>
              <p className="kit-valid-body">
                {t('json.validBody', {
                  lines: numbers.format(result.lines),
                  characters: numbers.format(result.characters),
                })}
              </p>
            </div>
          )}

          {result && result.mode !== 'validate' && result.output !== null && (
            <>
              <div className="kit-field">
                <label className="field-label" htmlFor="json-output">
                  {t('json.outputLabel')}
                </label>
                <textarea
                  id="json-output"
                  className="field-textarea kit-textarea kit-output"
                  value={result.output}
                  readOnly
                  dir="ltr"
                  spellCheck={false}
                />
              </div>
              {statsText && <p className="kit-result-meta">{statsText}</p>}
              <div className="kit-copy-row">
                <button
                  type="button"
                  className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('json.copied') : t('json.copy')}
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleDownload}>
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t('json.download')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('json.copyError')}</p>
                </div>
              )}
            </>
          )}

          {!result && !error && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <FileJson size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('json.emptyTitle')}</p>
              <p className="kit-empty-body">{t('json.emptyBody')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('json.notice')}
      </p>
    </section>
  );
}
