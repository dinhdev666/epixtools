import { CalendarClock, Check, CircleAlert, Clock, Copy, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import DateTimePicker from '@/components/ui/DateTimePicker';
import type { CalendarMode } from '@/lib/timestamp/calendar';
import {
  TimestampError,
  formatIsoUtc,
  formatUnixSeconds,
  formatZonedDateTime,
  parseUnixTimestamp,
  weekdayName,
} from '@/lib/timestamp/timestamp';
import type { TimestampUnit } from '@/lib/timestamp/timestamp';
import '@/styles/tool-kit.css';

interface TimestampStudioProps {
  locale: string;
  messages: Messages;
}

type RowKey = 'iso' | 'utc' | 'local' | 'weekday' | 'seconds' | 'milliseconds';

interface TimestampResult {
  epochMs: number;
  rows: Array<{ key: RowKey; label: string; value: string }>;
}

const COPY_RESET_MS = 2000;
const UNITS: ReadonlyArray<{ value: TimestampUnit; key: 'timestamp.unitAuto' | 'timestamp.unitSeconds' | 'timestamp.unitMilliseconds' }> = [
  { value: 'auto', key: 'timestamp.unitAuto' },
  { value: 'seconds', key: 'timestamp.unitSeconds' },
  { value: 'milliseconds', key: 'timestamp.unitMilliseconds' },
];

function secondsInput(epochMs: number): string {
  if (epochMs % 1000 === 0) return String(epochMs / 1000);
  return (epochMs / 1000).toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

function inputValueForUnit(epochMs: number, unit: TimestampUnit): string {
  return unit === 'seconds' ? secondsInput(epochMs) : String(epochMs);
}

function currentEpochMs(): number {
  return Date.now();
}

export default function TimestampStudio({ locale, messages }: TimestampStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [input, setInput] = useState('');
  const [unit, setUnit] = useState<TimestampUnit>('auto');
  const [pickerMode, setPickerMode] = useState<CalendarMode>('local');
  const [result, setResult] = useState<TimestampResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<RowKey | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopiedKey(null);
    setCopyFailed(false);
  }

  function buildResult(epochMs: number): TimestampResult {
    return {
      epochMs,
      rows: [
        { key: 'iso', label: t('timestamp.isoLabel'), value: formatIsoUtc(epochMs) },
        { key: 'utc', label: t('timestamp.utcLabel'), value: formatZonedDateTime(epochMs, 'UTC') },
        { key: 'local', label: t('timestamp.localLabel'), value: formatZonedDateTime(epochMs) },
        { key: 'weekday', label: t('timestamp.weekdayLabel'), value: weekdayName(epochMs, locale) },
        {
          key: 'seconds',
          label: t('timestamp.secondsLabel'),
          value: String(formatUnixSeconds(epochMs)),
        },
        {
          key: 'milliseconds',
          label: t('timestamp.millisecondsLabel'),
          value: String(epochMs),
        },
      ],
    };
  }

  function clearOutcome() {
    resetCopyFeedback();
    setResult(null);
    setError(null);
  }

  function handleInput(next: string) {
    clearOutcome();
    setInput(next);
  }

  function handleUnit(next: TimestampUnit) {
    if (next === unit) return;
    clearOutcome();
    setUnit(next);
  }

  function errorMessage(caught: unknown): string {
    if (caught instanceof TimestampError) {
      if (caught.code === 'empty') return t('timestamp.errorEmpty');
      if (caught.code === 'invalid') return t('timestamp.errorInvalid');
      if (caught.code === 'range') return t('timestamp.errorRange');
    }
    return t('timestamp.errorGeneric');
  }

  function handleConvert(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    try {
      const epochMs = parseUnixTimestamp(input, unit);
      setResult(buildResult(epochMs));
      setError(null);
    } catch (caught) {
      setResult(null);
      setError(errorMessage(caught));
    }
  }

  function handleNow() {
    resetCopyFeedback();
    const epochMs = currentEpochMs();
    setInput(inputValueForUnit(epochMs, unit));
    setResult(buildResult(epochMs));
    setError(null);
  }

  function handlePick(date: Date) {
    resetCopyFeedback();
    const epochMs = date.getTime();
    setInput(inputValueForUnit(epochMs, unit));
    setResult(buildResult(epochMs));
    setError(null);
  }

  async function handleCopy(key: RowKey, value: string) {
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

  return (
    <section className="studio glass-strong kit-studio timestamp-studio" aria-label={t('tool.timestamp.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleConvert} noValidate>
          <div className="kit-field">
            <label className="field-label" htmlFor="timestamp-input">
              {t('timestamp.inputLabel')}
            </label>
            <input
              id="timestamp-input"
              className="field-input timestamp-input"
              type="text"
              inputMode="decimal"
              dir="ltr"
              value={input}
              placeholder={t('timestamp.placeholder')}
              spellCheck={false}
              autoComplete="off"
              onChange={(event) => handleInput(event.currentTarget.value)}
            />
          </div>

          <div className="kit-switch">
            <span id="timestamp-unit-label" className="field-label kit-switch-label">
              {t('timestamp.unitLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch"
              role="group"
              aria-labelledby="timestamp-unit-label"
            >
              {UNITS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={unit === option.value}
                  onClick={() => handleUnit(option.value)}
                >
                  {t(option.key)}
                </button>
              ))}
            </div>
            <p className="field-hint kit-hint">{t('timestamp.autoHint')}</p>
          </div>

          <button type="button" className="btn btn-secondary kit-action" onClick={handleNow}>
            <Clock size={17} strokeWidth={1.9} aria-hidden="true" />
            {t('timestamp.now')}
          </button>

          <div className="timestamp-picker-section">
            <span className="field-label">{t('timestamp.pickLabel')}</span>
            <div className="timestamp-picker-mode">
              <span id="timestamp-picker-mode-label" className="sr-only">
                {t('timestamp.pickLabel')}
              </span>
              <div
                className="segmented segmented-fill kit-mode-switch"
                role="group"
                aria-labelledby="timestamp-picker-mode-label"
              >
                {(['local', 'utc'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    className="segmented-option kit-mode-option"
                    aria-pressed={pickerMode === mode}
                    onClick={() => setPickerMode(mode)}
                  >
                    {t(mode === 'local' ? 'timestamp.localLabel' : 'timestamp.utcLabel')}
                  </button>
                ))}
              </div>
              <DateTimePicker
                locale={locale}
                messages={messages}
                value={result ? new Date(result.epochMs) : null}
                mode={pickerMode}
                onChange={handlePick}
                label={t('timestamp.pickButton')}
                placeholder={t('timestamp.pickButton')}
              />
            </div>
          </div>

          <button type="submit" className="btn btn-primary kit-action">
            <CalendarClock size={17} strokeWidth={2} aria-hidden="true" />
            {t('timestamp.convert')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <CalendarClock size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('timestamp.resultTitle')}
          </h2>
          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}
          {result ? (
            <>
              <dl className="timestamp-results">
                {result.rows.map((row) => (
                  <div key={row.key} className="timestamp-row">
                    <div className="timestamp-row-copy">
                      <dt>{row.label}</dt>
                      <dd dir="ltr">{row.value}</dd>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm timestamp-copy"
                      aria-label={`${t('timestamp.copy')} ${row.label}`}
                      onClick={() => void handleCopy(row.key, row.value)}
                    >
                      {copiedKey === row.key ? (
                        <Check size={15} strokeWidth={2.2} aria-hidden="true" />
                      ) : (
                        <Copy size={15} strokeWidth={1.9} aria-hidden="true" />
                      )}
                      {copiedKey === row.key ? t('timestamp.copied') : t('timestamp.copy')}
                    </button>
                  </div>
                ))}
              </dl>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('timestamp.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <CalendarClock size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('timestamp.emptyTitle')}</p>
                <p className="kit-empty-body">{t('timestamp.emptyBody')}</p>
              </div>
            )
          )}
          <p className="kit-status" role="status" aria-live="polite">
            {copiedKey ? t('timestamp.copied') : ''}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('timestamp.notice')}
      </p>
    </section>
  );
}
