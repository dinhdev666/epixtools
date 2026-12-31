import { Check, CircleAlert, Copy, Download, Info, ListOrdered, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import SelectControl from '@/components/ui/SelectControl';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import {
  LINES_DOWNLOAD_FILENAME,
  LINES_MAX_CHARS,
  LINES_SORT_MODES,
  LinesError,
  processLines,
} from '@/lib/lines/lines';
import type { LinesErrorCode, LinesResult, LinesSortMode } from '@/lib/lines/lines';
import '@/styles/tool-kit.css';
import '@/styles/tool-lines.css';

interface LinesStudioProps {
  locale: string;
  messages: Messages;
}

type LineToggle = 'dedupe' | 'removeEmpty' | 'trim' | 'reverse' | 'numbered';
type LineToggles = Record<LineToggle, boolean>;

interface LinesOutcome {
  result: LinesResult | null;
  error: LinesErrorCode | null;
}

const COPY_RESET_MS = 2000;
const TOGGLE_ORDER: readonly LineToggle[] = ['trim', 'removeEmpty', 'dedupe', 'reverse', 'numbered'];
const TOGGLE_LABEL_KEYS: Record<LineToggle, string> = {
  dedupe: 'lines.dedupe',
  removeEmpty: 'lines.removeEmpty',
  trim: 'lines.trim',
  reverse: 'lines.reverse',
  numbered: 'lines.numbered',
};
const SORT_LABEL_KEYS: Record<LinesSortMode, string> = {
  none: 'lines.sortNone',
  asc: 'lines.sortAsc',
  desc: 'lines.sortDesc',
  length: 'lines.sortLength',
};

export default function LinesStudio({ locale, messages }: LinesStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: string, vars?: Record<string, string | number>) =>
      translate(key as TranslationKey, vars);
  }, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [text, setText] = useState('');
  const [sort, setSort] = useState<LinesSortMode>('none');
  const [toggles, setToggles] = useState<LineToggles>({
    dedupe: false,
    removeEmpty: false,
    trim: false,
    reverse: false,
    numbered: false,
  });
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

  function handleText(next: string) {
    resetCopyFeedback();
    setText(next);
  }

  function handleSort(next: LinesSortMode) {
    if (next === sort) return;
    resetCopyFeedback();
    setSort(next);
  }

  function toggleOption(option: LineToggle) {
    resetCopyFeedback();
    setToggles((current) => ({ ...current, [option]: !current[option] }));
  }

  function handleClear() {
    resetCopyFeedback();
    setText('');
    setSort('none');
    setToggles({ dedupe: false, removeEmpty: false, trim: false, reverse: false, numbered: false });
  }

  const outcome = useMemo<LinesOutcome>(() => {
    try {
      return {
        result: processLines(text, {
          sort,
          dedupe: toggles.dedupe,
          removeEmpty: toggles.removeEmpty,
          trim: toggles.trim,
          reverse: toggles.reverse,
          numbered: toggles.numbered,
        }),
        error: null,
      };
    } catch (caught) {
      return {
        result: null,
        error: caught instanceof LinesError ? caught.code : 'invalid-sort',
      };
    }
  }, [text, sort, toggles]);

  const result = outcome.result;
  const hasInput = text.length > 0;
  const hasOutput = result !== null && result.text.length > 0;

  async function handleCopy() {
    if (!result || !hasOutput) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(result.text);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  function handleDownload() {
    if (!result || !hasOutput) return;
    const blob = new Blob([result.text], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, LINES_DOWNLOAD_FILENAME);
  }

  function describeError(code: LinesErrorCode): string {
    switch (code) {
      case 'too-large':
        return t('lines.errorTooLarge', { limit: numbers.format(LINES_MAX_CHARS) });
      case 'invalid-sort':
      default:
        return t('lines.errorSort');
    }
  }

  return (
    <section className="studio glass-strong kit-studio lines-studio" aria-label={t('tool.lines.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="lines-input">
              {t('lines.inputLabel')}
            </label>
            <textarea
              id="lines-input"
              className="field-input kit-textarea lines-input"
              rows={10}
              value={text}
              placeholder={t('lines.placeholder')}
              dir="auto"
              spellCheck={false}
              aria-invalid={outcome.error !== null}
              onChange={(event) => handleText(event.currentTarget.value)}
            />
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="lines-sort">
              {t('lines.sortLabel')}
            </label>
            <SelectControl
              id="lines-sort"
              className="kit-select"
              value={sort}
              options={LINES_SORT_MODES.map((mode) => ({
                value: mode,
                label: t(SORT_LABEL_KEYS[mode]),
              }))}
              onChange={(value) => handleSort(value as LinesSortMode)}
            />
          </div>

          <fieldset className="kit-fieldset">
            <legend className="field-label kit-legend">{t('lines.optionsTitle')}</legend>
            <div className="kit-check-grid">
              {TOGGLE_ORDER.map((option) => (
                <label key={option} className="kit-check">
                  <input
                    type="checkbox"
                    checked={toggles[option]}
                    onChange={() => toggleOption(option)}
                  />
                  <span>{t(TOGGLE_LABEL_KEYS[option])}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="kit-actions">
            <button type="button" className="btn btn-secondary" onClick={handleClear}>
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('lines.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <ListOrdered size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('lines.resultTitle')}
          </h2>

          {outcome.error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{describeError(outcome.error)}</p>
            </div>
          )}

          {!outcome.error && !hasInput && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <ListOrdered size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('lines.emptyTitle')}</p>
              <p className="kit-empty-body">{t('lines.emptyBody')}</p>
            </div>
          )}

          {!outcome.error && hasInput && result && (
            <>
              <dl className="lines-stats">
                <div className="lines-stat">
                  <dt className="lines-stat-label">{t('lines.statsLines')}</dt>
                  <dd className="lines-stat-value">{numbers.format(result.stats.lines)}</dd>
                </div>
                <div className="lines-stat">
                  <dt className="lines-stat-label">{t('lines.statsChars')}</dt>
                  <dd className="lines-stat-value">{numbers.format(result.stats.chars)}</dd>
                </div>
              </dl>

              <textarea
                id="lines-output"
                className="field-input kit-textarea kit-output lines-output"
                rows={10}
                readOnly
                value={result.text}
                aria-label={t('lines.resultTitle')}
                dir="auto"
                spellCheck={false}
              />

              {result.lines.length === 0 && (
                <p className="kit-hint">{t('lines.emptyResult')}</p>
              )}

              <div className="kit-copy-row">
                <button
                  type="button"
                  className={'btn btn-primary' + (copied ? ' is-copied' : '')}
                  disabled={!hasOutput}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('lines.copied') : t('lines.copy')}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={!hasOutput}
                  onClick={handleDownload}
                >
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t('lines.download')}
                </button>
              </div>

              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('lines.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('lines.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('lines.notice')}
      </p>
    </section>
  );
}
