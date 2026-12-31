import { Check, CircleAlert, Copy, Hash, Info, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  SLUG_MAX_INPUT,
  SLUG_MAX_LENGTH,
  SLUG_MIN_LENGTH,
  SLUG_SEPARATORS,
  SlugError,
  slugify,
} from '@/lib/slug/slug';
import type { SlugErrorCode, SlugSeparator } from '@/lib/slug/slug';
import '@/styles/tool-kit.css';
import '@/styles/tool-slug.css';

interface SlugStudioProps {
  locale: string;
  messages: Messages;
}

interface SlugOutcome {
  value: string;
  error: SlugErrorCode | null;
}

const COPY_RESET_MS = 2000;

export default function SlugStudio({ locale, messages }: SlugStudioProps) {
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
  const [separator, setSeparator] = useState<SlugSeparator>('-');
  const [lowercase, setLowercase] = useState(true);
  const [maxLengthInput, setMaxLengthInput] = useState('');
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

  function handleSeparator(next: SlugSeparator) {
    if (next === separator) return;
    resetCopyFeedback();
    setSeparator(next);
  }

  function handleLowercase(next: boolean) {
    resetCopyFeedback();
    setLowercase(next);
  }

  function handleMaxLength(next: string) {
    resetCopyFeedback();
    setMaxLengthInput(next);
  }

  function handleClear() {
    resetCopyFeedback();
    setText('');
    setSeparator('-');
    setLowercase(true);
    setMaxLengthInput('');
  }

  const outcome = useMemo<SlugOutcome>(() => {
    const trimmedMax = maxLengthInput.trim();
    const maxLength = trimmedMax === '' ? null : Number(trimmedMax);
    try {
      return { value: slugify(text, { separator, lowercase, maxLength }), error: null };
    } catch (caught) {
      return {
        value: '',
        error: caught instanceof SlugError ? caught.code : 'invalid-max-length',
      };
    }
  }, [text, separator, lowercase, maxLengthInput]);

  const hasText = text.length > 0;
  const hasOutput = outcome.error === null && outcome.value.length > 0;

  async function handleCopy() {
    if (!hasOutput) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(outcome.value);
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

  function describeError(code: SlugErrorCode): string {
    switch (code) {
      case 'too-large':
        return t('slug.errorTooLarge', { limit: numbers.format(SLUG_MAX_INPUT) });
      case 'invalid-separator':
        return t('slug.errorSeparator');
      case 'invalid-max-length':
      default:
        return t('slug.errorMaxLength', {
          min: numbers.format(SLUG_MIN_LENGTH),
          max: numbers.format(SLUG_MAX_LENGTH),
        });
    }
  }

  return (
    <section className="studio glass-strong kit-studio slug-studio" aria-label={t('tool.slug.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="slug-input">
              {t('slug.inputLabel')}
            </label>
            <textarea
              id="slug-input"
              className="field-input kit-textarea slug-input"
              rows={5}
              value={text}
              placeholder={t('slug.placeholder')}
              dir="auto"
              spellCheck={false}
              aria-invalid={outcome.error !== null}
              onChange={(event) => handleText(event.currentTarget.value)}
            />
          </div>

          <div className="kit-switch">
            <span id="slug-separator-label" className="field-label kit-switch-label">
              {t('slug.separatorLabel')}
            </span>
            <div
              className="segmented segmented-fill slug-separator"
              role="group"
              aria-labelledby="slug-separator-label"
            >
              {SLUG_SEPARATORS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="segmented-option"
                  aria-pressed={separator === value}
                  onClick={() => handleSeparator(value)}
                >
                  {t(value === '-' ? 'slug.separatorHyphen' : 'slug.separatorUnderscore')}
                </button>
              ))}
            </div>
          </div>

          <label className="kit-check slug-lowercase">
            <input
              type="checkbox"
              checked={lowercase}
              onChange={(event) => handleLowercase(event.currentTarget.checked)}
            />
            <span>{t('slug.lowercaseLabel')}</span>
          </label>

          <div className="kit-field">
            <label className="field-label" htmlFor="slug-max">
              {t('slug.maxLengthLabel')}
            </label>
            <input
              id="slug-max"
              type="text"
              inputMode="numeric"
              className="field-input slug-max"
              value={maxLengthInput}
              placeholder={t('slug.maxLengthPlaceholder')}
              autoComplete="off"
              aria-invalid={outcome.error === 'invalid-max-length'}
              aria-describedby="slug-max-hint"
              onChange={(event) => handleMaxLength(event.currentTarget.value)}
            />
            <p id="slug-max-hint" className="kit-hint slug-max-hint">
              {t('slug.maxLengthHint')}
            </p>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={text.length === 0 && maxLengthInput.length === 0 && separator === '-' && lowercase}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('slug.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Hash size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('slug.resultTitle')}
          </h2>

          {outcome.error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{describeError(outcome.error)}</p>
            </div>
          )}

          {!outcome.error && !hasText && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Hash size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('slug.emptyTitle')}</p>
              <p className="kit-empty-body">{t('slug.emptyBody')}</p>
            </div>
          )}

          {!outcome.error && hasText && (
            <>
              <textarea
                id="slug-output"
                className="field-input kit-textarea kit-output slug-output"
                rows={4}
                readOnly
                value={outcome.value}
                aria-label={t('slug.resultTitle')}
                dir="ltr"
                spellCheck={false}
              />
              {!hasOutput && <p className="kit-hint">{t('slug.noOutput')}</p>}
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
                  {copied ? t('slug.copied') : t('slug.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('slug.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('slug.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('slug.notice')}
      </p>
    </section>
  );
}
