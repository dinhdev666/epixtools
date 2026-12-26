import { Check, CircleAlert, Copy, Info, Palette } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { hasAlphaColor, parseColor } from '@/lib/color/color';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';

interface ColorStudioProps {
  locale: string;
  messages: Messages;
}

type FormatKey = 'hex' | 'rgb' | 'hsl';

interface FormatRow {
  key: FormatKey;
  label: string;
  value: string;
  copyLabel: TranslationKey;
}

const COPY_RESET_MS = 2000;
const DEFAULT_COLOR = '#E76F51';

export default function ColorStudio({ messages }: ColorStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);
  const [input, setInput] = useState(DEFAULT_COLOR);
  const [lastValidHex, setLastValidHex] = useState(DEFAULT_COLOR.toLowerCase());
  const [copiedKey, setCopiedKey] = useState<FormatKey | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const parsed = parseColor(input);
  const alphaRejected = hasAlphaColor(input);
  const pickerValue = parsed ? parsed.hex.toLowerCase() : lastValidHex;

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function handleInput(next: string) {
    resetCopyFeedback();
    setInput(next);
    const nextParsed = parseColor(next);
    if (nextParsed) setLastValidHex(nextParsed.hex.toLowerCase());
  }

  function handlePicker(next: string) {
    resetCopyFeedback();
    const hex = next.toUpperCase();
    setInput(hex);
    setLastValidHex(hex.toLowerCase());
  }

  async function handleCopy(key: FormatKey, value: string) {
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

  const rows: FormatRow[] = parsed
    ? [
        { key: 'hex', label: t('color.hex'), value: parsed.hex, copyLabel: 'color.copyHex' },
        { key: 'rgb', label: t('color.rgb'), value: parsed.rgbCss, copyLabel: 'color.copyRgb' },
        { key: 'hsl', label: t('color.hsl'), value: parsed.hslCss, copyLabel: 'color.copyHsl' },
      ]
    : [];

  return (
    <section className="studio glass-strong kit-studio color-studio" aria-label={t('tool.color.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="color-input">
              {t('color.inputLabel')}
            </label>
            <div className="kit-color-input-row">
              <input
                id="color-input"
                className="field-input"
                type="text"
                value={input}
                placeholder={t('color.placeholder')}
                dir="ltr"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                aria-invalid={!parsed}
                aria-describedby="color-input-hint"
                onChange={(event) => handleInput(event.currentTarget.value)}
              />
              <ColorPicker
                id="color-picker"
                className="kit-color-picker"
                value={pickerValue}
                label={t('color.pickerLabel')}
                messages={messages}
                onChange={handlePicker}
              />
            </div>
            <p id="color-input-hint" className="field-hint kit-hint">
              {t('color.inputHint')}
            </p>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Palette size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('color.outputLabel')}
          </h2>

          {parsed ? (
            <>
              <div
                className="kit-swatch"
                role="img"
                aria-label={t('color.previewLabel', { hex: parsed.hex })}
                style={{ backgroundColor: parsed.hex }}
              />
              <div className="kit-output-grid" role="group" aria-label={t('color.outputLabel')}>
                {rows.map((row) => (
                  <div key={row.key} className="kit-output-row">
                    <div className="kit-output-copy">
                      <p className="kit-format-label">{row.label}</p>
                      <p className="kit-format-value" dir="ltr">
                        {row.value}
                      </p>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => void handleCopy(row.key, row.value)}
                    >
                      {copiedKey === row.key ? (
                        <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                      )}
                      {copiedKey === row.key ? t('color.copied') : t(row.copyLabel)}
                    </button>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{alphaRejected ? t('color.noAlpha') : t('color.invalid')}</p>
            </div>
          )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('color.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copiedKey ? t('color.copied') : ''}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('color.notice')}
      </p>
    </section>
  );
}
