import {
  Barcode,
  CircleAlert,
  CircleCheck,
  Download,
  Info,
  LoaderCircle,
  Palette,
  Type,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import type { TranslationVars } from '@/i18n/translate';
import { createTranslator } from '@/i18n/translate';
import {
  BARCODE_MAX_BAR_HEIGHT,
  BARCODE_MAX_SCALE,
  BARCODE_MIN_BAR_HEIGHT,
  BARCODE_MIN_SCALE,
  BarcodeError,
  createBarcodeScene,
  ean13CheckDigit,
  renderBarcodeSvg,
} from '@/lib/barcode/barcode';
import type { BarcodeOptions, BarcodeScene, BarcodeType } from '@/lib/barcode/barcode';
import { downloadBarcodePng, downloadBarcodeSvg } from '@/lib/barcode/export';
import ColorPicker from '@/components/ui/ColorPicker';
import '@/styles/tool-kit.css';
import '@/styles/tool-barcode.css';

interface BarcodeStudioProps {
  locale: string;
  messages: Messages;
}

type StudioKey = TranslationKey | `barcode.${string}` | `tool.barcode.${string}`;
type Notice = { kind: 'success' | 'error'; key: StudioKey };

function barcodeErrorKey(error: unknown): StudioKey {
  if (error instanceof BarcodeError) {
    switch (error.code) {
      case 'empty':
        return 'barcode.errorEmpty';
      case 'charset':
        return 'barcode.errorCharset';
      case 'length':
        return 'barcode.errorLength';
      case 'format':
        return 'barcode.errorFormat';
      case 'checksum':
        return 'barcode.errorChecksum';
      case 'color':
        return 'barcode.errorColor';
      case 'size':
        return 'barcode.errorSize';
      case 'too-large':
        return 'barcode.errorTooLarge';
    }
  }
  return 'barcode.errorGeneric';
}

export default function BarcodeStudio({ locale, messages }: BarcodeStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: StudioKey, vars?: TranslationVars) => translate(key as TranslationKey, vars);
  }, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const [format, setFormat] = useState<BarcodeType>('code128');
  const [data, setData] = useState('');
  const [scale, setScale] = useState(4);
  const [barHeight, setBarHeight] = useState(80);
  const [showText, setShowText] = useState(true);
  const [foreground, setForeground] = useState('#000000');
  const [background, setBackground] = useState('#ffffff');
  const [exporting, setExporting] = useState<'png' | 'svg' | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  const preview = useMemo<{
    scene: BarcodeScene | null;
    svg: string | null;
    error: StudioKey | null;
  }>(() => {
    if (data.length === 0) return { scene: null, svg: null, error: null };
    const options: BarcodeOptions = {
      type: format,
      data,
      scale,
      barHeight,
      showText,
      foreground,
      background,
    };
    try {
      return {
        scene: createBarcodeScene(options),
        svg: renderBarcodeSvg(options),
        error: null,
      };
    } catch (error) {
      return { scene: null, svg: null, error: barcodeErrorKey(error) };
    }
  }, [format, data, scale, barHeight, showText, foreground, background]);

  const eanCheckDigit = useMemo<number | null>(() => {
    if (format !== 'ean13') return null;
    const trimmed = data.trim();
    if (!/^\d{12}$/.test(trimmed)) return null;
    try {
      return ean13CheckDigit(trimmed);
    } catch {
      return null;
    }
  }, [format, data]);

  const scene = preview.scene;
  const isBusy = exporting !== null;
  const canExport = scene !== null && !isBusy;

  function currentOptions(): BarcodeOptions {
    return { type: format, data, scale, barHeight, showText, foreground, background };
  }

  function chooseFormat(next: BarcodeType) {
    if (next === format) return;
    setFormat(next);
    setData('');
    setNotice(null);
  }

  function handleData(value: string) {
    setData(value);
    setNotice(null);
  }

  async function handlePngDownload() {
    if (!canExport) return;
    setExporting('png');
    setNotice(null);
    try {
      await downloadBarcodePng(currentOptions());
      setNotice({ kind: 'success', key: 'barcode.downloaded' });
    } catch {
      setNotice({ kind: 'error', key: 'barcode.downloadError' });
    } finally {
      setExporting(null);
    }
  }

  function handleSvgDownload() {
    if (!canExport) return;
    setExporting('svg');
    setNotice(null);
    try {
      downloadBarcodeSvg(currentOptions());
      setNotice({ kind: 'success', key: 'barcode.downloaded' });
    } catch {
      setNotice({ kind: 'error', key: 'barcode.downloadError' });
    } finally {
      setExporting(null);
    }
  }

  const dataHint =
    format === 'code128' ? t('barcode.dataHintCode128') : t('barcode.dataHintEan13');
  const placeholder =
    format === 'code128'
      ? t('barcode.dataPlaceholderCode128')
      : t('barcode.dataPlaceholderEan13');
  const statusText = notice
    ? t(notice.key)
    : scene
      ? t('barcode.statusReady', { value: scene.humanText })
      : '';

  return (
    <section
      className="studio glass-strong kit-studio barcode-studio"
      aria-label={t('barcode.builderLabel')}
    >
      <div className="kit-layout is-wide-controls">
        <div className="kit-controls glass-inset">
          <div className="kit-switch">
            <span id="barcode-format-label" className="field-label kit-switch-label">
              {t('barcode.formatLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="barcode-format-label"
            >
              {(['code128', 'ean13'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={format === option}
                  onClick={() => chooseFormat(option)}
                >
                  {t(option === 'code128' ? 'barcode.formatCode128' : 'barcode.formatEan13')}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">
              {t(format === 'code128' ? 'barcode.formatHintCode128' : 'barcode.formatHintEan13')}
            </p>
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="barcode-data">
              {t('barcode.dataLabel')}
            </label>
            <div className="input-wrap has-leading">
              <Type className="input-leading" size={16} strokeWidth={1.9} aria-hidden="true" />
              <input
                id="barcode-data"
                className="field-input barcode-data-input"
                type="text"
                dir="ltr"
                inputMode={format === 'ean13' ? 'numeric' : 'text'}
                placeholder={placeholder}
                value={data}
                maxLength={format === 'ean13' ? 13 : 64}
                spellCheck={false}
                autoComplete="off"
                aria-invalid={preview.error !== null}
                aria-describedby="barcode-data-hint"
                onChange={(event) => handleData(event.currentTarget.value)}
              />
            </div>
            <p id="barcode-data-hint" className="field-hint kit-hint">
              {dataHint}
            </p>
            {eanCheckDigit !== null && (
              <p className="barcode-checkdigit" role="status">
                {t('barcode.checkDigitValue', { digit: eanCheckDigit })}
              </p>
            )}
            {preview.error && (
              <p className="field-error" role="alert">
                <CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
                {t(preview.error)}
              </p>
            )}
          </div>

          <div className="control-section">
            <h2 className="control-heading">
              <Palette size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('barcode.designTitle')}
            </h2>

            <div className="control-subsection">
              <span className="field-label">{t('barcode.colorsLabel')}</span>
              <div className="color-row">
                <div className="color-field">
                  <ColorPicker
                    id="barcode-color-foreground"
                    value={foreground}
                    label={t('barcode.foreground')}
                    messages={messages}
                    onChange={(value) => {
                      setForeground(value.toLowerCase());
                      setNotice(null);
                    }}
                  />
                  <span className="color-meta">
                    <span className="color-label">{t('barcode.foreground')}</span>
                    <span className="color-hex" dir="ltr">
                      {foreground}
                    </span>
                  </span>
                </div>
                <div className="color-field">
                  <ColorPicker
                    id="barcode-color-background"
                    value={background}
                    label={t('barcode.background')}
                    messages={messages}
                    onChange={(value) => {
                      setBackground(value.toLowerCase());
                      setNotice(null);
                    }}
                  />
                  <span className="color-meta">
                    <span className="color-label">{t('barcode.background')}</span>
                    <span className="color-hex" dir="ltr">
                      {background}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <div className="control-subsection">
              <label className="field-label" htmlFor="barcode-scale">
                {t('barcode.scaleLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="barcode-scale"
                  className="kit-range"
                  type="range"
                  min={BARCODE_MIN_SCALE}
                  max={BARCODE_MAX_SCALE}
                  step={1}
                  value={scale}
                  aria-valuetext={t('barcode.scaleValue', { value: scale })}
                  onChange={(event) => {
                    setScale(Number(event.currentTarget.value));
                    setNotice(null);
                  }}
                />
                <span className="kit-range-value">
                  {t('barcode.scaleValue', { value: scale })}
                </span>
              </div>
            </div>

            <div className="control-subsection">
              <label className="field-label" htmlFor="barcode-bar-height">
                {t('barcode.barHeightLabel')}
              </label>
              <div className="kit-range-row">
                <input
                  id="barcode-bar-height"
                  className="kit-range"
                  type="range"
                  min={BARCODE_MIN_BAR_HEIGHT}
                  max={BARCODE_MAX_BAR_HEIGHT}
                  step={4}
                  value={barHeight}
                  aria-valuetext={t('barcode.barHeightValue', { value: barHeight })}
                  onChange={(event) => {
                    setBarHeight(Number(event.currentTarget.value));
                    setNotice(null);
                  }}
                />
                <span className="kit-range-value">
                  {t('barcode.barHeightValue', { value: barHeight })}
                </span>
              </div>
            </div>

            <label className="kit-check">
              <input
                type="checkbox"
                checked={showText}
                onChange={(event) => {
                  setShowText(event.currentTarget.checked);
                  setNotice(null);
                }}
              />
              <span>{t('barcode.humanTextLabel')}</span>
            </label>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <div className="barcode-stage-head">
            <h2 className="kit-result-title">
              <Barcode size={18} strokeWidth={1.9} aria-hidden="true" />
              {t('barcode.previewLabel')}
            </h2>
            {scene && (
              <span
                className={`status-chip ${scene.lowContrast ? 'is-warn' : 'is-good'}`}
                role="status"
              >
                {scene.lowContrast ? (
                  <CircleAlert size={13} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <CircleCheck size={13} strokeWidth={2} aria-hidden="true" />
                )}
                {scene.lowContrast ? t('barcode.contrastWarning') : t('barcode.contrastGood')}
              </span>
            )}
          </div>

          {preview.svg && scene ? (
            <>
              <div
                className="barcode-output"
                // Renderer output is sanitized: validated hex colors, numeric geometry, escaped text.
                dangerouslySetInnerHTML={{ __html: preview.svg }}
              />
              <p className="barcode-meta">
                {t('barcode.exportHint', {
                  width: numbers.format(scene.widthPx),
                  height: numbers.format(scene.heightPx),
                })}
              </p>
            </>
          ) : preview.error ? (
            <div className="kit-error-box barcode-empty" role="alert">
              <CircleAlert size={24} strokeWidth={1.8} aria-hidden="true" />
              <p>{t(preview.error)}</p>
            </div>
          ) : (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Barcode size={26} strokeWidth={1.7} />
              </span>
              <p className="kit-empty-title">{t('barcode.placeholderTitle')}</p>
              <p className="kit-empty-body">{t('barcode.placeholderBody')}</p>
            </div>
          )}

          <div className="barcode-export">
            <div className="barcode-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canExport}
                aria-busy={exporting === 'png'}
                onClick={() => void handlePngDownload()}
              >
                {exporting === 'png' ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {exporting === 'png' ? t('barcode.downloading') : t('barcode.downloadPng')}
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={!canExport}
                aria-busy={exporting === 'svg'}
                onClick={handleSvgDownload}
              >
                {exporting === 'svg' ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {exporting === 'svg' ? t('barcode.downloading') : t('barcode.downloadSvg')}
              </button>
            </div>
            {notice && (
              <p
                className={`notice ${notice.kind === 'success' ? 'notice-success' : 'notice-danger'} barcode-notice`}
                role={notice.kind === 'error' ? 'alert' : 'status'}
              >
                {notice.kind === 'success' ? (
                  <CircleCheck size={15} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                )}
                {t(notice.key)}
              </p>
            )}
          </div>

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('barcode.privacyNote')}
      </p>
    </section>
  );
}
