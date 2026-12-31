import { CalendarRange, Check, CircleAlert, Copy, Info } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import DateTimePicker from '@/components/ui/DateTimePicker';
import { writeClipboard } from '@/lib/clipboard';
import {
  calendarDateToUtcDate,
  formatCalendarDate,
  parseCalendarDate,
  todayCalendarDate,
  type CalendarDate,
} from '@/lib/age/age';
import {
  DateDiffError,
  dateDifference,
  parseDayOffset,
  shiftCalendarDays,
  type DateDiffResult,
  type ShiftDirection,
} from '@/lib/datediff/datediff';
import { dateToWallClock } from '@/lib/timestamp/calendar';
import '@/styles/tool-kit.css';
import '@/styles/tool-datediff.css';

interface DateDiffStudioProps {
  locale: string;
  messages: Messages;
}

type DateDiffMode = 'difference' | 'shift';

type DateDiffOutcome =
  | { kind: 'difference'; result: DateDiffResult }
  | { kind: 'shift'; date: CalendarDate };

const COPY_RESET_MS = 2000;

export default function DateDiffStudio({ locale, messages }: DateDiffStudioProps) {
  const translate = useMemo(() => createTranslator(messages), [messages]);
  const t = (key: string, vars?: TranslationVars): string =>
    translate(key as TranslationKey, vars);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<DateDiffMode>('difference');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [base, setBase] = useState('');
  const [days, setDays] = useState('7');
  const [direction, setDirection] = useState<ShiftDirection>('add');
  const [showBusiness, setShowBusiness] = useState(true);
  const [outcome, setOutcome] = useState<DateDiffOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const today = formatCalendarDate(todayCalendarDate());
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
    setOutcome(null);
    setError(null);
  }

  function changeMode(next: DateDiffMode) {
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

  function formatWeekday(date: CalendarDate): string {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'long',
      timeZone: 'UTC',
    }).format(calendarDateToUtcDate(date));
  }

  function handleCalculate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    setOutcome(null);
    setError(null);

    if (mode === 'difference') {
      const startDate = parseCalendarDate(start);
      const endDate = parseCalendarDate(end);
      if (!startDate || !endDate) {
        setError('datediff.errorInvalid');
        return;
      }
      try {
        setOutcome({ kind: 'difference', result: dateDifference(startDate, endDate) });
      } catch {
        setError('datediff.errorInvalid');
      }
      return;
    }

    const baseDate = parseCalendarDate(base);
    if (!baseDate) {
      setError('datediff.errorInvalid');
      return;
    }
    const offset = parseDayOffset(days);
    if (offset === null) {
      setError('datediff.errorOffset');
      return;
    }
    try {
      const shifted = shiftCalendarDays(baseDate, offset, direction);
      setOutcome({ kind: 'shift', date: shifted });
    } catch (caught) {
      if (caught instanceof DateDiffError) {
        setError(
          caught.code === 'overflow'
            ? 'datediff.errorOverflow'
            : caught.code === 'offset'
              ? 'datediff.errorOffset'
              : 'datediff.errorInvalid',
        );
        return;
      }
      setError('datediff.errorGeneric');
    }
  }

  function copyValue(): string {
    if (!outcome) return '';
    if (outcome.kind === 'shift') return formatCalendarDate(outcome.date);
    return t('datediff.daysValue', { days: numbers.format(outcome.result.totalDays) });
  }

  async function handleCopy() {
    if (!outcome) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(copyValue());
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
      <div className="kit-field datediff-date-field">
        <label className="field-label" htmlFor={id}>
          {label}
        </label>
        <input
          id={id}
          className="field-input datediff-date-input"
          type="text"
          dir="ltr"
          value={value}
          placeholder={t('datediff.datePlaceholder')}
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
          label={`${t('datediff.pickDate')} — ${label}`}
          placeholder={t('datediff.pickDate')}
        />
      </div>
    );
  }

  const difference = outcome?.kind === 'difference' ? outcome.result : null;

  return (
    <section className="studio glass-strong kit-studio datediff-studio" aria-label={t('tool.datediff.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleCalculate} noValidate>
          <div className="kit-switch">
            <span id="datediff-mode-label" className="field-label kit-switch-label">
              {t('datediff.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch datediff-mode-switch"
              role="group"
              aria-labelledby="datediff-mode-label"
            >
              {(['difference', 'shift'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => changeMode(option)}
                >
                  {t(option === 'difference' ? 'datediff.modeDifference' : 'datediff.modeShift')}
                </button>
              ))}
            </div>
          </div>

          {mode === 'difference' && (
            <>
              <div className="datediff-date-list">
                {renderDateField('datediff-start', t('datediff.startLabel'), start, setStart)}
                {renderDateField('datediff-end', t('datediff.endLabel'), end, setEnd)}
              </div>
              <div className="datediff-business">
                <label className="kit-check" htmlFor="datediff-business-toggle">
                  <input
                    id="datediff-business-toggle"
                    type="checkbox"
                    checked={showBusiness}
                    onChange={(event) => setShowBusiness(event.currentTarget.checked)}
                  />
                  <span>{t('datediff.businessToggle')}</span>
                </label>
                <p className="field-hint kit-hint">{t('datediff.businessHint')}</p>
              </div>
            </>
          )}

          {mode === 'shift' && (
            <>
              <div className="datediff-date-list">
                {renderDateField('datediff-base', t('datediff.baseLabel'), base, setBase)}
              </div>
              <div className="kit-field">
                <label className="field-label" htmlFor="datediff-days">
                  {t('datediff.daysLabel')}
                </label>
                <input
                  id="datediff-days"
                  className="field-input datediff-date-input"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={days}
                  autoComplete="off"
                  onChange={(event) => {
                    clearOutcome();
                    setDays(event.currentTarget.value);
                  }}
                />
              </div>
              <div className="kit-switch">
                <span id="datediff-direction-label" className="field-label kit-switch-label">
                  {t('datediff.directionLabel')}
                </span>
                <div
                  className="segmented segmented-fill kit-mode-switch"
                  role="group"
                  aria-labelledby="datediff-direction-label"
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
                      {t(option === 'add' ? 'datediff.directionAdd' : 'datediff.directionSubtract')}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          <p className="field-hint kit-hint">{t('datediff.dateHint')}</p>

          <button type="submit" className="btn btn-primary kit-action">
            <CalendarRange size={17} strokeWidth={2} aria-hidden="true" />
            {t('datediff.calculate')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <CalendarRange size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('datediff.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          {outcome ? (
            <>
              {difference && (
                <>
                  <div className="datediff-result-main">
                    <p className="datediff-result-label">{t('datediff.totalDaysLabel')}</p>
                    <p className="datediff-result-value">
                      {t('datediff.daysValue', { days: numbers.format(difference.totalDays) })}
                    </p>
                  </div>
                  {difference.reversed && (
                    <p className="notice notice-warning kit-notice">
                      <Info size={17} strokeWidth={2} aria-hidden="true" />
                      {t('datediff.reversedNote')}
                    </p>
                  )}
                  <dl className="kit-meta-list">
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('datediff.weeksLabel')}</dt>
                      <dd className="kit-meta-value">
                        {t('datediff.weeksValue', {
                          weeks: numbers.format(difference.weeks),
                          days: numbers.format(difference.days),
                        })}
                      </dd>
                    </div>
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('datediff.calendarLabel')}</dt>
                      <dd className="kit-meta-value">
                        {t('datediff.calendarValue', {
                          years: numbers.format(difference.years),
                          months: numbers.format(difference.months),
                          days: numbers.format(difference.calendarDays),
                        })}
                      </dd>
                    </div>
                    {showBusiness && (
                      <div className="kit-meta-row">
                        <dt className="kit-meta-label">{t('datediff.businessLabel')}</dt>
                        <dd className="kit-meta-value">{numbers.format(difference.businessDays)}</dd>
                      </div>
                    )}
                  </dl>
                </>
              )}

              {outcome.kind === 'shift' && (
                <>
                  <div className="datediff-result-main">
                    <p className="datediff-result-label">{t('datediff.shiftLabel')}</p>
                    <p className="datediff-result-value">{formatLongDate(outcome.date)}</p>
                    <p className="kit-result-meta" dir="ltr">
                      {formatCalendarDate(outcome.date)}
                    </p>
                  </div>
                  <dl className="kit-meta-list">
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('datediff.isoLabel')}</dt>
                      <dd className="kit-meta-value" dir="ltr">
                        {formatCalendarDate(outcome.date)}
                      </dd>
                    </div>
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('datediff.weekdayLabel')}</dt>
                      <dd className="kit-meta-value">{formatWeekday(outcome.date)}</dd>
                    </div>
                  </dl>
                </>
              )}

              <div className="kit-copy-row">
                <button type="button" className="btn btn-secondary" onClick={() => void handleCopy()}>
                  {copied ? (
                    <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('datediff.copied') : t('datediff.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('datediff.copyError')}</p>
                </div>
              )}
            </>
          ) : (
            !error && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <CalendarRange size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('datediff.emptyTitle')}</p>
                <p className="kit-empty-body">{t('datediff.emptyBody')}</p>
              </div>
            )
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('datediff.copied') : ''}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('datediff.notice')}
      </p>
    </section>
  );
}
