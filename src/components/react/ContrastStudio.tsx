import { ArrowRightLeft, Check, CircleAlert, Contrast, Info, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import ColorPicker from '@/components/ui/ColorPicker';
import { hasAlphaColor, hexToRgb, parseColor, rgbToHex } from '@/lib/color/color';
import {
  evaluateContrast,
  suggestAccessibleColor,
  truncateContrastRatio,
} from '@/lib/contrast/contrast';
import '@/styles/tool-kit.css';

interface ContrastStudioProps {
  locale: string;
  messages: Messages;
}

const DEFAULT_FOREGROUND = '#767676';
const DEFAULT_BACKGROUND = '#FFFFFF';
const TARGET_RATIO = 4.5;

export default function ContrastStudio({ locale, messages }: ContrastStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const ratioFormatter = useMemo(
    () =>
      new Intl.NumberFormat(locale, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }),
    [locale],
  );
  const [foregroundText, setForegroundText] = useState(DEFAULT_FOREGROUND);
  const [backgroundText, setBackgroundText] = useState(DEFAULT_BACKGROUND);
  const [lastForegroundHex, setLastForegroundHex] = useState(DEFAULT_FOREGROUND);
  const [lastBackgroundHex, setLastBackgroundHex] = useState(DEFAULT_BACKGROUND);

  const parsedForeground = parseColor(foregroundText);
  const parsedBackground = parseColor(backgroundText);
  const foreground = parsedForeground?.rgb ?? hexToRgb(lastForegroundHex);
  const background = parsedBackground?.rgb ?? hexToRgb(lastBackgroundHex);
  const foregroundHex = rgbToHex(foreground);
  const backgroundHex = rgbToHex(background);
  const evaluation = evaluateContrast(foreground, background);
  const ratioText = ratioFormatter.format(truncateContrastRatio(evaluation.ratio));
  const suggestion = evaluation.normal.aa
    ? null
    : suggestAccessibleColor(foreground, background, TARGET_RATIO);
  const suggestionHex = suggestion ? rgbToHex(suggestion) : null;
  const targetText = ratioFormatter.format(TARGET_RATIO);

  function handleForegroundInput(next: string) {
    setForegroundText(next);
    const parsed = parseColor(next);
    if (parsed) setLastForegroundHex(parsed.hex);
  }

  function handleBackgroundInput(next: string) {
    setBackgroundText(next);
    const parsed = parseColor(next);
    if (parsed) setLastBackgroundHex(parsed.hex);
  }

  function handleForegroundPicker(hex: string) {
    setForegroundText(hex);
    setLastForegroundHex(hex);
  }

  function handleBackgroundPicker(hex: string) {
    setBackgroundText(hex);
    setLastBackgroundHex(hex);
  }

  function handleSwap() {
    setForegroundText(backgroundText);
    setBackgroundText(foregroundText);
    setLastForegroundHex(lastBackgroundHex);
    setLastBackgroundHex(lastForegroundHex);
  }

  function applySuggestion() {
    if (!suggestionHex) return;
    setForegroundText(suggestionHex);
    setLastForegroundHex(suggestionHex);
  }

  function colorError(text: string): string | null {
    if (parseColor(text)) return null;
    return hasAlphaColor(text) ? t('color.noAlpha') : t('color.invalid');
  }

  const foregroundError = colorError(foregroundText);
  const backgroundError = colorError(backgroundText);
  const valid = !foregroundError && !backgroundError;

  const gradeCard = (
    key: 'normal' | 'large',
    title: string,
    requirement: string,
  ) => {
    const grade = evaluation[key];
    const aaLabel = t('contrast.gradeAA');
    const aaaLabel = t('contrast.gradeAAA');
    return (
      <div className="contrast-grade-group">
        <div>
          <h3 className="contrast-grade-title">{title}</h3>
          <p className="contrast-grade-hint">{requirement}</p>
        </div>
        <div className="contrast-badges">
          {[
            { name: aaLabel, passes: grade.aa },
            { name: aaaLabel, passes: grade.aaa },
          ].map((badge) => (
            <span
              key={badge.name}
              className={`contrast-badge ${badge.passes ? 'is-pass' : 'is-fail'}`}
            >
              <span className="contrast-badge-icon" aria-hidden="true">
                {badge.passes ? (
                  <Check size={14} strokeWidth={2.4} />
                ) : (
                  <X size={14} strokeWidth={2.4} />
                )}
              </span>
              <span>
                {badge.name}: {badge.passes ? t('contrast.pass') : t('contrast.fail')}
              </span>
            </span>
          ))}
        </div>
      </div>
    );
  };

  return (
    <section className="studio glass-strong kit-studio contrast-studio" aria-label={t('tool.contrast.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="contrast-color-fields">
            <div className="contrast-color-field">
              <label className="field-label" htmlFor="contrast-foreground">
                {t('contrast.foregroundLabel')}
              </label>
              <div className="kit-color-input-row">
                <input
                  id="contrast-foreground"
                  className="field-input"
                  type="text"
                  value={foregroundText}
                  dir="ltr"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={Boolean(foregroundError)}
                  onChange={(event) => handleForegroundInput(event.currentTarget.value)}
                />
                <ColorPicker
                  id="contrast-foreground-picker"
                  label={t('contrast.foregroundLabel')}
                  value={lastForegroundHex}
                  messages={messages}
                  onChange={handleForegroundPicker}
                />
              </div>
            </div>
            <div className="contrast-color-field">
              <label className="field-label" htmlFor="contrast-background">
                {t('contrast.backgroundLabel')}
              </label>
              <div className="kit-color-input-row">
                <input
                  id="contrast-background"
                  className="field-input"
                  type="text"
                  value={backgroundText}
                  dir="ltr"
                  spellCheck={false}
                  autoComplete="off"
                  aria-invalid={Boolean(backgroundError)}
                  onChange={(event) => handleBackgroundInput(event.currentTarget.value)}
                />
                <ColorPicker
                  id="contrast-background-picker"
                  label={t('contrast.backgroundLabel')}
                  value={lastBackgroundHex}
                  messages={messages}
                  onChange={handleBackgroundPicker}
                />
              </div>
            </div>
          </div>
          <button type="button" className="btn btn-secondary contrast-swap" onClick={handleSwap}>
            <ArrowRightLeft size={16} strokeWidth={1.9} aria-hidden="true" />
            {t('contrast.swap')}
          </button>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Contrast size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('contrast.ratioLabel')}
          </h2>
          {valid ? (
            <>
              <p className="contrast-ratio" dir="ltr" aria-live="polite">
                {t('contrast.ratioValue', { ratio: ratioText })}
              </p>
              <div
                className="contrast-previews"
                role="group"
                aria-label={t('contrast.previewLabel')}
              >
                <div className="contrast-preview">
                  <span className="contrast-preview-label">{t('contrast.previewNormal')}</span>
                  <div
                    className="contrast-preview-sample is-normal"
                    style={{ color: foregroundHex, backgroundColor: backgroundHex }}
                    role="img"
                    aria-label={`${t('contrast.previewNormal')}: ${t('contrast.sampleText')}`}
                  >
                    <p aria-hidden="true">{t('contrast.sampleText')}</p>
                  </div>
                </div>
                <div className="contrast-preview">
                  <span className="contrast-preview-label">{t('contrast.previewLarge')}</span>
                  <div
                    className="contrast-preview-sample is-large"
                    style={{ color: foregroundHex, backgroundColor: backgroundHex }}
                    role="img"
                    aria-label={`${t('contrast.previewLarge')}: ${t('contrast.sampleText')}`}
                  >
                    <p aria-hidden="true">{t('contrast.sampleText')}</p>
                  </div>
                </div>
              </div>
              <p className="contrast-large-hint">{t('contrast.largeHint')}</p>
              <div className="contrast-grades">
                {gradeCard('normal', t('contrast.normalText'), t('contrast.requirementNormal'))}
                {gradeCard('large', t('contrast.largeText'), t('contrast.requirementLarge'))}
              </div>
              <div className="contrast-suggestion">
                {evaluation.normal.aa ? (
                  <p className="contrast-suggestion-pass">
                    <Check size={16} strokeWidth={2.3} aria-hidden="true" />
                    {t('contrast.alreadyPasses')}
                  </p>
                ) : suggestionHex ? (
                  <>
                    <h3 className="contrast-grade-title">{t('contrast.suggestionTitle')}</h3>
                    <div className="contrast-suggestion-row">
                      <span
                        className="contrast-suggestion-swatch"
                        style={{ backgroundColor: suggestionHex }}
                        aria-hidden="true"
                      />
                      <code dir="ltr">{suggestionHex}</code>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={applySuggestion}
                      >
                        {t('contrast.applySuggestion')}
                      </button>
                    </div>
                    <p className="contrast-grade-hint">
                      {t('contrast.suggestionBody', { ratio: targetText })}
                    </p>
                  </>
                ) : (
                  <>
                    <h3 className="contrast-grade-title">{t('contrast.suggestionTitle')}</h3>
                    <p className="contrast-grade-hint">
                      {t('contrast.suggestionNone', { ratio: targetText })}
                    </p>
                  </>
                )}
              </div>
            </>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <CircleAlert size={24} strokeWidth={1.8} />
              </span>
              {foregroundError && (
                <p className="kit-empty-body" role="alert">
                  {t('contrast.foregroundLabel')}: {foregroundError}
                </p>
              )}
              {backgroundError && (
                <p className="kit-empty-body" role="alert">
                  {t('contrast.backgroundLabel')}: {backgroundError}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('contrast.notice')}
      </p>
    </section>
  );
}
