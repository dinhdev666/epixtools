import {
  ArrowRightLeft,
  Check,
  CircleAlert,
  Code2,
  Copy,
  Info,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { EntityError, decodeEntities, encodeEntities } from '@/lib/entity/entity';
import '@/styles/tool-kit.css';
import '@/styles/tool-entity.css';

interface EntityStudioProps {
  locale: string;
  messages: Messages;
}

type EntityMode = 'encode' | 'decode';
type StudioKey = TranslationKey | `entity.${string}` | `tool.entity.${string}`;

const COPY_RESET_MS = 2000;

interface EntityOutcome {
  output: string;
  malformed: number;
  error: StudioKey | null;
}

export default function EntityStudio({ messages }: EntityStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages) as (key: string, vars?: TranslationVars) => string;
    return (key: StudioKey, vars?: TranslationVars) => translate(key, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<EntityMode>('encode');
  const [input, setInput] = useState('');
  const [nonAscii, setNonAscii] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const outcome = useMemo<EntityOutcome>(() => {
    try {
      if (mode === 'encode') {
        return { output: encodeEntities(input, { nonAscii }), malformed: 0, error: null };
      }
      const decoded = decodeEntities(input);
      return { output: decoded.text, malformed: decoded.malformed, error: null };
    } catch (caught) {
      return {
        output: '',
        malformed: 0,
        error:
          caught instanceof EntityError && caught.code === 'too-large'
            ? 'entity.errorTooLarge'
            : 'entity.errorGeneric',
      };
    }
  }, [input, mode, nonAscii]);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function handleMode(next: EntityMode) {
    if (next === mode) return;
    resetCopyFeedback();
    setMode(next);
  }

  function handleInput(next: string) {
    resetCopyFeedback();
    setInput(next);
  }

  function handleNonAscii(next: boolean) {
    resetCopyFeedback();
    setNonAscii(next);
  }

  function handleSwap() {
    if (outcome.error !== null || input.length === 0) return;
    resetCopyFeedback();
    setInput(outcome.output);
    setMode(mode === 'encode' ? 'decode' : 'encode');
  }

  function handleClear() {
    resetCopyFeedback();
    setInput('');
  }

  async function handleCopy() {
    if (outcome.error !== null || outcome.output.length === 0) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(outcome.output);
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

  const hasInput = input.length > 0;
  const errorKey = outcome.error;

  return (
    <section className="studio glass-strong kit-studio entity-studio" aria-label={t('tool.entity.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-switch">
            <span id="entity-mode-label" className="field-label kit-switch-label">
              {t('entity.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="entity-mode-label"
            >
              {(['encode', 'decode'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => handleMode(option)}
                >
                  {t(option === 'encode' ? 'entity.modeEncode' : 'entity.modeDecode')}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">
              {t(mode === 'encode' ? 'entity.modeEncodeHint' : 'entity.modeDecodeHint')}
            </p>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="entity-input">
              {t('entity.inputLabel')}
            </label>
            <textarea
              id="entity-input"
              className="field-input field-textarea kit-textarea entity-textarea"
              rows={8}
              value={input}
              placeholder={t('entity.inputPlaceholder')}
              dir="auto"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-describedby="entity-input-hint"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
            <p id="entity-input-hint" className="field-hint kit-hint">
              {t(mode === 'encode' ? 'entity.inputEncodeHint' : 'entity.inputDecodeHint')}
            </p>
          </div>

          {mode === 'encode' && (
            <label className="checkbox-label entity-option">
              <input
                type="checkbox"
                checked={nonAscii}
                onChange={(event) => handleNonAscii(event.currentTarget.checked)}
              />
              <span>{t('entity.nonAsciiLabel')}</span>
            </label>
          )}

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasInput || errorKey !== null}
              onClick={handleSwap}
            >
              <ArrowRightLeft size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('entity.swap')}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasInput}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('entity.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Code2 size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('entity.resultTitle')}
          </h2>

          {errorKey !== null ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : !hasInput ? (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Code2 size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('entity.emptyTitle')}</p>
              <p className="kit-empty-body">{t('entity.emptyBody')}</p>
            </div>
          ) : (
            <>
              <textarea
                id="entity-output"
                className="field-input field-textarea kit-textarea kit-output entity-output"
                rows={8}
                readOnly
                value={outcome.output}
                aria-label={t('entity.resultLabel')}
                dir={mode === 'encode' ? 'ltr' : 'auto'}
                spellCheck={false}
              />
              {outcome.malformed > 0 && (
                <p className="notice notice-warning entity-malformed">
                  {t('entity.malformedNotice', { count: outcome.malformed })}
                </p>
              )}
              <div className="kit-copy-row">
                <button
                  type="button"
                  className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                  disabled={outcome.output.length === 0}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('entity.copied') : t('entity.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('entity.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('entity.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('entity.notice')}
      </p>
    </section>
  );
}
