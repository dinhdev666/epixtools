import { Binary, Check, CircleAlert, Copy, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { BaseError, MAX_BASE, MIN_BASE, convertBase } from '@/lib/base/base';
import type { BaseConversion } from '@/lib/base/base';
import SelectControl from '@/components/ui/SelectControl';
import '@/styles/tool-kit.css';
import '@/styles/tool-base.css';

interface BaseStudioProps {
  locale: string;
  messages: Messages;
}

type StudioKey = TranslationKey | `base.${string}` | `tool.base.${string}`;
type OutputKey = 'binary' | 'octal' | 'decimal' | 'hex';

const COPY_RESET_MS = 2000;
const BASE_VALUES = Array.from(
  { length: MAX_BASE - MIN_BASE + 1 },
  (_, index) => MIN_BASE + index,
);
const OUTPUTS: ReadonlyArray<{ key: OutputKey; labelKey: StudioKey }> = [
  { key: 'binary', labelKey: 'base.outputBinary' },
  { key: 'octal', labelKey: 'base.outputOctal' },
  { key: 'decimal', labelKey: 'base.outputDecimal' },
  { key: 'hex', labelKey: 'base.outputHexadecimal' },
];

function baseErrorKey(caught: unknown): StudioKey {
  if (caught instanceof BaseError) {
    if (caught.code === 'base') return 'base.errorBase';
    if (caught.code === 'empty') return 'base.errorEmpty';
    if (caught.code === 'digits') return 'base.errorDigits';
    if (caught.code === 'too-large') return 'base.errorTooLarge';
  }
  return 'base.errorGeneric';
}

export default function BaseStudio({ messages }: BaseStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages) as (key: string, vars?: TranslationVars) => string;
    return (key: StudioKey, vars?: TranslationVars) => translate(key, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [input, setInput] = useState('255');
  const [fromBase, setFromBase] = useState(10);
  const [copiedKey, setCopiedKey] = useState<OutputKey | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const outcome = useMemo<{ conversion: BaseConversion | null; error: StudioKey | null }>(() => {
    try {
      return { conversion: convertBase(input, fromBase), error: null };
    } catch (caught) {
      return { conversion: null, error: baseErrorKey(caught) };
    }
  }, [input, fromBase]);

  const baseOptions = useMemo(
    () =>
      BASE_VALUES.map((base) => {
        let label: string;
        if (base === 2) label = t('base.baseBinary');
        else if (base === 8) label = t('base.baseOctal');
        else if (base === 10) label = t('base.baseDecimal');
        else if (base === 16) label = t('base.baseHexadecimal');
        else label = t('base.baseOther', { base });
        return { value: String(base), label };
      }),
    [t],
  );

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function handleBase(next: string) {
    const parsed = Number.parseInt(next, 10);
    if (!Number.isInteger(parsed) || parsed === fromBase) return;
    resetCopyFeedback();
    setFromBase(parsed);
  }

  function handleInput(next: string) {
    resetCopyFeedback();
    setInput(next);
  }

  async function handleCopy(key: OutputKey, value: string) {
    if (value.length === 0) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(value);
    if (seq !== copySeqRef.current) return;
    setCopiedKey(ok ? key : null);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopiedKey(null);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const conversion = outcome.conversion;
  const errorKey = outcome.error;
  const copiedLabelKey = copiedKey
    ? (OUTPUTS.find((output) => output.key === copiedKey)?.labelKey ?? 'base.outputDecimal')
    : null;

  return (
    <section className="studio glass-strong kit-studio base-studio" aria-label={t('tool.base.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <span id="base-from-label" className="field-label">
              {t('base.inputBaseLabel')}
            </span>
            <SelectControl
              id="base-from"
              value={String(fromBase)}
              options={baseOptions}
              onChange={handleBase}
              labelledBy="base-from-label"
            />
            <p className="field-hint kit-hint">{t('base.inputBaseHint')}</p>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="base-input">
              {t('base.inputLabel')}
            </label>
            <input
              id="base-input"
              className="field-input base-input"
              type="text"
              inputMode="text"
              value={input}
              placeholder={t('base.inputPlaceholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={errorKey !== null}
              aria-describedby="base-input-hint"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
            <p id="base-input-hint" className="field-hint kit-hint">
              {t('base.inputHint')}
            </p>
          </div>

          {conversion && (
            <p className="field-hint kit-hint base-source-hint">
              {t('base.normalizedInput', { value: conversion.normalizedInput })}
            </p>
          )}
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Binary size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('base.resultTitle')}
          </h2>

          {errorKey !== null ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : conversion ? (
            <div className="base-outputs">
              {OUTPUTS.map(({ key, labelKey }) => {
                const label = t(labelKey);
                const value = conversion[key];
                const copied = copiedKey === key;
                return (
                  <div key={key} className="base-output-row">
                    <div className="base-output-head">
                      <span className="base-output-label">{label}</span>
                      <button
                        type="button"
                        className={`btn btn-secondary btn-sm base-copy${copied ? ' is-copied' : ''}`}
                        aria-label={t('base.copyValue', { label })}
                        onClick={() => void handleCopy(key, value)}
                      >
                        {copied ? (
                          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                        ) : (
                          <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                        )}
                        {copied ? t('base.copied') : t('base.copy')}
                      </button>
                    </div>
                    <output className="base-output-value" dir="ltr">
                      {value}
                    </output>
                  </div>
                );
              })}
            </div>
          ) : null}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('base.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copiedLabelKey ? t('base.copiedValue', { label: t(copiedLabelKey) }) : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('base.notice')}
      </p>
    </section>
  );
}
