import { Check, CircleAlert, Copy, Info, Layers, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import type { TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  DEFAULT_SHADOW,
  SHADOW_LIMITS,
  SHADOW_MAX_LAYERS,
  SHADOW_MIN_LAYERS,
  SHADOW_METRICS,
  ShadowError,
  addLayer,
  buildBoxShadowCss,
  buildBoxShadowValue,
  cloneShadow,
  removeLayer,
  updateLayer,
} from '@/lib/shadow/shadow';
import type { ShadowConfig, ShadowLayerPatch, ShadowMetric } from '@/lib/shadow/shadow';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-shadow.css';

interface ShadowStudioProps {
  locale: string;
  messages: Messages;
}

type ShadowKey = `shadow.${string}` | `tool.shadow.${string}` | 'common.copyError';

const COPY_RESET_MS = 2000;

const METRIC_LABELS: Record<ShadowMetric, ShadowKey> = {
  offsetX: 'shadow.offsetX',
  offsetY: 'shadow.offsetY',
  blur: 'shadow.blur',
  spread: 'shadow.spread',
};

function shadowErrorKey(error: unknown): ShadowKey {
  if (error instanceof ShadowError) {
    if (error.code === 'color') return 'shadow.errorColor';
    if (error.code === 'layers') return 'shadow.errorLayers';
  }
  return 'shadow.errorGeneric';
}

export default function ShadowStudio({ messages }: ShadowStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: ShadowKey, vars?: TranslationVars): string =>
      translate(key as unknown as TranslationKey, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [config, setConfig] = useState<ShadowConfig>(() => cloneShadow(DEFAULT_SHADOW));
  const [engineError, setEngineError] = useState<ShadowKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  const result = useMemo<{ value: string | null; declaration: string; error: ShadowKey | null }>(() => {
    try {
      return {
        value: buildBoxShadowValue(config),
        declaration: buildBoxShadowCss(config),
        error: null,
      };
    } catch (caught) {
      return { value: null, declaration: '', error: shadowErrorKey(caught) };
    }
  }, [config]);

  const errorKey = result.error ?? engineError;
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

  function applyConfig(next: ShadowConfig) {
    resetCopyFeedback();
    setEngineError(null);
    setConfig(next);
  }

  function runUpdate(update: () => ShadowConfig) {
    resetCopyFeedback();
    try {
      setConfig(update());
      setEngineError(null);
    } catch (caught) {
      setEngineError(shadowErrorKey(caught));
    }
  }

  function handleLayerChange(id: string, patch: ShadowLayerPatch) {
    runUpdate(() => updateLayer(config, id, patch));
  }

  function handleAddLayer() {
    runUpdate(() => addLayer(config));
  }

  function handleRemoveLayer(id: string) {
    runUpdate(() => removeLayer(config, id));
  }

  function handleReset() {
    applyConfig(cloneShadow(DEFAULT_SHADOW));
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
    <section className="studio glass-strong kit-studio shadow-studio" aria-label={t('tool.shadow.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <fieldset className="kit-fieldset">
            <legend className="field-label kit-legend">{t('shadow.layersLabel')}</legend>
            <div className="shadow-layers">
              {config.layers.map((layer, index) => {
                const layerNumber = index + 1;
                const layerName = t('shadow.layerLabel', { index: layerNumber });
                return (
                  <div key={layer.id} className="shadow-layer">
                    <div className="shadow-layer-head">
                      <span className="shadow-layer-name">{layerName}</span>
                      <button
                        type="button"
                        className="btn btn-secondary btn-icon shadow-remove-layer"
                        aria-label={t('shadow.removeLayer', { index: layerNumber })}
                        disabled={config.layers.length <= SHADOW_MIN_LAYERS}
                        onClick={() => handleRemoveLayer(layer.id)}
                      >
                        <Trash2 size={15} strokeWidth={1.9} aria-hidden="true" />
                      </button>
                    </div>
                    <div className="shadow-layer-grid">
                      {SHADOW_METRICS.map((metric) => {
                        const inputId = `shadow-${metric}-${index}`;
                        const valueText = t('shadow.pxValue', { value: layer[metric] });
                        return (
                          <div key={metric} className="kit-field">
                            <label className="field-label" htmlFor={inputId}>
                              {`${t(METRIC_LABELS[metric])} — ${layerName}`}
                            </label>
                            <div className="kit-range-row">
                              <input
                                id={inputId}
                                className="kit-range"
                                type="range"
                                min={SHADOW_LIMITS[metric].min}
                                max={SHADOW_LIMITS[metric].max}
                                step={1}
                                value={layer[metric]}
                                aria-valuetext={valueText}
                                onChange={(event) =>
                                  handleLayerChange(layer.id, {
                                    [metric]: Number(event.currentTarget.value),
                                  } as ShadowLayerPatch)
                                }
                              />
                              <output className="kit-range-value" htmlFor={inputId}>
                                {valueText}
                              </output>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <div className="shadow-layer-foot">
                      <div className="shadow-color-field">
                        <span className="field-label">{t('shadow.colorLabel')}</span>
                        <div className="shadow-color-row">
                          <ColorPicker
                            id={`shadow-color-${index}`}
                            className="shadow-color-picker"
                            value={layer.color}
                            label={`${t('shadow.colorLabel')} — ${layerName}`}
                            messages={messages}
                            onChange={(hex) => handleLayerChange(layer.id, { color: hex })}
                          />
                          <code className="shadow-color-hex" dir="ltr">
                            {layer.color}
                          </code>
                        </div>
                      </div>
                      <label className="kit-check shadow-inset-check">
                        <input
                          type="checkbox"
                          checked={layer.inset}
                          onChange={(event) =>
                            handleLayerChange(layer.id, { inset: event.currentTarget.checked })
                          }
                        />
                        <span>{`${t('shadow.inset')} — ${layerName}`}</span>
                      </label>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="shadow-layer-actions">
              <button
                type="button"
                className="btn btn-secondary shadow-add-layer"
                disabled={config.layers.length >= SHADOW_MAX_LAYERS}
                onClick={handleAddLayer}
              >
                <Plus size={16} strokeWidth={2} aria-hidden="true" />
                {t('shadow.addLayer')}
              </button>
              <button type="button" className="btn btn-secondary shadow-reset" onClick={handleReset}>
                <RotateCcw size={16} strokeWidth={1.9} aria-hidden="true" />
                {t('shadow.reset')}
              </button>
            </div>
          </fieldset>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Layers size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('shadow.previewLabel')}
          </h2>

          {errorKey ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : (
            <>
              <div className="shadow-preview" role="img" aria-label={t('shadow.previewLabel')}>
                <div className="shadow-preview-box" style={{ boxShadow: value ?? undefined }} />
              </div>
              <section className="shadow-css-section" aria-labelledby="shadow-css-heading">
                <h3 id="shadow-css-heading" className="kit-section-title">
                  {t('shadow.cssTitle')}
                </h3>
                <pre className="shadow-css" dir="ltr">
                  {declaration}
                </pre>
                <button
                  type="button"
                  className={`btn btn-primary shadow-copy${copied ? ' is-copied' : ''}`}
                  disabled={!value}
                  onClick={() => void handleCopy()}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('shadow.copiedCss') : t('shadow.copyCss')}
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
            {copied ? t('shadow.copiedCss') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('shadow.notice')}
      </p>
    </section>
  );
}
