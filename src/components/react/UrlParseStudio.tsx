import { Check, CircleAlert, Copy, Info, Link2, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  URLPARSE_MAX_CHARS,
  URLPARSE_SCHEMES,
  UrlParseError,
  buildUrl,
  parseUrl,
} from '@/lib/urlparse/urlparse';
import type { ParsedUrl, QueryParam, UrlParseErrorCode } from '@/lib/urlparse/urlparse';
import '@/styles/tool-kit.css';
import '@/styles/tool-urlparse.css';

interface UrlParseStudioProps {
  locale: string;
  messages: Messages;
}

interface ParseState {
  parsed: ParsedUrl | null;
  error: UrlParseErrorCode | null;
}

const COPY_RESET_MS = 2000;
const EMPTY_STATE: ParseState = { parsed: null, error: null };

function parseSafely(raw: string): ParseState {
  if (raw.trim().length === 0) return EMPTY_STATE;
  try {
    return { parsed: parseUrl(raw), error: null };
  } catch (caught) {
    return {
      parsed: null,
      error: caught instanceof UrlParseError ? caught.code : 'invalid-url',
    };
  }
}

export default function UrlParseStudio({ locale, messages }: UrlParseStudioProps) {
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

  const [input, setInput] = useState('');
  const [state, setState] = useState<ParseState>(EMPTY_STATE);
  const [params, setParams] = useState<QueryParam[]>([]);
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
    const nextState = parseSafely(next);
    setState(nextState);
    setParams(nextState.parsed ? nextState.parsed.params.map((param) => ({ ...param })) : []);
  }

  function handleParamChange(index: number, field: 'key' | 'value', value: string) {
    resetCopyFeedback();
    setParams((current) =>
      current.map((param, paramIndex) => {
        if (paramIndex !== index) return param;
        return field === 'key' ? { ...param, key: value } : { ...param, value };
      }),
    );
  }

  function handleAddParam() {
    resetCopyFeedback();
    setParams((current) => [...current, { key: '', value: '' }]);
  }

  function handleRemoveParam(index: number) {
    resetCopyFeedback();
    setParams((current) => current.filter((_, paramIndex) => paramIndex !== index));
  }

  function handleClear() {
    resetCopyFeedback();
    setInput('');
    setState(EMPTY_STATE);
    setParams([]);
  }

  const finalUrl = useMemo(
    () => (state.parsed ? buildUrl(state.parsed, params) : ''),
    [state.parsed, params],
  );

  async function handleCopy() {
    if (finalUrl.length === 0) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(finalUrl);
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

  function describeError(code: UrlParseErrorCode): string {
    switch (code) {
      case 'empty':
        return t('urlparse.errorEmpty');
      case 'too-long':
        return t('urlparse.errorTooLong', { limit: numbers.format(URLPARSE_MAX_CHARS) });
      case 'missing-scheme':
        return t('urlparse.errorMissingScheme');
      case 'unsupported-scheme':
        return t('urlparse.errorUnsupportedScheme', { schemes: URLPARSE_SCHEMES.join(', ') });
      case 'missing-host':
        return t('urlparse.errorMissingHost');
      case 'invalid-url':
      default:
        return t('urlparse.errorInvalidUrl');
    }
  }

  const parsed = state.parsed;
  const emptyValue = t('urlparse.emptyValue');

  return (
    <section
      className="studio glass-strong kit-studio urlparse-studio"
      aria-label={t('tool.urlparse.name')}
    >
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="urlparse-input">
              {t('urlparse.urlLabel')}
            </label>
            <input
              id="urlparse-input"
              type="text"
              className="field-input urlparse-input"
              value={input}
              placeholder={t('urlparse.placeholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={state.error !== null}
              aria-describedby="urlparse-hint"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
            <p id="urlparse-hint" className="kit-hint urlparse-hint">
              {t('urlparse.hint')}
            </p>
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={input.length === 0}
              onClick={handleClear}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('urlparse.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Link2 size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('urlparse.resultTitle')}
          </h2>

          {state.error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{describeError(state.error)}</p>
            </div>
          )}

          {!state.error && !parsed && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Link2 size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('urlparse.emptyTitle')}</p>
              <p className="kit-empty-body">{t('urlparse.emptyBody')}</p>
            </div>
          )}

          {!state.error && parsed && (
            <>
              <dl className="kit-meta-list urlparse-meta">
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('urlparse.protocolLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {parsed.protocol}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('urlparse.hostLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {parsed.host || emptyValue}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('urlparse.portLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {parsed.port || emptyValue}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('urlparse.pathnameLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {parsed.pathname || emptyValue}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('urlparse.hashLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {parsed.hash || emptyValue}
                  </dd>
                </div>
              </dl>

              <div className="urlparse-section">
                <h3 className="kit-section-title">{t('urlparse.queryTitle')}</h3>
                {params.length === 0 ? (
                  <p className="kit-hint">{t('urlparse.paramsEmpty')}</p>
                ) : (
                  <div className="urlparse-params">
                    {params.map((param, index) => (
                      <div key={index} className="urlparse-param">
                        <input
                          type="text"
                          className="field-input urlparse-param-key"
                          value={param.key}
                          placeholder={t('urlparse.paramKeyPlaceholder')}
                          aria-label={t('urlparse.paramKeyLabel', { index: index + 1 })}
                          dir="ltr"
                          spellCheck={false}
                          autoCapitalize="off"
                          autoComplete="off"
                          onChange={(event) =>
                            handleParamChange(index, 'key', event.currentTarget.value)
                          }
                        />
                        <input
                          type="text"
                          className="field-input urlparse-param-value"
                          value={param.value}
                          placeholder={t('urlparse.paramValuePlaceholder')}
                          aria-label={t('urlparse.paramValueLabel', { index: index + 1 })}
                          dir="auto"
                          spellCheck={false}
                          autoCapitalize="off"
                          autoComplete="off"
                          onChange={(event) =>
                            handleParamChange(index, 'value', event.currentTarget.value)
                          }
                        />
                        <button
                          type="button"
                          className="btn btn-secondary urlparse-remove"
                          aria-label={t('urlparse.removeParam', { index: index + 1 })}
                          onClick={() => handleRemoveParam(index)}
                        >
                          <X size={16} strokeWidth={2} aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm urlparse-add"
                  onClick={handleAddParam}
                >
                  <Plus size={15} strokeWidth={2} aria-hidden="true" />
                  {t('urlparse.addParam')}
                </button>
              </div>

              <div className="kit-field">
                <label className="field-label" htmlFor="urlparse-output">
                  {t('urlparse.finalUrlLabel')}
                </label>
                <textarea
                  id="urlparse-output"
                  className="field-input kit-textarea kit-output urlparse-output"
                  rows={3}
                  readOnly
                  value={finalUrl}
                  dir="ltr"
                  spellCheck={false}
                />
              </div>

              <div className="kit-copy-row">
                <button
                  type="button"
                  className={'btn btn-primary' + (copied ? ' is-copied' : '')}
                  disabled={finalUrl.length === 0}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('urlparse.copied') : t('urlparse.copy')}
                </button>
              </div>

              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('urlparse.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('urlparse.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('urlparse.notice')}
      </p>
    </section>
  );
}
