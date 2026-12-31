import { Check, CircleAlert, Copy, Info, Link2, RotateCcw, Square, Unlink2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  CORNER_NAMES,
  DEFAULT_RADIUS,
  RADIUS_LIMITS,
  RADIUS_UNITS,
  RadiusError,
  buildBorderRadiusCss,
  buildBorderRadiusValue,
  cloneRadius,
  normalizeRadius,
  setLinked,
  setUnit,
  updateCorner,
} from '@/lib/radius/radius';
import type { CornerName, CornerRadius, RadiusConfig, RadiusUnit } from '@/lib/radius/radius';
import '@/styles/tool-kit.css';
import '@/styles/tool-radius.css';

interface RadiusStudioProps {
  locale: string;
  messages: Messages;
}

type RadiusKey = `radius.${string}` | `tool.radius.${string}` | 'common.copyError';

const COPY_RESET_MS = 2000;

const UNIT_LABELS: Record<RadiusUnit, RadiusKey> = {
  px: 'radius.unitPx',
  '%': 'radius.unitPercent',
};

const CORNER_LABELS: Record<CornerName, RadiusKey> = {
  topLeft: 'radius.cornerTopLeft',
  topRight: 'radius.cornerTopRight',
  bottomRight: 'radius.cornerBottomRight',
  bottomLeft: 'radius.cornerBottomLeft',
};

function radiusErrorKey(error: unknown): RadiusKey {
  if (error instanceof RadiusError) {
    if (error.code === 'unit') return 'radius.errorUnit';
    if (error.code === 'corner') return 'radius.errorCorner';
  }
  return 'radius.errorGeneric';
}

interface RadiusSliderProps {
  id: string;
  label: string;
  value: number;
  max: number;
  valueText: string;
  onChange: (next: number) => void;
}

function RadiusSlider({ id, label, value, max, valueText, onChange }: RadiusSliderProps) {
  return (
    <div className="kit-field">
      <label className="field-label" htmlFor={id}>
        {label}
      </label>
      <div className="kit-range-row">
        <input
          id={id}
          className="kit-range"
          type="range"
          min={0}
          max={max}
          step={1}
          value={value}
          aria-valuetext={valueText}
          onChange={(event) => onChange(Number(event.currentTarget.value))}
        />
        <output className="kit-range-value" htmlFor={id}>
          {valueText}
        </output>
      </div>
    </div>
  );
}
export default function RadiusStudio({ messages }: RadiusStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: RadiusKey, vars?: TranslationVars): string =>
      translate(key as unknown as TranslationKey, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [config, setConfig] = useState<RadiusConfig>(() => cloneRadius(DEFAULT_RADIUS));
  const [engineError, setEngineError] = useState<RadiusKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const result = useMemo<{
    normalized: RadiusConfig;
    value: string | null;
    declaration: string;
    error: RadiusKey | null;
  }>(() => {
    try {
      const normalized = normalizeRadius(config);
      return {
        normalized,
        value: buildBorderRadiusValue(normalized),
        declaration: buildBorderRadiusCss(normalized),
        error: null,
      };
    } catch (caught) {
      return {
        normalized: cloneRadius(DEFAULT_RADIUS),
        value: null,
        declaration: '',
        error: radiusErrorKey(caught),
      };
    }
  }, [config]);

  const errorKey = result.error ?? engineError;
  const normalized = result.normalized;
  const value = result.value;
  const declaration = result.declaration;

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function applyConfig(next: RadiusConfig) {
    resetCopyFeedback();
    setEngineError(null);
    setConfig(next);
  }

  function runUpdate(update: () => RadiusConfig) {
    resetCopyFeedback();
    try {
      setConfig(update());
      setEngineError(null);
    } catch (caught) {
      setEngineError(radiusErrorKey(caught));
    }
  }

  function handleUnit(unit: RadiusUnit) {
    if (unit === normalized.unit) return;
    runUpdate(() => setUnit(config, unit));
  }

  function handleLinked(linked: boolean) {
    runUpdate(() => setLinked(config, linked));
  }

  function handleCorner(corner: CornerName, patch: Partial<CornerRadius>) {
    runUpdate(() => updateCorner(config, corner, patch));
  }

  function handleReset() {
    applyConfig(cloneRadius(DEFAULT_RADIUS));
  }

  async function handleCopy() {
    if (!declaration) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
    const ok = await writeClipboard(declaration);
    if (seq !== copySeqRef.current) return;
    if (ok) {
      setCopied(true);
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    } else {
      setCopyFailed(true);
    }
  }

  return (
    <section className="studio glass-strong kit-studio radius-studio" aria-label={t('tool.radius.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="radius-options">
            <div className="kit-switch">
              <span id="radius-unit-label" className="field-label kit-switch-label">
                {t('radius.unitLabel')}
              </span>
              <div
                className="segmented segmented-fill kit-mode-switch radius-unit-switch"
                role="group"
                aria-labelledby="radius-unit-label"
              >
                {RADIUS_UNITS.map((unit) => (
                  <button
                    key={unit}
                    type="button"
                    className="segmented-option kit-mode-option"
                    aria-pressed={normalized.unit === unit}
                    onClick={() => handleUnit(unit)}
                  >
                    {t(UNIT_LABELS[unit])}
                  </button>
                ))}
              </div>
            </div>
            <label className="kit-check radius-link-check">
              <input
                type="checkbox"
                checked={normalized.linked}
                onChange={(event) => handleLinked(event.currentTarget.checked)}
              />
              <span>{t('radius.linkLabel')}</span>
              {normalized.linked ? (
                <Link2 size={16} strokeWidth={1.9} aria-hidden="true" />
              ) : (
                <Unlink2 size={16} strokeWidth={1.9} aria-hidden="true" />
              )}
            </label>
          </div>

          {normalized.linked ? (
            <fieldset className="kit-fieldset radius-corners">
              <legend className="field-label kit-legend">{t('radius.allCorners')}</legend>
              <div className="radius-corner-grid">
                <RadiusSlider
                  id="radius-all-horizontal"
                  label={t('radius.horizontal')}
                  value={normalized.corners.topLeft.horizontal}
                  max={RADIUS_LIMITS[normalized.unit]}
                  valueText={t('radius.valueText', {
                    value: normalized.corners.topLeft.horizontal,
                    unit: normalized.unit,
                  })}
                  onChange={(next) => handleCorner('topLeft', { horizontal: next })}
                />
                <RadiusSlider
                  id="radius-all-vertical"
                  label={t('radius.vertical')}
                  value={normalized.corners.topLeft.vertical}
                  max={RADIUS_LIMITS[normalized.unit]}
                  valueText={t('radius.valueText', {
                    value: normalized.corners.topLeft.vertical,
                    unit: normalized.unit,
                  })}
                  onChange={(next) => handleCorner('topLeft', { vertical: next })}
                />
              </div>
            </fieldset>
          ) : (
            CORNER_NAMES.map((corner) => {
              const cornerName = t(CORNER_LABELS[corner]);
              return (
                <fieldset key={corner} className="kit-fieldset radius-corners">
                  <legend className="field-label kit-legend">{cornerName}</legend>
                  <div className="radius-corner-grid">
                    <RadiusSlider
                      id={`radius-${corner}-horizontal`}
                      label={`${t('radius.horizontal')} — ${cornerName}`}
                      value={normalized.corners[corner].horizontal}
                      max={RADIUS_LIMITS[normalized.unit]}
                      valueText={t('radius.valueText', {
                        value: normalized.corners[corner].horizontal,
                        unit: normalized.unit,
                      })}
                      onChange={(next) => handleCorner(corner, { horizontal: next })}
                    />
                    <RadiusSlider
                      id={`radius-${corner}-vertical`}
                      label={`${t('radius.vertical')} — ${cornerName}`}
                      value={normalized.corners[corner].vertical}
                      max={RADIUS_LIMITS[normalized.unit]}
                      valueText={t('radius.valueText', {
                        value: normalized.corners[corner].vertical,
                        unit: normalized.unit,
                      })}
                      onChange={(next) => handleCorner(corner, { vertical: next })}
                    />
                  </div>
                </fieldset>
              );
            })
          )}

          <button type="button" className="btn btn-secondary radius-reset" onClick={handleReset}>
            <RotateCcw size={16} strokeWidth={1.9} aria-hidden="true" />
            {t('radius.reset')}
          </button>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Square size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('radius.previewLabel')}
          </h2>

          {errorKey ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : (
            <>
              <div className="radius-preview" role="img" aria-label={t('radius.previewLabel')}>
                <div
                  className="radius-preview-shape"
                  style={{ borderRadius: value ?? undefined }}
                />
              </div>
              <section className="radius-css-section" aria-labelledby="radius-css-heading">
                <h3 id="radius-css-heading" className="kit-section-title">
                  {t('radius.cssTitle')}
                </h3>
                <pre className="radius-css" dir="ltr">
                  {declaration}
                </pre>
                <button
                  type="button"
                  className={`btn btn-primary radius-copy${copied ? ' is-copied' : ''}`}
                  disabled={!value}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('radius.copiedCss') : t('radius.copyCss')}
                </button>
              </section>
            </>
          )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('radius.copiedCss') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('radius.notice')}
      </p>
    </section>
  );
}