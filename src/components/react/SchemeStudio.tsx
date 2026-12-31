import { Check, CircleAlert, Copy, Info, Palette, RotateCcw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  DEFAULT_SCHEME_BASE,
  DEFAULT_SCHEME_KIND,
  SCHEME_KINDS,
  SchemeError,
  buildSchemeCss,
  generateScheme,
} from '@/lib/scheme/scheme';
import type { SchemeKind } from '@/lib/scheme/scheme';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-scheme.css';

interface SchemeStudioProps {
  locale: string;
  messages: Messages;
}

type SchemeKey = `scheme.${string}` | `tool.scheme.${string}` | 'common.copyError';

const COPY_RESET_MS = 2000;

const KIND_LABELS: Record<SchemeKind, SchemeKey> = {
  complementary: 'scheme.kindComplementary',
  analogous: 'scheme.kindAnalogous',
  triadic: 'scheme.kindTriadic',
  splitComplementary: 'scheme.kindSplitComplementary',
  monochromatic: 'scheme.kindMonochromatic',
};

type CopiedTarget = { kind: 'swatch'; index: number } | { kind: 'css' } | null;

function schemeErrorKey(error: unknown): SchemeKey {
  if (error instanceof SchemeError) {
    if (error.code === 'color') return 'scheme.errorColor';
    if (error.code === 'kind') return 'scheme.errorKind';
  }
  return 'scheme.errorGeneric';
}

export default function SchemeStudio({ messages }: SchemeStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: SchemeKey, vars?: TranslationVars): string =>
      translate(key as unknown as TranslationKey, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [base, setBase] = useState(DEFAULT_SCHEME_BASE);
  const [kind, setKind] = useState<SchemeKind>(DEFAULT_SCHEME_KIND);
  const [engineError, setEngineError] = useState<SchemeKey | null>(null);
  const [copied, setCopied] = useState<CopiedTarget>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const result = useMemo<{ colors: string[] | null; css: string; error: SchemeKey | null }>(() => {
    try {
      const colors = generateScheme(base, kind);
      return { colors, css: buildSchemeCss(colors), error: null };
    } catch (caught) {
      return { colors: null, css: '', error: schemeErrorKey(caught) };
    }
  }, [base, kind]);

  const errorKey = result.error ?? engineError;
  const colors = result.colors;
  const css = result.css;

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(null);
    setCopyFailed(false);
  }

  function handleBase(hex: string) {
    resetCopyFeedback();
    setEngineError(null);
    setBase(hex);
  }

  function handleKind(next: SchemeKind) {
    if (next === kind) return;
    resetCopyFeedback();
    setEngineError(null);
    setKind(next);
  }

  function handleReset() {
    resetCopyFeedback();
    setEngineError(null);
    setBase(DEFAULT_SCHEME_BASE);
    setKind(DEFAULT_SCHEME_KIND);
  }

  async function copyText(text: string, target: CopiedTarget) {
    if (!text) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(null);
    setCopyFailed(false);
    const ok = await writeClipboard(text);
    if (seq !== copySeqRef.current) return;
    if (ok) {
      setCopied(target);
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(null);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    } else {
      setCopyFailed(true);
    }
  }

  const statusText =
    copied?.kind === 'swatch' && colors
      ? t('scheme.copiedHex', { hex: colors[copied.index] ?? '' })
      : copied?.kind === 'css'
        ? t('scheme.copiedCss')
        : '';

  return (
    <section className="studio glass-strong kit-studio scheme-studio" aria-label={t('tool.scheme.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <span className="field-label">{t('scheme.baseLabel')}</span>
            <div className="kit-color-input-row">
              <ColorPicker
                id="scheme-base-color"
                className="kit-color-picker"
                value={base}
                label={t('scheme.baseLabel')}
                messages={messages}
                onChange={handleBase}
              />
              <code className="scheme-base-hex" dir="ltr">
                {base}
              </code>
            </div>
          </div>

          <div className="kit-switch">
            <span id="scheme-kind-label" className="field-label kit-switch-label">
              {t('scheme.kindLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch scheme-kind-switch"
              role="group"
              aria-labelledby="scheme-kind-label"
            >
              {SCHEME_KINDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={kind === value}
                  onClick={() => handleKind(value)}
                >
                  {t(KIND_LABELS[value])}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="btn btn-secondary scheme-reset" onClick={handleReset}>
            <RotateCcw size={16} strokeWidth={1.9} aria-hidden="true" />
            {t('scheme.reset')}
          </button>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Palette size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('scheme.paletteLabel')}
          </h2>

          {colors && !errorKey ? (
            <>
              <div className="scheme-palette">
                {colors.map((hex, index) => {
                  const isCopied = copied?.kind === 'swatch' && copied.index === index;
                  return (
                    <div key={`${hex}-${index}`} className="scheme-swatch">
                      <div
                        className="scheme-swatch-color"
                        style={{ backgroundColor: hex }}
                        aria-hidden="true"
                      />
                      <code className="scheme-swatch-hex" dir="ltr">
                        {hex}
                      </code>
                      <button
                        type="button"
                        className={`btn btn-secondary btn-sm scheme-copy-hex${isCopied ? ' is-copied' : ''}`}
                        aria-label={t('scheme.copyHexAria', { hex })}
                        onClick={() => void copyText(hex, { kind: 'swatch', index })}
                      >
                        {isCopied ? (
                          <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                        ) : (
                          <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                        )}
                        {isCopied ? t('scheme.copied') : t('scheme.copy')}
                      </button>
                    </div>
                  );
                })}
              </div>

              <section className="scheme-css-section" aria-labelledby="scheme-css-heading">
                <h3 id="scheme-css-heading" className="kit-section-title">
                  {t('scheme.cssTitle')}
                </h3>
                <pre className="scheme-css" dir="ltr">
                  {css}
                </pre>
                <button
                  type="button"
                  className={`btn btn-primary scheme-copy-css${copied?.kind === 'css' ? ' is-copied' : ''}`}
                  onClick={() => void copyText(css, { kind: 'css' })}
                >
                  {copied?.kind === 'css' ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied?.kind === 'css' ? t('scheme.copiedCss') : t('scheme.copyCss')}
                </button>
              </section>
            </>
          ) : (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey ?? 'scheme.errorGeneric')}</p>
            </div>
          )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('scheme.notice')}
      </p>
    </section>
  );
}
