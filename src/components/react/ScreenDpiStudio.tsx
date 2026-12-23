import {
  AppWindow,
  Check,
  CircleAlert,
  Copy,
  CreditCard,
  Gauge,
  Info,
  Lightbulb,
  Monitor,
  Nfc,
  Palette,
  Ratio,
  RotateCcw,
  Ruler,
  ScanLine,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  CARD_HEIGHT_MM,
  CARD_WIDTH_DEFAULT_PX,
  CARD_WIDTH_MAX_PX,
  CARD_WIDTH_MIN_PX,
  CARD_WIDTH_MM,
  DIAGONAL_MAX_INCHES,
  DIAGONAL_MIN_INCHES,
  MISSING_VALUE,
  calibrationFromCardWidth,
  deviceResolution,
  dotPitchFromPpi,
  formatDensity,
  isValidDiagonal,
  ppiFromDiagonal,
} from '@/lib/dpi/screen';
import '@/styles/tool-dpi.css';

interface ScreenDpiStudioProps {
  locale: string;
  messages: Messages;
}

interface DisplayMetrics {
  screenWidth: number;
  screenHeight: number;
  viewportWidth: number;
  viewportHeight: number;
  dpr: number;
  colorDepth: number;
}

type CopyStatus = 'idle' | 'copied' | 'error';

/** How long the polite "Results copied" confirmation stays visible. */
const COPY_FEEDBACK_MS = 2000;

const DENSITY_DIGITS = 1;
const DOT_PITCH_DIGITS = 3;
const DIAGONAL_DISPLAY_DIGITS = 3;
const RATIO_DISPLAY_DIGITS = 3;

function createFormatter(locale: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  try {
    return new Intl.NumberFormat(locale, options);
  } catch {
    return new Intl.NumberFormat('en-US', options);
  }
}

/** Browser-reported values only; no physical density is available here. */
function readDisplayMetrics(): DisplayMetrics {
  return {
    screenWidth: window.screen.width,
    screenHeight: window.screen.height,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    dpr: window.devicePixelRatio,
    colorDepth: window.screen.colorDepth,
  };
}

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  const area = document.createElement('textarea');
  area.value = text;
  area.setAttribute('readonly', '');
  area.setAttribute('aria-hidden', 'true');
  area.tabIndex = -1;
  area.style.position = 'fixed';
  area.style.insetBlockStart = '0';
  area.style.insetInlineStart = '-9999px';
  area.style.opacity = '0';
  document.body.appendChild(area);
  try {
    area.focus();
    area.select();
    area.setSelectionRange(0, area.value.length);
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area.remove();
  }
}

async function copyPlainText(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.clipboard?.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Permission denied or an insecure context: fall through to the legacy path.
  }
  return legacyCopy(text);
}

export default function ScreenDpiStudio({ locale, messages }: ScreenDpiStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const [metrics, setMetrics] = useState<DisplayMetrics | null>(null);
  const [cardWidth, setCardWidth] = useState<number>(CARD_WIDTH_DEFAULT_PX);
  const [hasCalibrated, setHasCalibrated] = useState(false);
  const [diagonalInput, setDiagonalInput] = useState('');
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const copyButtonRef = useRef<HTMLButtonElement>(null);
  const copyTimerRef = useRef<number | null>(null);

  const integerFormatter = useMemo(
    () => createFormatter(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const ratioFormatter = useMemo(
    () => createFormatter(locale, { maximumFractionDigits: RATIO_DISPLAY_DIGITS }),
    [locale],
  );
  const diagonalFormatter = useMemo(
    () => createFormatter(locale, { maximumFractionDigits: DIAGONAL_DISPLAY_DIGITS }),
    [locale],
  );

  useEffect(() => {
    const update = () => setMetrics(readDisplayMetrics());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const estimatedDevice = useMemo(
    () =>
      metrics
        ? deviceResolution({ width: metrics.screenWidth, height: metrics.screenHeight }, metrics.dpr)
        : null,
    [metrics],
  );

  const calibration = useMemo(
    () => (metrics && hasCalibrated ? calibrationFromCardWidth(cardWidth, metrics.dpr) : null),
    [cardWidth, hasCalibrated, metrics],
  );

  const trimmedDiagonal = diagonalInput.trim();
  const parsedDiagonal = trimmedDiagonal === '' ? null : Number(trimmedDiagonal);
  const diagonalIsUsable = parsedDiagonal !== null && isValidDiagonal(parsedDiagonal);
  const diagonalError = trimmedDiagonal !== '' && !diagonalIsUsable;
  const normalizedDiagonal =
    parsedDiagonal !== null && Number.isFinite(parsedDiagonal)
      ? diagonalFormatter.format(parsedDiagonal)
      : '';
  let diagonalPpi: number | null = null;
  if (diagonalIsUsable && estimatedDevice) {
    diagonalPpi = ppiFromDiagonal(estimatedDevice.width, estimatedDevice.height, parsedDiagonal);
  }
  const diagonalDotPitch = diagonalPpi === null ? null : dotPitchFromPpi(diagonalPpi);

  const formatResolution = (width: number, height: number): string =>
    t('dpi.resolutionValue', {
      width: integerFormatter.format(width),
      height: integerFormatter.format(height),
    });
  const formatPpi = (value: number): string =>
    t('dpi.densityValue', { value: formatDensity(value, locale, DENSITY_DIGITS) });
  const formatPitch = (value: number): string =>
    t('dpi.dotPitchValue', { value: formatDensity(value, locale, DOT_PITCH_DIGITS) });

  const sliderProgress =
    ((cardWidth - CARD_WIDTH_MIN_PX) / (CARD_WIDTH_MAX_PX - CARD_WIDTH_MIN_PX)) * 100;
  const cardRadius = Math.min(26, Math.max(10, cardWidth * 0.045));

  function resetCalibration() {
    setCardWidth(CARD_WIDTH_DEFAULT_PX);
    setHasCalibrated(false);
  }

  function buildSummary(): string {
    const lines: string[] = [t('tool.dpi.name'), ''];
    if (metrics) {
      const reportedDevice = deviceResolution(
        { width: metrics.screenWidth, height: metrics.screenHeight },
        metrics.dpr,
      );
      lines.push(
        `${t('dpi.detectedTitle')}:`,
        `${t('dpi.dpr')}: ${t('dpi.dprValue', { value: ratioFormatter.format(metrics.dpr) })}`,
        `${t('dpi.screenResolution')}: ${formatResolution(metrics.screenWidth, metrics.screenHeight)}`,
        `${t('dpi.viewport')}: ${formatResolution(metrics.viewportWidth, metrics.viewportHeight)}`,
        `${t('dpi.deviceResolution')}: ${formatResolution(reportedDevice.width, reportedDevice.height)}`,
        `${t('dpi.colorDepth')}: ${t('dpi.colorDepthValue', {
          bits: integerFormatter.format(metrics.colorDepth),
        })}`,
        '',
      );
    }
    if (calibration) {
      lines.push(
        `${t('dpi.calibratedResult')}:`,
        `${t('dpi.densityLabel')}: ${formatPpi(calibration.devicePpi)}`,
        `${t('dpi.dotPitch')}: ${formatPitch(calibration.dotPitchMm)}`,
        '',
      );
    }
    if (
      diagonalIsUsable &&
      diagonalPpi !== null &&
      diagonalDotPitch !== null &&
      normalizedDiagonal !== ''
    ) {
      lines.push(
        `${t('dpi.diagonalResult', { diagonal: normalizedDiagonal })}:`,
        `${t('dpi.densityLabel')}: ${formatPpi(diagonalPpi)}`,
        `${t('dpi.dotPitch')}: ${formatPitch(diagonalDotPitch)}`,
        '',
      );
    }
    return lines.join('\n').trim();
  }

  async function handleCopy() {
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopyStatus('idle');
    const copied = await copyPlainText(buildSummary());
    if (typeof document !== 'undefined' && document.activeElement !== copyButtonRef.current) {
      copyButtonRef.current?.focus({ preventScroll: true });
    }
    if (copied) {
      setCopyStatus('copied');
      copyTimerRef.current = window.setTimeout(() => {
        copyTimerRef.current = null;
        setCopyStatus('idle');
      }, COPY_FEEDBACK_MS);
    } else {
      setCopyStatus('error');
    }
  }

  const dprValue = metrics
    ? t('dpi.dprValue', { value: ratioFormatter.format(metrics.dpr) })
    : MISSING_VALUE;
  const screenValue = metrics
    ? formatResolution(metrics.screenWidth, metrics.screenHeight)
    : MISSING_VALUE;
  const viewportValue = metrics
    ? formatResolution(metrics.viewportWidth, metrics.viewportHeight)
    : MISSING_VALUE;
  const deviceValue = estimatedDevice
    ? formatResolution(estimatedDevice.width, estimatedDevice.height)
    : MISSING_VALUE;
  const depthValue = metrics
    ? t('dpi.colorDepthValue', { bits: integerFormatter.format(metrics.colorDepth) })
    : MISSING_VALUE;
  const diagonalTitle =
    normalizedDiagonal === '' ? '' : t('dpi.diagonalResult', { diagonal: normalizedDiagonal });
  const diagonalResult =
    !diagonalError &&
    diagonalPpi !== null &&
    diagonalDotPitch !== null &&
    normalizedDiagonal !== ''
      ? { ppi: diagonalPpi, dotPitchMm: diagonalDotPitch }
      : null;

  return (
    <div
      className="studio glass-strong dpi-studio"
      role="region"
      aria-label={t('tool.dpi.name')}
    >
      <section className="dpi-detected glass-inset" aria-labelledby="dpi-detected-title">
        <div className="dpi-section-head">
          <span className="dpi-section-icon" aria-hidden="true">
            <Monitor size={19} strokeWidth={1.9} />
          </span>
          <div className="dpi-section-copy">
            <h2 id="dpi-detected-title" className="dpi-section-title">
              {t('dpi.detectedTitle')}
            </h2>
            {metrics === null && (
              <p className="dpi-detecting" role="status">
                {t('dpi.detecting')}
              </p>
            )}
          </div>
        </div>

        <dl className="dpi-metrics">
          <div className="dpi-metric dpi-dpr">
            <dt className="dpi-metric-label">
              <Ratio size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.dpr')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{dprValue}</span>
            </dd>
          </div>
          <div className="dpi-metric dpi-screen">
            <dt className="dpi-metric-label">
              <Monitor size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.screenResolution')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{screenValue}</span>
            </dd>
          </div>
          <div className="dpi-metric dpi-viewport">
            <dt className="dpi-metric-label">
              <AppWindow size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.viewport')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{viewportValue}</span>
            </dd>
          </div>
          <div className="dpi-metric dpi-device">
            <dt className="dpi-metric-label">
              <ScanLine size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.deviceResolution')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{deviceValue}</span>
            </dd>
          </div>
          <div className="dpi-metric dpi-depth">
            <dt className="dpi-metric-label">
              <Palette size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.colorDepth')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{depthValue}</span>
            </dd>
          </div>
          <div className="dpi-metric dpi-css">
            <dt className="dpi-metric-label">
              <Ruler size={14} strokeWidth={1.9} aria-hidden="true" />
              <span>{t('dpi.cssDpi')}</span>
            </dt>
            <dd className="dpi-metric-value">
              <span dir="ltr">{t('dpi.cssDpiValue')}</span>
            </dd>
          </div>
        </dl>

        <p className="dpi-detected-note">
          <Info size={15} strokeWidth={1.9} aria-hidden="true" />
          <span>{t('dpi.detectedNote')}</span>
        </p>
      </section>

      <section className="dpi-estimate" aria-labelledby="dpi-estimate-title">
        <div className="dpi-section-head">
          <span className="dpi-section-icon is-accent" aria-hidden="true">
            <Gauge size={19} strokeWidth={1.9} />
          </span>
          <div className="dpi-section-copy">
            <h2 id="dpi-estimate-title" className="dpi-section-title">
              {t('dpi.estimateTitle')}
            </h2>
            <p className="dpi-section-intro">{t('dpi.estimateIntro')}</p>
          </div>
        </div>

        <div className="dpi-methods">
          <article className="dpi-method dpi-calibrate glass-inset" aria-labelledby="dpi-calibrate-title">
            <header className="dpi-method-head">
              <span className="dpi-method-icon" aria-hidden="true">
                <CreditCard size={18} strokeWidth={1.9} />
              </span>
              <div className="dpi-method-copy">
                <h3 id="dpi-calibrate-title" className="dpi-method-title">
                  {t('dpi.calibrateTitle')}
                </h3>
                <p className="dpi-method-body">{t('dpi.calibrateBody')}</p>
              </div>
            </header>

            {/* eslint-disable jsx-a11y-x/no-noninteractive-tabindex -- the scrollable stage must be reachable by keyboard when the card is wider than the panel */}
            <div
              className="dpi-card-stage"
              role="group"
              aria-label={t('dpi.calibrateTitle')}
              tabIndex={0}
            >
              <div
                className="dpi-card"
                style={{
                  width: `${cardWidth}px`,
                  aspectRatio: `${CARD_WIDTH_MM} / ${CARD_HEIGHT_MM}`,
                  borderRadius: `${cardRadius}px`,
                }}
              >
                <div className="dpi-card-face">
                  <div className="dpi-card-top" aria-hidden="true">
                    <span className="dpi-card-chip" />
                    <Nfc className="dpi-card-nfc" size={22} strokeWidth={1.6} />
                  </div>
                  <span className="dpi-card-label">{t('dpi.cardLabel')}</span>
                </div>
              </div>
            </div>
            {/* eslint-enable jsx-a11y-x/no-noninteractive-tabindex */}

            <div className="dpi-card-controls">
              <div className="dpi-slider-head">
                <label className="field-label dpi-slider-label" htmlFor="dpi-card-range">
                  {t('dpi.sliderLabel', { width: integerFormatter.format(cardWidth) })}
                </label>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm dpi-reset"
                  onClick={resetCalibration}
                >
                  <RotateCcw size={14} strokeWidth={2} aria-hidden="true" />
                  <span>{t('dpi.calibrationReset')}</span>
                </button>
              </div>
              <input
                id="dpi-card-range"
                className="range dpi-slider"
                type="range"
                min={CARD_WIDTH_MIN_PX}
                max={CARD_WIDTH_MAX_PX}
                step={1}
                value={cardWidth}
                style={{ '--range-progress': `${sliderProgress}%` } as CSSProperties}
                onChange={(event) => {
                  setCardWidth(Number(event.target.value));
                  setHasCalibrated(true);
                }}
              />
            </div>

            <div
              className="dpi-calibration-result dpi-result"
              aria-live="polite"
              aria-atomic="true"
            >
              <p className="dpi-result-kicker">
                {calibration ? t('dpi.calibratedResult') : t('dpi.calibrateTitle')}
              </p>
              <dl className="dpi-result-grid">
                <div className="dpi-result-item">
                  <dt className="dpi-result-label">{t('dpi.densityLabel')}</dt>
                  <dd className="dpi-result-value">
                    <span dir="ltr">
                      {calibration ? formatPpi(calibration.devicePpi) : MISSING_VALUE}
                    </span>
                  </dd>
                </div>
                <div className="dpi-result-item">
                  <dt className="dpi-result-label">{t('dpi.dotPitch')}</dt>
                  <dd className="dpi-result-value">
                    <span dir="ltr">
                      {calibration ? formatPitch(calibration.dotPitchMm) : MISSING_VALUE}
                    </span>
                  </dd>
                </div>
              </dl>
            </div>
          </article>

          <article className="dpi-method dpi-diagonal glass-inset" aria-labelledby="dpi-diagonal-title">
            <header className="dpi-method-head">
              <span className="dpi-method-icon" aria-hidden="true">
                <Ruler size={18} strokeWidth={1.9} />
              </span>
              <div className="dpi-method-copy">
                <h3 id="dpi-diagonal-title" className="dpi-method-title">
                  {t('dpi.diagonalTitle')}
                </h3>
                <p className="dpi-method-body">{t('dpi.diagonalBody')}</p>
              </div>
            </header>

            <div className="dpi-diagonal-field">
              <label className="field-label dpi-diagonal-label" htmlFor="dpi-diagonal">
                {t('dpi.diagonalLabel')}
              </label>
              <input
                id="dpi-diagonal"
                className={`field-input dpi-diagonal-input${diagonalError ? ' is-invalid' : ''}`}
                type="number"
                inputMode="decimal"
                min={DIAGONAL_MIN_INCHES}
                max={DIAGONAL_MAX_INCHES}
                step={0.1}
                value={diagonalInput}
                placeholder={t('dpi.diagonalPlaceholder')}
                autoComplete="off"
                aria-invalid={diagonalError ? true : undefined}
                aria-describedby={diagonalError ? 'dpi-diagonal-error' : undefined}
                onChange={(event) => setDiagonalInput(event.target.value)}
              />
            </div>

            {diagonalError && (
              <p id="dpi-diagonal-error" className="field-error dpi-diagonal-error" role="alert">
                <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t('dpi.invalidDiagonal')}</span>
              </p>
            )}

            {diagonalResult && (
              <div className="dpi-diagonal-result dpi-result" aria-live="polite" aria-atomic="true">
                <p className="dpi-result-kicker">{diagonalTitle}</p>
                <dl className="dpi-result-grid">
                  <div className="dpi-result-item">
                    <dt className="dpi-result-label">{t('dpi.densityLabel')}</dt>
                    <dd className="dpi-result-value">
                      <span dir="ltr">{formatPpi(diagonalResult.ppi)}</span>
                    </dd>
                  </div>
                  <div className="dpi-result-item">
                    <dt className="dpi-result-label">{t('dpi.dotPitch')}</dt>
                    <dd className="dpi-result-value">
                      <span dir="ltr">{formatPitch(diagonalResult.dotPitchMm)}</span>
                    </dd>
                  </div>
                </dl>
              </div>
            )}
          </article>
        </div>

        <div className="dpi-copy-bar glass-inset">
          <p className="dpi-estimate-note">
            <Info size={15} strokeWidth={1.9} aria-hidden="true" />
            <span>{t('dpi.estimateNote')}</span>
          </p>
          <div className="dpi-copy-actions">
            <button
              ref={copyButtonRef}
              type="button"
              className="btn btn-primary dpi-copy"
              onClick={handleCopy}
            >
              {copyStatus === 'copied' ? (
                <Check size={16} strokeWidth={2.1} aria-hidden="true" />
              ) : (
                <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
              )}
              <span>{t('dpi.copySummary')}</span>
            </button>
            <p className="dpi-copy-status" role="status" aria-live="polite">
              {copyStatus === 'copied' ? t('dpi.copied') : ''}
            </p>
            {copyStatus === 'error' && (
              <p className="notice notice-danger dpi-copy-error" role="alert">
                <CircleAlert size={15} strokeWidth={2} aria-hidden="true" />
                <span>{t('dpi.copyError')}</span>
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="dpi-why glass-inset" aria-labelledby="dpi-why-title">
        <span className="dpi-why-icon" aria-hidden="true">
          <Lightbulb size={19} strokeWidth={1.9} />
        </span>
        <div className="dpi-why-copy">
          <h2 id="dpi-why-title" className="dpi-why-title">
            {t('dpi.whyTitle')}
          </h2>
          <p className="dpi-why-body">{t('dpi.whyBody')}</p>
        </div>
      </section>
    </div>
  );
}
