import { Check, CircleAlert, Copy, Eye, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  COLOR_VISION_TYPES,
  ColorVisionError,
  simulateColor,
} from '@/lib/colorblind/colorblind';
import type { ColorVisionType } from '@/lib/colorblind/colorblind';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-colorblind.css';

interface ColorblindStudioProps {
  locale: string;
  messages: Messages;
}

type ColorblindKey =
  | `colorblind.${string}`
  | `tool.colorblind.${string}`
  | 'common.copyError';

const COPY_RESET_MS = 2000;
const DEFAULT_BASE = '#2A9D8F';
const SAMPLE_COLORS = ['#E63946', '#F4A261', '#E9C46A', '#2A9D8F', '#3A86FF', '#8338EC'] as const;

const TYPE_LABELS: Record<ColorVisionType, ColorblindKey> = {
  normal: 'colorblind.typeNormal',
  protanopia: 'colorblind.typeProtanopia',
  deuteranopia: 'colorblind.typeDeuteranopia',
  tritanopia: 'colorblind.typeTritanopia',
  achromatopsia: 'colorblind.typeAchromatopsia',
};

interface VisionRow {
  type: ColorVisionType;
  hex: string;
  samples: string[];
}

function visionErrorKey(error: unknown): ColorblindKey {
  if (error instanceof ColorVisionError) {
    if (error.code === 'color') return 'colorblind.errorColor';
    if (error.code === 'type') return 'colorblind.errorType';
  }
  return 'colorblind.errorGeneric';
}

export default function ColorblindStudio({ messages }: ColorblindStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: ColorblindKey, vars?: TranslationVars): string =>
      translate(key as unknown as TranslationKey, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [base, setBase] = useState(DEFAULT_BASE);
  const [engineError, setEngineError] = useState<ColorblindKey | null>(null);
  const [copied, setCopied] = useState<{ type: ColorVisionType; hex: string } | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const result = useMemo<{ rows: VisionRow[] | null; error: ColorblindKey | null }>(() => {
    try {
      const rows = COLOR_VISION_TYPES.map((type) => ({
        type,
        hex: simulateColor(base, type),
        samples: SAMPLE_COLORS.map((sample) => simulateColor(sample, type)),
      }));
      return { rows, error: null };
    } catch (caught) {
      return { rows: null, error: visionErrorKey(caught) };
    }
  }, [base]);

  const errorKey = result.error ?? engineError;
  const rows = result.rows;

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

  async function handleCopy(type: ColorVisionType, hex: string) {
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(null);
    setCopyFailed(false);
    const ok = await writeClipboard(hex);
    if (seq !== copySeqRef.current) return;
    if (ok) {
      setCopied({ type, hex });
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(null);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    } else {
      setCopyFailed(true);
    }
  }

  const statusText = copied
    ? t('colorblind.copiedHex', { hex: copied.hex, type: t(TYPE_LABELS[copied.type]) })
    : '';

  return (
    <section
      className="studio glass-strong kit-studio colorblind-studio"
      aria-label={t('tool.colorblind.name')}
    >
      <div className="kit-layout is-wide-controls">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <span className="field-label">{t('colorblind.baseLabel')}</span>
            <div className="kit-color-input-row">
              <ColorPicker
                id="colorblind-base-color"
                className="kit-color-picker"
                value={base}
                label={t('colorblind.baseLabel')}
                messages={messages}
                onChange={handleBase}
              />
              <code className="colorblind-base-hex" dir="ltr">
                {base}
              </code>
            </div>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Eye size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('colorblind.resultsLabel')}
          </h2>

          {rows && !errorKey ? (
            <div className="colorblind-grid">
              {rows.map((row) => {
                const typeName = t(TYPE_LABELS[row.type]);
                const isCopied = copied?.type === row.type;
                return (
                  <article key={row.type} className="colorblind-card">
                    <div
                      className="colorblind-swatch"
                      style={{ backgroundColor: row.hex }}
                      aria-hidden="true"
                    />
                    <div className="colorblind-card-body">
                      <h3 className="colorblind-type">{typeName}</h3>
                      <div className="colorblind-hex-row">
                        <code className="colorblind-hex" dir="ltr">
                          {row.hex}
                        </code>
                        <button
                          type="button"
                          className={`btn btn-secondary btn-sm colorblind-copy${isCopied ? ' is-copied' : ''}`}
                          aria-label={t('colorblind.copyHexAria', { hex: row.hex, type: typeName })}
                          onClick={() => void handleCopy(row.type, row.hex)}
                        >
                          {isCopied ? (
                            <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                          ) : (
                            <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                          )}
                          {isCopied ? t('colorblind.copied') : t('colorblind.copy')}
                        </button>
                      </div>
                      <div
                        className="colorblind-samples"
                        role="img"
                        aria-label={t('colorblind.samplesAria', { type: typeName })}
                      >
                        {row.samples.map((sample, index) => (
                          <span
                            key={`${sample}-${index}`}
                            className="colorblind-sample"
                            style={{ backgroundColor: sample }}
                          />
                        ))}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey ?? 'colorblind.errorGeneric')}</p>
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
        {t('colorblind.notice')}
      </p>
    </section>
  );
}
