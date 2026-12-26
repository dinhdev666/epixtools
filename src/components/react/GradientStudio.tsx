import {
  Blend,
  Check,
  CircleAlert,
  Copy,
  Info,
  Plus,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  DEFAULT_GRADIENT,
  GRADIENT_MAX_STOPS,
  GRADIENT_MIN_STOPS,
  GRADIENT_PRESETS,
  GradientError,
  addStop,
  buildGradientCss,
  removeStop,
  updateStop,
} from '@/lib/gradient/gradient';
import type { GradientConfig, GradientKind, GradientPreset } from '@/lib/gradient/gradient';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-data-extra.css';

interface GradientStudioProps {
  locale: string;
  messages: Messages;
}

const COPY_RESET_MS = 2000;

const KINDS: ReadonlyArray<{ value: GradientKind; labelKey: TranslationKey }> = [
  { value: 'linear', labelKey: 'gradient.kindLinear' },
  { value: 'radial', labelKey: 'gradient.kindRadial' },
  { value: 'conic', labelKey: 'gradient.kindConic' },
];

const PRESET_LABEL_KEYS: Record<string, TranslationKey> = {
  sunset: 'gradient.presetSunset',
  ocean: 'gradient.presetOcean',
  aurora: 'gradient.presetAurora',
  peach: 'gradient.presetPeach',
  midnight: 'gradient.presetMidnight',
  lime: 'gradient.presetLime',
};

function cloneGradient(config: GradientConfig): GradientConfig {
  return {
    kind: config.kind,
    angle: config.angle,
    stops: config.stops.map((stop) => ({ ...stop })),
  };
}

function presetLabelKey(id: string): TranslationKey {
  return PRESET_LABEL_KEYS[id] ?? 'gradient.presetsLabel';
}

function sameGradient(a: GradientConfig, b: GradientConfig): boolean {
  if (a.kind !== b.kind || a.angle !== b.angle || a.stops.length !== b.stops.length) {
    return false;
  }
  return a.stops.every((stop, index) => {
    const other = b.stops[index];
    return (
      other !== undefined && stop.color === other.color && stop.position === other.position
    );
  });
}

function gradientErrorKey(error: unknown): TranslationKey {
  if (error instanceof GradientError) {
    if (error.code === 'color') return 'gradient.errorColor';
    if (error.code === 'stops') return 'gradient.errorStops';
  }
  return 'gradient.errorGeneric';
}

export default function GradientStudio({ messages }: GradientStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [config, setConfig] = useState<GradientConfig>(() => cloneGradient(DEFAULT_GRADIENT));
  const [engineError, setEngineError] = useState<TranslationKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const gradient = useMemo<{ css: string | null; error: TranslationKey | null }>(() => {
    try {
      return { css: buildGradientCss(config), error: null };
    } catch (caught) {
      return { css: null, error: gradientErrorKey(caught) };
    }
  }, [config]);

  const css = gradient.css;
  const errorKey = gradient.error ?? engineError;
  const declaration = css ? `background-image: ${css};` : '';
  const angleDisabled = config.kind === 'radial';

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function applyConfig(next: GradientConfig) {
    resetCopyFeedback();
    setEngineError(null);
    setConfig(next);
  }

  function handleKind(kind: GradientKind) {
    if (kind === config.kind) return;
    applyConfig({ ...config, kind });
  }

  function handleAngle(value: number) {
    const angle = Number.isFinite(value)
      ? Math.min(359, Math.max(0, Math.round(value)))
      : config.angle;
    if (angle === config.angle) return;
    applyConfig({ ...config, angle });
  }

  function handleAddStop() {
    resetCopyFeedback();
    try {
      setConfig(addStop(config));
      setEngineError(null);
    } catch (caught) {
      setEngineError(gradientErrorKey(caught));
    }
  }

  function handleRemoveStop(id: string) {
    resetCopyFeedback();
    try {
      setConfig(removeStop(config, id));
      setEngineError(null);
    } catch (caught) {
      setEngineError(gradientErrorKey(caught));
    }
  }

  function handleStopColor(id: string, color: string) {
    resetCopyFeedback();
    try {
      setConfig(updateStop(config, id, { color }));
      setEngineError(null);
    } catch (caught) {
      setEngineError(gradientErrorKey(caught));
    }
  }

  function handleStopPosition(id: string, position: number) {
    resetCopyFeedback();
    try {
      setConfig(updateStop(config, id, { position }));
      setEngineError(null);
    } catch (caught) {
      setEngineError(gradientErrorKey(caught));
    }
  }

  function handlePreset(preset: GradientPreset) {
    applyConfig(cloneGradient(preset.config));
  }

  function handleReset() {
    applyConfig(cloneGradient(DEFAULT_GRADIENT));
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

  const statusText = copied ? t('gradient.copiedCss') : '';

  return (
    <section
      className="studio glass-strong kit-studio gradient-studio"
      aria-label={t('tool.gradient.name')}
    >
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-switch">
            <span id="gradient-kind-label" className="field-label kit-switch-label">
              {t('gradient.kindLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch gradient-kind-switch"
              role="group"
              aria-labelledby="gradient-kind-label"
            >
              {KINDS.map(({ value, labelKey }) => (
                <button
                  key={value}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={config.kind === value}
                  onClick={() => handleKind(value)}
                >
                  {t(labelKey)}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field gradient-angle-field">
            <label className="field-label" htmlFor="gradient-angle">
              {t('gradient.angleLabel')}
            </label>
            <div className="kit-range-row">
              <input
                id="gradient-angle"
                className="kit-range gradient-angle"
                type="range"
                min={0}
                max={359}
                step={1}
                value={config.angle}
                disabled={angleDisabled}
                aria-valuetext={t('gradient.angleValue', { value: config.angle })}
                onChange={(event) => handleAngle(Number(event.currentTarget.value))}
              />
              <output className="kit-range-value" htmlFor="gradient-angle">
                {t('gradient.angleValue', { value: config.angle })}
              </output>
            </div>
          </div>

          <fieldset className="kit-fieldset gradient-stops-fieldset">
            <legend className="field-label kit-legend">{t('gradient.stopsLabel')}</legend>
            <div className="gradient-stops">
              {config.stops.map((stop, index) => {
                const stopIndex = index + 1;
                const stopName = t('gradient.stopLabel', { index: stopIndex });
                const colorInputId = `gradient-stop-color-${index}`;
                const positionInputId = `gradient-stop-position-${index}`;
                return (
                  <div key={stop.id} className="gradient-stop-row">
                    <div className="gradient-stop-head">
                      <span className="gradient-stop-name">{stopName}</span>
                      <button
                        type="button"
                        className="btn btn-secondary gradient-remove-stop"
                        aria-label={t('gradient.removeStop', { index: stopIndex })}
                        disabled={config.stops.length <= GRADIENT_MIN_STOPS}
                        onClick={() => handleRemoveStop(stop.id)}
                      >
                        <Trash2 size={15} strokeWidth={1.9} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="gradient-stop-controls">
                      <div className="gradient-stop-color">
                        <span className="gradient-stop-color-label">
                          {t('gradient.stopColorLabel')}
                        </span>
                        <ColorPicker
                          id={colorInputId}
                          className="gradient-color-picker"
                          value={stop.color}
                          label={`${t('gradient.stopColorLabel')} — ${stopName}`}
                          messages={messages}
                          onChange={(hex) => handleStopColor(stop.id, hex)}
                        />
                        <code className="gradient-stop-hex" dir="ltr">
                          {stop.color}
                        </code>
                      </div>
                      <div className="gradient-position">
                        <label
                          className="field-label gradient-position-label"
                          htmlFor={positionInputId}
                        >
                          {`${t('gradient.stopPositionLabel')} — ${stopName}`}
                        </label>
                        <div className="kit-range-row">
                          <input
                            id={positionInputId}
                            className="kit-range gradient-position-range"
                            type="range"
                            min={0}
                            max={100}
                            step={1}
                            value={stop.position}
                            aria-valuetext={t('gradient.positionValue', {
                              value: stop.position,
                            })}
                            onChange={(event) =>
                              handleStopPosition(stop.id, Number(event.currentTarget.value))
                            }
                          />
                          <output className="kit-range-value" htmlFor={positionInputId}>
                            {t('gradient.positionValue', { value: stop.position })}
                          </output>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              className="btn btn-secondary gradient-add-stop"
              disabled={config.stops.length >= GRADIENT_MAX_STOPS}
              onClick={handleAddStop}
            >
              <Plus size={16} strokeWidth={2} aria-hidden="true" />
              {t('gradient.addStop')}
            </button>
          </fieldset>

          <fieldset className="kit-fieldset gradient-presets-fieldset">
            <legend className="field-label kit-legend">{t('gradient.presetsLabel')}</legend>
            <div className="gradient-presets">
              {GRADIENT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className="btn btn-secondary btn-sm gradient-preset"
                  aria-pressed={sameGradient(config, preset.config)}
                  onClick={() => handlePreset(preset)}
                >
                  {t(presetLabelKey(preset.id))}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="btn btn-secondary gradient-reset"
              onClick={handleReset}
            >
              <RotateCcw size={16} strokeWidth={1.9} aria-hidden="true" />
              {t('gradient.reset')}
            </button>
          </fieldset>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Blend size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('gradient.previewLabel')}
          </h2>

          {errorKey ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : (
            <>
              <div
                className="gradient-preview"
                role="img"
                aria-label={t('gradient.previewLabel')}
                style={{ backgroundImage: css ?? undefined }}
              />
              <section
                className="gradient-css-section"
                aria-labelledby="gradient-css-heading"
              >
                <h3 id="gradient-css-heading" className="kit-section-title">
                  {t('gradient.cssTitle')}
                </h3>
                <pre className="gradient-css" dir="ltr">
                  {declaration}
                </pre>
                <button
                  type="button"
                  className={`btn btn-primary gradient-copy${copied ? ' is-copied' : ''}`}
                  disabled={!css}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('gradient.copiedCss') : t('gradient.copyCss')}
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
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('gradient.notice')}
      </p>
    </section>
  );
}
