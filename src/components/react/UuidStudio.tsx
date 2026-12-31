import { BadgeCheck, Check, CircleAlert, Copy, Download, Info, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { downloadBlob } from '@/lib/download';
import {
  MAX_UUID_COUNT,
  MIN_UUID_COUNT,
  UuidError,
  generateUuidList,
} from '@/lib/uuid/uuid';
import type { UuidVersion } from '@/lib/uuid/uuid';
import '@/styles/tool-kit.css';

interface UuidStudioProps {
  locale: string;
  messages: Messages;
}

const COPY_RESET_MS = 2000;
const DEFAULT_COUNT = 10;

export default function UuidStudio({ locale, messages }: UuidStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [version, setVersion] = useState<UuidVersion>(4);
  const [count, setCount] = useState(DEFAULT_COUNT);
  const [uppercase, setUppercase] = useState(false);
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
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
    setList(null);
    setError(null);
  }

  function handleVersion(next: UuidVersion) {
    if (next === version) return;
    clearOutcome();
    setVersion(next);
  }

  function handleCount(next: number) {
    if (!Number.isFinite(next)) return;
    clearOutcome();
    setCount(next);
  }

  function handleUppercase() {
    clearOutcome();
    setUppercase((previous) => !previous);
  }

  function handleGenerate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    try {
      const values = generateUuidList({ version, count, uppercase });
      setList(values);
      setError(null);
    } catch (caught) {
      setList(null);
      if (caught instanceof UuidError) {
        if (caught.code === 'count') setError('uuid.errorCount');
        else if (caught.code === 'rng') setError('uuid.errorRng');
        else setError('uuid.errorGeneric');
      } else {
        setError('uuid.errorGeneric');
      }
    }
  }

  async function handleCopy() {
    if (!list) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(list.join('\n'));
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
    if (!list) return;
    const blob = new Blob([`${list.join('\n')}\n`], { type: 'text/plain;charset=utf-8' });
    downloadBlob(blob, `uuid-v${version}.txt`);
  }

  const summary = list
    ? t('uuid.summary', { count: numbers.format(list.length), version: `v${version}` })
    : null;
  const statusText = copied ? t('uuid.copied') : (summary ?? '');

  return (
    <section className="studio glass-strong kit-studio uuid-studio" aria-label={t('tool.uuid.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleGenerate} noValidate>
          <div className="kit-switch">
            <span id="uuid-version-label" className="field-label kit-switch-label">
              {t('uuid.versionLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="uuid-version-label"
            >
              {([4, 7] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={version === option}
                  onClick={() => handleVersion(option)}
                >
                  {t(option === 4 ? 'uuid.versionV4' : 'uuid.versionV7')}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">
              {t(version === 4 ? 'uuid.versionHintV4' : 'uuid.versionHintV7')}
            </p>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="uuid-count">
              {t('uuid.countLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="uuid-count"
                className="kit-range"
                type="range"
                min={MIN_UUID_COUNT}
                max={MAX_UUID_COUNT}
                step={1}
                value={count}
                aria-valuetext={t('uuid.countValue', { count: numbers.format(count) })}
                onChange={(event) => handleCount(Number(event.currentTarget.value))}
              />
              <span className="kit-range-value">
                {t('uuid.countValue', { count: numbers.format(count) })}
              </span>
            </div>
          </div>

          <label className="kit-check">
            <input type="checkbox" checked={uppercase} onChange={handleUppercase} />
            <span>{t('uuid.uppercase')}</span>
          </label>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          <button type="submit" className="btn btn-primary kit-action">
            {list ? (
              <RefreshCw size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <BadgeCheck size={17} strokeWidth={2} aria-hidden="true" />
            )}
            {list ? t('uuid.regenerate') : t('uuid.generate')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <BadgeCheck size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('uuid.resultLabel')}
          </h2>
          {list ? (
            <>
              <textarea
                id="uuid-output"
                className="field-textarea kit-textarea kit-output uuid-output"
                value={list.join('\n')}
                readOnly
                dir="ltr"
                spellCheck={false}
                aria-label={t('uuid.resultLabel')}
              />
              {summary && <p className="kit-result-meta">{summary}</p>}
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
                  {copied ? t('uuid.copied') : t('uuid.copy')}
                </button>
                <button type="button" className="btn btn-secondary" onClick={handleDownload}>
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t('uuid.download')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('uuid.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <BadgeCheck size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('uuid.emptyTitle')}</p>
                <p className="kit-empty-body">{t('uuid.emptyBody')}</p>
              </div>
            )
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('uuid.notice')}
      </p>
    </section>
  );
}
