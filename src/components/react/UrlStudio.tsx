import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CircleAlert,
  Copy,
  Info,
  Link2,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { UrlError, decodeUrl, encodeUrl } from '@/lib/url/url';
import type { UrlMode } from '@/lib/url/url';
import '@/styles/tool-kit.css';
import '@/styles/tool-text-extra.css';

interface UrlStudioProps {
  locale: string;
  messages: Messages;
}

type UrlAction = 'encode' | 'decode';

const COPY_RESET_MS = 2000;
const URL_MODES: ReadonlyArray<{ value: UrlMode; key: TranslationKey }> = [
  { value: 'component', key: 'url.modeComponent' },
  { value: 'full', key: 'url.modeFull' },
];

function errorKeyFor(caught: unknown): TranslationKey {
  if (caught instanceof UrlError) {
    return caught.code === 'too-large' ? 'url.errorTooLarge' : 'url.errorInvalid';
  }
  return 'common.errorGeneric';
}

export default function UrlStudio({ messages }: UrlStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<UrlMode>('component');
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [working, setWorking] = useState(false);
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

  function handleMode(next: UrlMode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function handleAction(action: UrlAction) {
    if (input.length === 0 || working) return;
    resetCopyFeedback();
    setWorking(true);
    try {
      const next = action === 'encode' ? encodeUrl(input, mode) : decodeUrl(input, mode);
      setResult(next);
      setError(null);
    } catch (caught) {
      setResult(null);
      setError(errorKeyFor(caught));
    } finally {
      setWorking(false);
    }
  }

  function handleSwap() {
    if (result === null) return;
    clearOutcome();
    setInput(result);
  }

  function handleClear() {
    clearOutcome();
    setInput('');
  }

  async function handleCopy() {
    if (result === null) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(result);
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

  const actionsDisabled = input.length === 0 || working;

  return (
    <section className="studio glass-strong kit-studio url-studio" aria-label={t('tool.url.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="url-input">
              {t('url.inputLabel')}
            </label>
            <textarea
              id="url-input"
              className="field-input kit-textarea url-textarea"
              rows={8}
              value={input}
              placeholder={t('url.placeholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
          </div>

          <div className="kit-switch">
            <span id="url-mode-label" className="field-label kit-switch-label">
              {t('url.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="url-mode-label"
            >
              {URL_MODES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option.value}
                  onClick={() => handleMode(option.value)}
                >
                  {t(option.key)}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">{t('url.modeHint')}</p>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-primary"
              disabled={actionsDisabled}
              onClick={() => handleAction('encode')}
            >
              <ArrowRight size={17} strokeWidth={2} aria-hidden="true" />
              {t('url.actionEncode')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={actionsDisabled}
              onClick={() => handleAction('decode')}
            >
              <ArrowLeft size={17} strokeWidth={2} aria-hidden="true" />
              {t('url.actionDecode')}
            </button>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={result === null}
              onClick={handleSwap}
            >
              <ArrowRightLeft size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('url.swap')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={input.length === 0 && result === null}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('common.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Link2 size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('url.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          {result !== null && (
            <>
              <textarea
                id="url-result"
                className="field-input kit-textarea kit-output url-output"
                rows={8}
                readOnly
                value={result}
                aria-label={t('url.resultLabel')}
                dir="ltr"
                spellCheck={false}
              />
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
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('common.copyError')}</p>
                </div>
              )}
            </>
          )}

          {error === null && result === null && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Link2 size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('url.emptyTitle')}</p>
              <p className="kit-empty-body">{t('url.emptyBody')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('common.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('url.notice')}
      </p>
    </section>
  );
}
