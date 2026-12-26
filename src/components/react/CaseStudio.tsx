import { CaseSensitive, Check, CircleAlert, Copy, Info, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { CASE_MAX_CHARS, CASE_MODES, convertCase } from '@/lib/case/case';
import type { CaseMode } from '@/lib/case/case';
import '@/styles/tool-kit.css';
import '@/styles/tool-text-extra.css';

interface CaseStudioProps {
  locale: string;
  messages: Messages;
}

const COPY_RESET_MS = 2000;
const CASE_MODE_KEYS: Record<CaseMode, TranslationKey> = {
  upper: 'case.modeUpper',
  lower: 'case.modeLower',
  title: 'case.modeTitle',
  sentence: 'case.modeSentence',
  camel: 'case.modeCamel',
  pascal: 'case.modePascal',
  snake: 'case.modeSnake',
  kebab: 'case.modeKebab',
};

export default function CaseStudio({ messages }: CaseStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [input, setInput] = useState('');
  const [mode, setMode] = useState<CaseMode>('upper');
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

  function handleInput(next: string) {
    resetCopyFeedback();
    setInput(next);
  }

  function handleMode(next: CaseMode) {
    if (next === mode) return;
    resetCopyFeedback();
    setMode(next);
  }

  function handleClear() {
    resetCopyFeedback();
    setInput('');
  }

  const tooLarge = input.length > CASE_MAX_CHARS;
  const hasInput = input.length > 0;
  const result = useMemo(
    () => (hasInput && !tooLarge ? convertCase(input, mode) : ''),
    [hasInput, input, mode, tooLarge],
  );

  async function handleCopy() {
    if (!hasInput || tooLarge) return;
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

  return (
    <section className="studio glass-strong kit-studio case-studio" aria-label={t('tool.case.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="case-input">
              {t('case.inputLabel')}
            </label>
            <textarea
              id="case-input"
              className="field-input kit-textarea case-input"
              rows={8}
              value={input}
              placeholder={t('case.placeholder')}
              dir="auto"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={tooLarge}
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
          </div>

          <div className="kit-switch">
            <span id="case-mode-label" className="field-label kit-switch-label">
              {t('case.modeLabel')}
            </span>
            <div
              className="case-mode-grid"
              role="group"
              aria-labelledby="case-mode-label"
            >
              {CASE_MODES.map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option case-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => handleMode(option)}
                >
                  {t(CASE_MODE_KEYS[option])}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasInput}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('common.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <CaseSensitive size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('case.resultTitle')}
          </h2>

          {tooLarge && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('case.errorTooLarge')}</p>
            </div>
          )}

          {!tooLarge && !hasInput && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <CaseSensitive size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('case.emptyTitle')}</p>
              <p className="kit-empty-body">{t('case.emptyBody')}</p>
            </div>
          )}

          {!tooLarge && hasInput && (
            <>
              <textarea
                id="case-result"
                className="field-input kit-textarea kit-output case-output"
                rows={8}
                readOnly
                value={result}
                aria-label={t('case.resultTitle')}
                dir="auto"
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

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('common.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('case.notice')}
      </p>
    </section>
  );
}
