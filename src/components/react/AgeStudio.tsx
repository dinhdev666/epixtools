import { Cake, CalendarClock, Check, CircleAlert, Copy, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import DateTimePicker from '@/components/ui/DateTimePicker';
import { writeClipboard } from '@/lib/clipboard';
import {
  AgeError,
  addDuration,
  ageOn,
  calendarDateToUtcDate,
  diffCalendarDates,
  formatCalendarDate,
  parseCalendarDate,
  todayCalendarDate,
} from '@/lib/age/age';
import type { CalendarDate, DateDuration } from '@/lib/age/age';
import { dateToWallClock } from '@/lib/timestamp/calendar';
import '@/styles/tool-kit.css';
import '@/styles/tool-age.css';

interface AgeStudioProps {
  locale: string;
  messages: Messages;
}

type AgeMode = 'age' | 'difference' | 'shift';
type ShiftDirection = 'add' | 'subtract';

type AgeResult =
  | { kind: 'age'; duration: DateDuration }
  | { kind: 'difference'; duration: DateDuration }
  | { kind: 'shift'; date: CalendarDate; weekday: string };

const COPY_RESET_MS = 2000;

export default function AgeStudio({ locale, messages }: AgeStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<AgeMode>('age');
  const [birth, setBirth] = useState('');
  const [asOf, setAsOf] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [base, setBase] = useState('');
  const [years, setYears] = useState('0');
  const [months, setMonths] = useState('0');
  const [days, setDays] = useState('0');
  const [direction, setDirection] = useState<ShiftDirection>('add');
  const [result, setResult] = useState<AgeResult | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const today = formatCalendarDate(todayCalendarDate());
      setAsOf(today);
      setEnd(today);
      setBase(today);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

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
    setCopied(false);
    setCopyFailed(false);
  }

  function clearOutcome() {
    resetCopyFeedback();
    setResult(null);
    setError(null);
  }

  function changeMode(next: AgeMode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function formatLongDate(date: CalendarDate): string {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: 'long',
      timeZone: 'UTC',
    }).format(calendarDateToUtcDate(date));
  }

  function formatDuration(duration: DateDuration): string {
    return t('age.ageResultValue', {
      years: numbers.format(duration.years),
      months: numbers.format(duration.months),
      days: numbers.format(duration.days),
    });
  }

  function errorKeyFor(caught: unknown): TranslationKey {
    if (caught instanceof AgeError) {
      if (caught.code === 'future') return 'age.errorFuture';
      if (caught.code === 'order') return 'age.errorOrder';
      if (caught.code === 'overflow') return 'age.errorOverflow';
      return 'age.errorInvalid';
    }
    return 'age.errorGeneric';
  }

  function parseOffset(raw: string): number | null {
    const trimmed = raw.trim();
    if (trimmed === '') return 0;
    if (!/^\d+$/.test(trimmed)) return null;
    const value = Number(trimmed);
    return Number.isSafeInteger(value) ? value : null;
  }

  function handleCalculate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    setResult(null);
    setError(null);

    try {
      if (mode === 'age') {
        const birthDate = parseCalendarDate(birth);
        const asOfDate = parseCalendarDate(asOf);
        if (!birthDate || !asOfDate) {
          setError('age.errorInvalid');
          return;
        }
        setResult({ kind: 'age', duration: ageOn(birthDate, asOfDate) });
        return;
      }

      if (mode === 'difference') {
        const startDate = parseCalendarDate(start);
        const endDate = parseCalendarDate(end);
        if (!startDate || !endDate) {
          setError('age.errorInvalid');
          return;
        }
        setResult({ kind: 'difference', duration: diffCalendarDates(startDate, endDate) });
        return;
      }

      const baseDate = parseCalendarDate(base);
      if (!baseDate) {
        setError('age.errorInvalid');
        return;
      }
      const offsetYears = parseOffset(years);
      const offsetMonths = parseOffset(months);
      const offsetDays = parseOffset(days);
      if (offsetYears === null || offsetMonths === null || offsetDays === null) {
        setError('age.errorOffset');
        return;
      }
      const shifted = addDuration(
        baseDate,
        { years: offsetYears, months: offsetMonths, days: offsetDays },
        direction === 'add' ? 1 : -1,
      );
      const weekday = new Intl.DateTimeFormat(locale, {
        weekday: 'long',
        timeZone: 'UTC',
      }).format(calendarDateToUtcDate(shifted));
      setResult({ kind: 'shift', date: shifted, weekday });
    } catch (caught) {
      setResult(null);
      setError(errorKeyFor(caught));
    }
  }

  function copyValueFor(current: AgeResult): string {
    if (current.kind === 'shift') return formatCalendarDate(current.date);
    return formatDuration(current.duration);
  }

  async function handleCopy() {
    if (!result) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(copyValueFor(result));
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  function renderDateField(
    id: string,
    label: string,
    value: string,
    onChange: (next: string) => void,
  ) {
    const parsed = parseCalendarDate(value);
    return (
      <div className="kit-field age-date-field">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          className="field-input age-date-input"
          type="text"
          dir="ltr"
          value={value}
          placeholder={t('age.datePlaceholder')}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            clearOutcome();
            onChange(event.currentTarget.value);
          }}
        />
        <DateTimePicker
          locale={locale}
          messages={messages}
          value={parsed ? calendarDateToUtcDate(parsed) : null}
          mode="utc"
          onChange={(date) => {
            const wall = dateToWallClock(date, 'utc');
            clearOutcome();
            onChange(
              formatCalendarDate({
                year: wall.year,
                month: wall.monthIndex + 1,
                day: wall.day,
              }),
            );
          }}
          label={`${t('age.pickDate')} — ${label}`}
          placeholder={t('age.pickDate')}
        />
      </div>
    );
  }

  const duration = result && result.kind !== 'shift' ? result.duration : null;
  const resultRows =
    result?.kind === 'age' && duration
      ? [
          { label: t('age.totalDaysLabel'), value: numbers.format(duration.totalDays) },
          {
            label: t('age.totalWeeksLabel'),
            value: numbers.format(Math.floor(duration.totalDays / 7)),
          },
          {
            label: t('age.totalMonthsLabel'),
            value: numbers.format(duration.years * 12 + duration.months),
          },
        ]
      : result?.kind === 'difference' && duration
        ? [
            { label: t('age.totalDaysLabel'), value: numbers.format(duration.totalDays) },
            {
              label: t('age.totalWeeksLabel'),
              value: numbers.format(Math.floor(duration.totalDays / 7)),
            },
            {
              label: t('age.totalMonthsLabel'),
              value: numbers.format(duration.years * 12 + duration.months),
            },
          ]
        : result?.kind === 'shift'
          ? [{ label: t('age.weekdayLabel'), value: result.weekday }]
          : [];

  return (
    <section className="studio glass-strong kit-studio age-studio" aria-label={t('tool.age.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleCalculate} noValidate>
          <div className="kit-switch">
            <span id="age-mode-label" className="field-label kit-switch-label">
              {t('age.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch age-mode-switch"
              role="group"
              aria-labelledby="age-mode-label"
            >
              {(['age', 'difference', 'shift'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option age-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => changeMode(option)}
                >
                  {t(
                    option === 'age'
                      ? 'age.modeAge'
                      : option === 'difference'
                        ? 'age.modeDifference'
                        : 'age.modeShift',
                  )}
                </button>
              ))}
            </div>
          </div>

          {mode === 'age' && (
            <div className="age-date-list">
              {renderDateField('age-birth', t('age.birthLabel'), birth, setBirth)}
              {renderDateField('age-as-of', t('age.asOfLabel'), asOf, setAsOf)}
            </div>
          )}

          {mode === 'difference' && (
            <div className="age-date-list">
              {renderDateField('age-start', t('age.startLabel'), start, setStart)}
              {renderDateField('age-end', t('age.endLabel'), end, setEnd)}
            </div>
          )}

          {mode === 'shift' && (
            <>
              <div className="age-date-list">
                {renderDateField('age-base', t('age.baseLabel'), base, setBase)}
              </div>
              <fieldset className="kit-fieldset">
                <legend className="field-label kit-legend">{t('age.offsetLabel')}</legend>
                <div className="kit-field-row">
                  {(
                    [
                      ['age-years', t('age.yearsLabel'), years, setYears],
                      ['age-months', t('age.monthsLabel'), months, setMonths],
                      ['age-days', t('age.daysLabel'), days, setDays],
                    ] as const
                  ).map(([id, label, value, setter]) => (
                    <div key={id} className="kit-field">
                      <label className="field-label" htmlFor={id}>
                        {label}
                      </label>
                      <input
                        id={id}
                        className="field-input"
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={value}
                        autoComplete="off"
                        onChange={(event) => {
                          clearOutcome();
                          setter(event.currentTarget.value);
                        }}
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
              <div className="kit-switch">
                <span id="age-direction-label" className="field-label kit-switch-label">
                  {t('age.directionLabel')}
                </span>
                <div
                  className="segmented segmented-fill kit-mode-switch"
                  role="group"
                  aria-labelledby="age-direction-label"
                >
                  {(['add', 'subtract'] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      className="segmented-option kit-mode-option"
                      aria-pressed={direction === option}
                      onClick={() => {
                        clearOutcome();
                        setDirection(option);
                      }}
                    >
                      {t(option === 'add' ? 'age.directionAdd' : 'age.directionSubtract')}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <p className="field-hint kit-hint">{t('age.dateHint')}</p>

          <button type="submit" className="btn btn-primary kit-action">
            <CalendarClock size={17} strokeWidth={2} aria-hidden="true" />
            {t('age.calculate')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Cake size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('age.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(error)}</p>
            </div>
          )}

          {result ? (
            <>
              <div className="age-result-main">
                <p className="age-result-label">
                  {t(
                    result.kind === 'age'
                      ? 'age.ageResultLabel'
                      : result.kind === 'difference'
                        ? 'age.durationLabel'
                        : 'age.resultDateLabel',
                  )}
                </p>
                <p className="age-result-value">
                  {result.kind === 'shift' ? formatLongDate(result.date) : formatDuration(result.duration)}
                </p>
                {result.kind === 'shift' && (
                  <p className="kit-result-meta" dir="ltr">
                    {formatCalendarDate(result.date)}
                  </p>
                )}
              </div>
              {resultRows.length > 0 && (
                <dl className="kit-meta-list">
                  {resultRows.map((row) => (
                    <div key={row.label} className="kit-meta-row">
                      <dt className="kit-meta-label">{row.label}</dt>
                      <dd className="kit-meta-value">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              )}
              <div className="kit-copy-row">
                <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()}>
                  {copied ? (
                    <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('common.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <Cake size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('age.emptyTitle')}</p>
                <p className="kit-empty-body">{t('age.emptyBody')}</p>
              </div>
            )
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('common.copied') : ''}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('age.notice')}
      </p>
    </section>
  );
}
