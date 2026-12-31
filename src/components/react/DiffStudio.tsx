import {
  ArrowRightLeft,
  Check,
  CircleAlert,
  Copy,
  Download,
  GitCompareArrows,
  Info,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import {
  DiffError,
  MAX_DIFF_CHARS,
  MAX_DIFF_TOKENS,
  buildDiffReport,
  diffText,
  mergeDiffOps,
} from '@/lib/diff/diff';
import type { DiffMode, DiffResult } from '@/lib/diff/diff';
import '@/styles/tool-kit.css';

interface DiffStudioProps {
  locale: string;
  messages: Messages;
}

const COPY_RESET_MS = 2000;

export default function DiffStudio({ locale, messages }: DiffStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [before, setBefore] = useState('');
  const [after, setAfter] = useState('');
  const [mode, setMode] = useState<DiffMode>('line');
  const [result, setResult] = useState<DiffResult | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  function handleBefore(next: string) {
    clearOutcome();
    setBefore(next);
  }

  function handleAfter(next: string) {
    clearOutcome();
    setAfter(next);
  }

  function handleMode(next: DiffMode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function handleSwap() {
    clearOutcome();
    setBefore(after);
    setAfter(before);
  }

  function handleClear() {
    clearOutcome();
    setBefore('');
    setAfter('');
  }

  function handleCompare(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    try {
      setResult(diffText(before, after, mode));
      setError(null);
    } catch (caught) {
      setResult(null);
      if (caught instanceof DiffError) {
        setError(
          caught.code === 'too-large'
            ? t('diff.errorTooLarge', { limit: numbers.format(MAX_DIFF_CHARS) })
            : t('diff.errorTooMany', { limit: numbers.format(MAX_DIFF_TOKENS) }),
        );
      } else {
        setError(t('diff.errorGeneric'));
      }
    }
  }

  const report = result ? buildDiffReport(result, mode) : '';
  const identical =
    result !== null && result.stats.insertions === 0 && result.stats.deletions === 0;
  const wordSegments = result && mode === 'word' ? mergeDiffOps(result.ops) : [];

  async function handleCopy() {
    if (!report) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(report);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    copyTimerRef.current = window.setTimeout(() => {
      if (copySeqRef.current !== seq) return;
      setCopied(false);
      copyTimerRef.current = null;
    }, COPY_RESET_MS);
  }

  function handleDownload() {
    if (!report) return;
    const blob = new Blob([`${report}\n`], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, 'diff-report.txt');
  }

  return (
    <section className="studio glass-strong kit-studio diff-studio" aria-label={t('tool.diff.name')}>
      <div className="kit-layout is-wide-controls">
        <form className="kit-controls glass-inset" onSubmit={handleCompare} noValidate>
          <div className="diff-input-grid">
            <div className="kit-field">
              <label className="field-label" htmlFor="diff-before">
                {t('diff.beforeLabel')}
              </label>
              <textarea
                id="diff-before"
                className="field-textarea kit-textarea diff-textarea"
                value={before}
                placeholder={t('diff.beforePlaceholder')}
                spellCheck={false}
                onChange={(event) => handleBefore(event.currentTarget.value)}
              />
            </div>
            <div className="kit-field">
              <label className="field-label" htmlFor="diff-after">
                {t('diff.afterLabel')}
              </label>
              <textarea
                id="diff-after"
                className="field-textarea kit-textarea diff-textarea"
                value={after}
                placeholder={t('diff.afterPlaceholder')}
                spellCheck={false}
                onChange={(event) => handleAfter(event.currentTarget.value)}
              />
            </div>
          </div>

          <div className="kit-switch">
            <span id="diff-mode-label" className="field-label kit-switch-label">
              {t('diff.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="diff-mode-label"
            >
              {(['line', 'word'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => handleMode(option)}
                >
                  {t(option === 'line' ? 'diff.modeLines' : 'diff.modeWords')}
                </button>
              ))}
            </div>
          </div>

          <div className="diff-control-actions">
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleSwap}>
              <ArrowRightLeft size={15} strokeWidth={1.9} aria-hidden="true" />
              {t('diff.swap')}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={handleClear}>
              <Trash2 size={15} strokeWidth={1.9} aria-hidden="true" />
              {t('diff.clear')}
            </button>
          </div>

          <button type="submit" className="btn btn-primary kit-action">
            <GitCompareArrows size={17} strokeWidth={2} aria-hidden="true" />
            {t('diff.action')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <GitCompareArrows size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('diff.resultTitle')}
          </h2>
          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}
          {result ? (
            <>
              <div className="diff-stats">
                <span className="diff-stat is-added">
                  + {t('diff.addedCount', { count: numbers.format(result.stats.insertions) })}
                </span>
                <span className="diff-stat is-removed">
                  − {t('diff.removedCount', { count: numbers.format(result.stats.deletions) })}
                </span>
                <span className="diff-stat is-unchanged">
                  = {t('diff.unchangedCount', { count: numbers.format(result.stats.unchanged) })}
                </span>
              </div>
              {identical ? (
                <div className="kit-valid-card diff-identical">
                  <span className="kit-valid-icon" aria-hidden="true">
                    <Check size={22} strokeWidth={2.2} />
                  </span>
                  <p className="kit-valid-title">{t('diff.identicalTitle')}</p>
                  <p className="kit-valid-body">{t('diff.identicalBody')}</p>
                </div>
              ) : (
                <>
                  <div className="diff-legend" aria-hidden="true">
                    <span className="diff-legend-item is-added">
                      <span className="diff-legend-dot" />
                      {t('diff.legendAdded')}
                    </span>
                    <span className="diff-legend-item is-removed">
                      <span className="diff-legend-dot" />
                      {t('diff.legendRemoved')}
                    </span>
                  </div>
                  {mode === 'line' ? (
                    <div className="diff-lines" role="list" aria-label={t('diff.resultTitle')}>
                      {result.ops.map((op, index) => (
                        <div
                          key={`${index}-${op.type}`}
                          className={`diff-line is-${op.type}`}
                          role="listitem"
                        >
                          <span className="diff-marker" aria-hidden="true">
                            {op.type === 'insert' ? '+' : op.type === 'delete' ? '−' : ' '}
                          </span>
                          {op.type === 'insert' ? (
                            <ins>{op.value || '\u00a0'}</ins>
                          ) : op.type === 'delete' ? (
                            <del>{op.value || '\u00a0'}</del>
                          ) : (
                            <span>{op.value || '\u00a0'}</span>
                          )}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="diff-inline">
                      {wordSegments.map((segment, index) =>
                        segment.type === 'insert' ? (
                          <ins key={index}>{segment.value}</ins>
                        ) : segment.type === 'delete' ? (
                          <del key={index}>{segment.value}</del>
                        ) : (
                          <span key={index}>{segment.value}</span>
                        ),
                      )}
                    </p>
                  )}
                </>
              )}
              {!identical && (
                <div className="kit-copy-row">
                  <button
                    type="button"
                    className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                    disabled={!report}
                    onClick={() => void handleCopy()}
                  >
                    {copied ? (
                      <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {copied ? t('diff.copied') : t('diff.copy')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={!report}
                    onClick={handleDownload}
                  >
                    <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                    {t('diff.download')}
                  </button>
                </div>
              )}
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('diff.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <GitCompareArrows size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('diff.emptyTitle')}</p>
                <p className="kit-empty-body">{t('diff.emptyBody')}</p>
              </div>
            )
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('diff.copied') : ''}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('diff.notice')}
      </p>
    </section>
  );
}
