import {
  Check,
  ChevronDown,
  CircleAlert,
  CircleCheck,
  CircleDot,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  LoaderCircle,
  Palette,
  QrCode,
  ScanLine,
  Square,
  SquareRoundCorner,
  Trash2,
  Type,
  Wifi,
} from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  QR_DEFAULT_PALETTE,
  QR_PALETTES,
  getReadableTextColor,
  hasStrongContrast,
} from '@/lib/qr/colors';
import type { QrPaletteId } from '@/lib/qr/colors';
import {
  downloadQrPng,
  downloadQrSvg,
} from '@/lib/qr/export';
import { buildWifiPayload } from '@/lib/qr/payload';
import type { WifiSecurity } from '@/lib/qr/payload';
import {
  QrRenderError,
  isValidLogoDataUrl,
  renderQrSvg,
} from '@/lib/qr/render';
import type {
  QrErrorCorrectionLevel,
  QrRenderOptions,
  QrRenderResult,
  QrShape,
} from '@/lib/qr/render';

interface QrStudioProps {
  locale: string;
  messages: Messages;
}

type ContentMode = 'text' | 'wifi';
type QrSize = 512 | 1024 | 2048;
type ExportFormat = 'png' | 'svg';

const QR_SIZES: readonly QrSize[] = [512, 1024, 2048];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;
const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

const PALETTE_LABELS: Record<QrPaletteId, TranslationKey> = {
  ink: 'qr.paletteInk',
  forest: 'qr.paletteForest',
  ember: 'qr.paletteEmber',
  ocean: 'qr.paletteOcean',
};

const SHAPE_OPTIONS: ReadonlyArray<{
  id: QrShape;
  labelKey: TranslationKey;
  icon: typeof Square;
}> = [
  { id: 'square', labelKey: 'qr.shapeSquare', icon: Square },
  { id: 'rounded', labelKey: 'qr.shapeRounded', icon: SquareRoundCorner },
  { id: 'dots', labelKey: 'qr.shapeDots', icon: CircleDot },
];

const ERROR_LEVELS: ReadonlyArray<{
  id: QrErrorCorrectionLevel;
  labelKey: TranslationKey;
}> = [
  { id: 'L', labelKey: 'qr.errorLow' },
  { id: 'M', labelKey: 'qr.errorMedium' },
  { id: 'Q', labelKey: 'qr.errorHigh' },
  { id: 'H', labelKey: 'qr.errorMaximum' },
];

const SECURITY_OPTIONS: ReadonlyArray<{
  id: WifiSecurity;
  labelKey: TranslationKey;
}> = [
  { id: 'WPA', labelKey: 'qr.wifiSecurityWpa' },
  { id: 'WEP', labelKey: 'qr.wifiSecurityWep' },
  { id: 'nopass', labelKey: 'qr.wifiSecurityNone' },
];

export default function QrStudio({ messages }: QrStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<ContentMode>('text');
  const [text, setText] = useState('');
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [security, setSecurity] = useState<WifiSecurity>('WPA');
  const [hidden, setHidden] = useState(false);

  const [foreground, setForeground] = useState(QR_DEFAULT_PALETTE.foreground);
  const [background, setBackground] = useState(QR_DEFAULT_PALETTE.background);
  const [paletteId, setPaletteId] = useState<QrPaletteId | null>(QR_DEFAULT_PALETTE.id);
  const [shape, setShape] = useState<QrShape>('rounded');
  const [errorLevel, setErrorLevel] = useState<QrErrorCorrectionLevel>('M');
  const [logo, setLogo] = useState<string | null>(null);
  const [logoError, setLogoError] = useState<TranslationKey | null>(null);

  const [exportSize, setExportSize] = useState<QrSize>(1024);
  const [exporting, setExporting] = useState<ExportFormat | null>(null);
  const [notice, setNotice] = useState<{
    kind: 'success' | 'error';
    key: TranslationKey;
  } | null>(null);

  const effectiveErrorLevel: QrErrorCorrectionLevel = logo ? 'H' : errorLevel;

  const wifiPayload = useMemo(
    () => buildWifiPayload({ ssid, password, security, hidden }),
    [ssid, password, security, hidden],
  );
  const payload = mode === 'text' ? text : wifiPayload;
  const isEmpty = mode === 'text' ? text.trim().length === 0 : ssid.trim().length === 0;

  const preview = useMemo<{
    result: QrRenderResult | null;
    error: 'too-long' | 'generate' | null;
  }>(() => {
    if (isEmpty) return { result: null, error: null };
    try {
      return {
        result: renderQrSvg({
          content: payload,
          foreground,
          background,
          shape,
          errorCorrectionLevel: effectiveErrorLevel,
          logoDataUrl: logo,
          exportSize,
          label: t('qr.previewLabel'),
        }),
        error: null,
      };
    } catch (error) {
      const code = error instanceof QrRenderError ? error.code : 'generation';
      return { result: null, error: code === 'too-long' ? 'too-long' : 'generate' };
    }
  }, [
    isEmpty,
    payload,
    foreground,
    background,
    shape,
    effectiveErrorLevel,
    logo,
    exportSize,
    t,
  ]);

  const isBusy = exporting !== null;
  const canExport = preview.result !== null && !isBusy;
  const strongContrast = hasStrongContrast(foreground, background);

  function exportOptions(): QrRenderOptions {
    return {
      content: payload,
      foreground,
      background,
      shape,
      errorCorrectionLevel: effectiveErrorLevel,
      logoDataUrl: logo,
      exportSize,
      label: t('qr.previewLabel'),
    };
  }

  function chooseTextMode() {
    setMode('text');
    setNotice(null);
  }

  function chooseWifiMode() {
    setMode('wifi');
    setNotice(null);
  }

  function choosePalette(id: QrPaletteId) {
    const palette = QR_PALETTES.find((item) => item.id === id);
    if (!palette) return;
    setForeground(palette.foreground);
    setBackground(palette.background);
    setPaletteId(palette.id);
    setNotice(null);
  }

  function handleForeground(value: string) {
    setForeground(value.toLowerCase());
    setPaletteId(null);
    setNotice(null);
  }

  function handleBackground(value: string) {
    setBackground(value.toLowerCase());
    setPaletteId(null);
    setNotice(null);
  }

  function handleLogoFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!LOGO_TYPES.includes(file.type)) {
      setLogoError('qr.logoErrorType');
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoError('qr.logoErrorSize');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const value = typeof reader.result === 'string' ? reader.result : '';
      if (!isValidLogoDataUrl(value)) {
        setLogoError('qr.logoErrorRead');
        return;
      }
      setLogo(value);
      setErrorLevel('H');
      setLogoError(null);
      setNotice(null);
    };
    reader.onerror = () => setLogoError('qr.logoErrorRead');
    reader.readAsDataURL(file);
  }

  function removeLogo() {
    setLogo(null);
    setLogoError(null);
    setNotice(null);
  }

  async function handlePngDownload() {
    if (!canExport) return;
    setExporting('png');
    setNotice(null);
    try {
      await downloadQrPng(exportOptions());
      setNotice({ kind: 'success', key: 'qr.downloaded' });
    } catch {
      setNotice({ kind: 'error', key: 'qr.downloadError' });
    } finally {
      setExporting(null);
    }
  }

  function handleSvgDownload() {
    if (!canExport) return;
    setExporting('svg');
    setNotice(null);
    try {
      downloadQrSvg(exportOptions());
      setNotice({ kind: 'success', key: 'qr.downloaded' });
    } catch {
      setNotice({ kind: 'error', key: 'qr.downloadError' });
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="studio glass-strong qr-studio" role="region" aria-label={t('qr.builderLabel')}>
      <div className="qr-grid">
        <div className="qr-controls">
          <div>
            <span className="field-label" id="qr-mode-label">
              {t('qr.modeLabel')}
            </span>
            <div className="segmented" role="group" aria-labelledby="qr-mode-label">
              <button
                type="button"
                className="segmented-option"
                aria-pressed={mode === 'text'}
                onClick={chooseTextMode}
              >
                <Type size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('qr.modeText')}
              </button>
              <button
                type="button"
                className="segmented-option"
                aria-pressed={mode === 'wifi'}
                onClick={chooseWifiMode}
              >
                <Wifi size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('qr.modeWifi')}
              </button>
            </div>
          </div>

          {mode === 'text' ? (
            <div>
              <label className="field-label" htmlFor="qr-content">
                {t('qr.contentLabel')}
              </label>
              <textarea
                id="qr-content"
                className="field-textarea"
                rows={3}
                placeholder={t('qr.contentPlaceholder')}
                value={text}
                onChange={(event) => {
                  setText(event.target.value);
                  setNotice(null);
                }}
                spellCheck={false}
                autoComplete="off"
              />
              <p className="field-hint">{t('qr.contentHint')}</p>
            </div>
          ) : (
            <div className="field-stack">
              <div>
                <label className="field-label" htmlFor="qr-wifi-ssid">
                  {t('qr.wifiNetworkLabel')}
                </label>
                <div className="input-wrap has-leading">
                  <Wifi className="input-leading" size={16} strokeWidth={1.9} aria-hidden="true" />
                  <input
                    id="qr-wifi-ssid"
                    className="field-input"
                    type="text"
                    placeholder={t('qr.wifiNetworkPlaceholder')}
                    value={ssid}
                    onChange={(event) => {
                      setSsid(event.target.value);
                      setNotice(null);
                    }}
                    autoComplete="off"
                    spellCheck={false}
                  />
                </div>
              </div>

              {security !== 'nopass' && (
                <div>
                  <label className="field-label" htmlFor="qr-wifi-password">
                    {t('qr.wifiPasswordLabel')}
                  </label>
                  <div className="input-wrap has-action">
                    <input
                      id="qr-wifi-password"
                      className="field-input"
                      type={showPassword ? 'text' : 'password'}
                      placeholder={t('qr.wifiPasswordPlaceholder')}
                      value={password}
                      onChange={(event) => {
                        setPassword(event.target.value);
                        setNotice(null);
                      }}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="input-action"
                      aria-label={
                        showPassword ? t('qr.wifiHidePassword') : t('qr.wifiShowPassword')
                      }
                      aria-pressed={showPassword}
                      title={showPassword ? t('qr.wifiHidePassword') : t('qr.wifiShowPassword')}
                      onClick={() => setShowPassword((value) => !value)}
                    >
                      {showPassword ? (
                        <EyeOff size={17} strokeWidth={1.8} aria-hidden="true" />
                      ) : (
                        <Eye size={17} strokeWidth={1.8} aria-hidden="true" />
                      )}
                    </button>
                  </div>
                  <p className="field-hint">{t('qr.wifiPasswordHint')}</p>
                </div>
              )}

              <div>
                <label className="field-label" htmlFor="qr-wifi-security">
                  {t('qr.wifiSecurityLabel')}
                </label>
                <div className="select-wrap">
                  <select
                    id="qr-wifi-security"
                    className="field-select"
                    value={security}
                    onChange={(event) => {
                      setSecurity(event.target.value as WifiSecurity);
                      setNotice(null);
                    }}
                  >
                    {SECURITY_OPTIONS.map((option) => (
                      <option key={option.id} value={option.id}>
                        {t(option.labelKey)}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={16} strokeWidth={1.9} aria-hidden="true" />
                </div>
              </div>

              <div>
                <label className="checkbox-label" htmlFor="qr-wifi-hidden">
                  <input
                    id="qr-wifi-hidden"
                    type="checkbox"
                    checked={hidden}
                    onChange={(event) => {
                      setHidden(event.target.checked);
                      setNotice(null);
                    }}
                  />
                  <span>{t('qr.wifiHiddenLabel')}</span>
                </label>
                <p className="field-hint">{t('qr.wifiHiddenHint')}</p>
              </div>
            </div>
          )}

          <div className="control-section">
            <h2 className="control-heading">
              <Palette size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('qr.designTitle')}
            </h2>

            <div className="control-subsection">
              <span className="field-label">{t('qr.colorsLabel')}</span>
              <div className="palette-row" role="group" aria-label={t('qr.colorsLabel')}>
                {QR_PALETTES.map((palette) => (
                  <button
                    key={palette.id}
                    type="button"
                    className="palette-button"
                    aria-pressed={paletteId === palette.id}
                    onClick={() => choosePalette(palette.id)}
                  >
                    <span
                      className="palette-swatch"
                      aria-hidden="true"
                      style={{
                        backgroundColor: palette.background,
                        color: getReadableTextColor(palette.background),
                      }}
                    >
                      Aa
                    </span>
                    {t(PALETTE_LABELS[palette.id])}
                  </button>
                ))}
              </div>
              <div className="color-row">
                <label className="color-field" htmlFor="qr-color-foreground">
                  <input
                    id="qr-color-foreground"
                    type="color"
                    aria-label={t('qr.foreground')}
                    value={foreground}
                    onChange={(event) => handleForeground(event.target.value)}
                  />
                  <span className="color-meta">
                    <span className="color-label">{t('qr.foreground')}</span>
                    <span className="color-hex" dir="ltr">
                      {foreground}
                    </span>
                  </span>
                </label>
                <label className="color-field" htmlFor="qr-color-background">
                  <input
                    id="qr-color-background"
                    type="color"
                    aria-label={t('qr.background')}
                    value={background}
                    onChange={(event) => handleBackground(event.target.value)}
                  />
                  <span className="color-meta">
                    <span className="color-label">{t('qr.background')}</span>
                    <span className="color-hex" dir="ltr">
                      {background}
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <div className="control-subsection">
              <span className="field-label" id="qr-shape-label">
                {t('qr.shapeLabel')}
              </span>
              <div className="choice-grid choice-grid-3" role="group" aria-labelledby="qr-shape-label">
                {SHAPE_OPTIONS.map((option) => {
                  const Icon = option.icon;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      className="choice-button"
                      aria-pressed={shape === option.id}
                      onClick={() => {
                        setShape(option.id);
                        setNotice(null);
                      }}
                    >
                      <Icon size={16} strokeWidth={1.9} aria-hidden="true" />
                      {t(option.labelKey)}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="control-subsection">
              <span className="field-label" id="qr-error-label">
                {t('qr.errorLevelLabel')}
              </span>
              <div className="choice-grid choice-grid-4" role="group" aria-labelledby="qr-error-label">
                {ERROR_LEVELS.map((option) => (
                  <button
                    key={option.id}
                    type="button"
                    className="choice-button"
                    aria-pressed={effectiveErrorLevel === option.id}
                    disabled={Boolean(logo) && option.id !== 'H'}
                    onClick={() => {
                      setErrorLevel(option.id);
                      setNotice(null);
                    }}
                  >
                    {t(option.labelKey)}
                  </button>
                ))}
              </div>
              <p className="field-hint">
                {logo ? t('qr.errorLockedHint') : t('qr.errorHint')}
              </p>
            </div>

            <div className="control-subsection">
              <span className="field-label">{t('qr.logoLabel')}</span>
              <div className="logo-row">
                {logo && (
                  <img className="logo-preview" src={logo} alt={t('qr.logoAlt')} />
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => logoInputRef.current?.click()}
                >
                  <ImagePlus size={15} strokeWidth={1.9} aria-hidden="true" />
                  {logo ? t('qr.logoChange') : t('qr.logoAdd')}
                </button>
                {logo && (
                  <button
                    type="button"
                    className="btn-icon"
                    aria-label={t('qr.logoRemove')}
                    title={t('qr.logoRemove')}
                    onClick={removeLogo}
                  >
                    <Trash2 size={16} strokeWidth={1.8} aria-hidden="true" />
                  </button>
                )}
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  hidden
                  onChange={handleLogoFile}
                />
              </div>
              <p className="field-hint">{t('qr.logoHint')}</p>
              {logoError && (
                <p className="field-error" role="alert">
                  <CircleAlert size={14} strokeWidth={2} aria-hidden="true" />
                  {t(logoError)}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="qr-preview-col">
          <div className="qr-stage">
            <div className="qr-stage-head">
              <span className="stage-label">
                <ScanLine size={15} strokeWidth={1.9} aria-hidden="true" />
                {t('qr.previewLabel')}
              </span>
              {preview.result && (
                <span
                  className={`status-chip ${strongContrast ? 'is-good' : 'is-warn'}`}
                  role="status"
                >
                  {strongContrast ? (
                    <CircleCheck size={13} strokeWidth={2} aria-hidden="true" />
                  ) : (
                    <CircleAlert size={13} strokeWidth={2} aria-hidden="true" />
                  )}
                  {strongContrast ? t('qr.contrastGood') : t('qr.contrastWarning')}
                </span>
              )}
            </div>

            {preview.result ? (
              <>
                <div
                  className="qr-output"
                  // Renderer output is sanitized: validated hex colors, escaped labels, and data-URL logos only.
                  dangerouslySetInnerHTML={{ __html: preview.result.svg }}
                />
                <p className="qr-ready">
                  <span className="qr-ready-dot" aria-hidden="true"></span>
                  {t('qr.ready')}
                </p>
              </>
            ) : preview.error ? (
              <div className="qr-error" role="alert">
                <CircleAlert size={28} strokeWidth={1.8} aria-hidden="true" />
                <p>
                  {preview.error === 'too-long'
                    ? t('qr.errorTooLong')
                    : t('qr.errorGenerate')}
                </p>
              </div>
            ) : (
              <div className="qr-placeholder">
                <span className="qr-placeholder-icon" aria-hidden="true">
                  <QrCode size={34} strokeWidth={1.45} />
                </span>
                <p className="qr-placeholder-title">{t('qr.placeholderTitle')}</p>
                <p className="qr-placeholder-hint">
                  {mode === 'text'
                    ? t('qr.placeholderHintText')
                    : t('qr.placeholderHintWifi')}
                </p>
              </div>
            )}
          </div>

          <div className="qr-export glass-inset">
            <div className="export-row">
              <span className="export-label">{t('qr.sizeLabel')}</span>
              <div className="export-sizes" role="group" aria-label={t('qr.sizeLabel')}>
                {QR_SIZES.map((size) => (
                  <button
                    key={size}
                    type="button"
                    className="size-option"
                    aria-pressed={exportSize === size}
                    disabled={isBusy}
                    onClick={() => {
                      setExportSize(size);
                      setNotice(null);
                    }}
                  >
                    {t('qr.sizeValue', { size })}
                  </button>
                ))}
              </div>
            </div>

            <div className="export-actions">
              <button
                type="button"
                className="btn btn-primary"
                disabled={!canExport}
                aria-busy={exporting === 'png'}
                onClick={handlePngDownload}
              >
                {exporting === 'png' ? (
                  <LoaderCircle className="spin" size={17} strokeWidth={2} aria-hidden="true" />
                ) : (
                  <Download size={17} strokeWidth={1.9} aria-hidden="true" />
                )}
                {exporting === 'png' ? t('qr.downloading') : t('qr.downloadPng')}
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
                {exporting === 'svg' ? t('qr.downloading') : t('qr.downloadSvg')}
              </button>
            </div>

            <p className="export-note">
              <ScanLine size={14} strokeWidth={1.9} aria-hidden="true" />
              {t('qr.scanHint')}
            </p>

            {notice && (
              <p
                className={`notice ${notice.kind === 'success' ? 'notice-success' : 'notice-danger'} export-status`}
                role={notice.kind === 'error' ? 'alert' : 'status'}
              >
                {notice.kind === 'success' ? (
                  <Check size={15} strokeWidth={2.1} aria-hidden="true" />
                ) : (
                  <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                )}
                {t(notice.key)}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
