import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  addMonths,
  buildMonthGrid,
  dateToWallClock,
  isMonthInRange,
  referenceDateForMonth,
  wallClockToDate,
} from '@/lib/timestamp/calendar';
import type { CalendarCell, CalendarMode, WallClock } from '@/lib/timestamp/calendar';
import PickerModal from './PickerModal';
import '@/styles/pickers.css';

interface DateTimePickerProps {
  locale: string;
  messages: Messages;
  value: Date | null;
  mode: CalendarMode;
  onChange: (date: Date) => void;
  label: string;
  placeholder: string;
  disabled?: boolean;
}

type TimeField = 'hour' | 'minute' | 'second';

const pad = (value: number) => String(value).padStart(2, '0');

function localeFirstDay(locale: string): number {
  try {
    const intlLocale = new Intl.Locale(locale) as Intl.Locale & {
      weekInfo?: { firstDay?: number };
      getWeekInfo?: () => { firstDay?: number };
    };
    const info = intlLocale.weekInfo ?? intlLocale.getWeekInfo?.();
    const day = info?.firstDay;
    if (typeof day === 'number' && day >= 1 && day <= 7) return day % 7;
  } catch {
    // Fall back to Monday when Intl.Locale weekInfo is unavailable.
  }
  return 1;
}

function maxForField(field: TimeField): number {
  return field === 'hour' ? 23 : 59;
}

function textForClock(clock: WallClock): Record<TimeField, string> {
  return { hour: pad(clock.hour), minute: pad(clock.minute), second: pad(clock.second) };
}

function formatTriggerDate(date: Date, locale: string, mode: CalendarMode): string {
  const zone = mode === 'utc' ? { timeZone: 'UTC' } : {};
  if (dateToWallClock(date, mode).year <= 0) {
    return new Intl.DateTimeFormat(locale, {
      ...zone,
      era: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(date);
  }
  return new Intl.DateTimeFormat(locale, {
    ...zone,
    dateStyle: 'medium',
    timeStyle: 'medium',
  }).format(date);
}

export default function DateTimePicker({
  locale,
  messages,
  value,
  mode,
  onChange,
  label,
  placeholder,
  disabled = false,
}: DateTimePickerProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const idPrefix = useId();
  const firstDay = useMemo(() => localeFirstDay(locale), [locale]);
  const weekdayLabels = useMemo(() => {
    const formatter = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' });
    return Array.from({ length: 7 }, (_, index) => {
      const weekday = (firstDay + index) % 7;
      const reference = new Date(Date.UTC(2024, 0, 7 + weekday, 12));
      return formatter.format(reference);
    });
  }, [locale, firstDay]);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<WallClock>(() => dateToWallClock(value ?? new Date(), mode));
  const [view, setView] = useState(() => ({ year: draft.year, monthIndex: draft.monthIndex }));
  const [timeText, setTimeText] = useState<Record<TimeField, string>>(() => textForClock(draft));

  const today = dateToWallClock(new Date(), mode);
  const cells = useMemo(
    () => buildMonthGrid(view.year, view.monthIndex, firstDay),
    [view.year, view.monthIndex, firstDay],
  );
  const monthFormatter = new Intl.DateTimeFormat(locale, {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
    ...(view.year <= 0 ? { era: 'short' } : {}),
  });
  const dayFormatter = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    timeZone: 'UTC',
    ...(view.year <= 1 ? { era: 'short' } : {}),
  });
  const monthReference = referenceDateForMonth(view.year, view.monthIndex);
  const monthLabel = monthFormatter.format(monthReference);
  const previousMonth = addMonths(view.year, view.monthIndex, -1);
  const nextMonth = addMonths(view.year, view.monthIndex, 1);
  const previousYear = addMonths(view.year, view.monthIndex, -12);
  const nextYear = addMonths(view.year, view.monthIndex, 12);
  const triggerText = value ? formatTriggerDate(value, locale, mode) : placeholder;

  function openPicker() {
    if (disabled) return;
    const clock = dateToWallClock(value ?? new Date(), mode);
    setDraft(clock);
    setView({ year: clock.year, monthIndex: clock.monthIndex });
    setTimeText(textForClock(clock));
    setOpen(true);
  }

  function emit(next: WallClock): boolean {
    const date = wallClockToDate(next, mode);
    if (Number.isNaN(date.getTime())) return false;
    setDraft(next);
    onChange(date);
    return true;
  }

  function selectCell(cell: CalendarCell) {
    emit({ ...draft, year: cell.year, monthIndex: cell.monthIndex, day: cell.day });
    setView({ year: cell.year, monthIndex: cell.monthIndex });
  }

  function navigate(monthDelta: number) {
    setView((previous) => {
      const next = addMonths(previous.year, previous.monthIndex, monthDelta);
      return isMonthInRange(next.year, next.monthIndex) ? next : previous;
    });
  }

  function handleTimeChange(field: TimeField, raw: string) {
    const digits = raw.replace(/[^\d]/g, '').slice(0, 2);
    setTimeText((previous) => ({ ...previous, [field]: digits }));
    if (digits === '') return;
    const valueNumber = Number(digits);
    if (Number.isInteger(valueNumber) && valueNumber >= 0 && valueNumber <= maxForField(field)) {
      const accepted = emit({ ...draft, [field]: valueNumber });
      if (!accepted) setTimeText((previous) => ({ ...previous, [field]: pad(draft[field]) }));
    }
  }

  function handleTimeBlur(field: TimeField) {
    const digits = timeText[field];
    const valueNumber = Number(digits);
    if (
      digits === '' ||
      !Number.isInteger(valueNumber) ||
      valueNumber < 0 ||
      valueNumber > maxForField(field)
    ) {
      setTimeText((previous) => ({ ...previous, [field]: pad(draft[field]) }));
    } else {
      setTimeText((previous) => ({ ...previous, [field]: pad(valueNumber) }));
    }
  }

  function chooseToday() {
    const now = dateToWallClock(new Date(), mode);
    setDraft(now);
    setTimeText(textForClock(now));
    setView({ year: now.year, monthIndex: now.monthIndex });
    onChange(wallClockToDate(now, mode));
  }

  const timeFields: Array<{ field: TimeField; label: string; max: number }> = [
    { field: 'hour', label: t('picker.hour'), max: 23 },
    { field: 'minute', label: t('picker.minute'), max: 59 },
    { field: 'second', label: t('picker.second'), max: 59 },
  ];

  return (
    <div className="date-time-picker">
      <button
        type="button"
        className="picker-trigger date-time-trigger"
        disabled={disabled}
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
      >
        <CalendarClock size={17} strokeWidth={1.9} aria-hidden="true" />
        <span>{triggerText}</span>
      </button>
      <PickerModal
        open={open}
        onClose={() => setOpen(false)}
        label={t('picker.dateTimeDialog')}
        className="date-time-dialog"
      >
        <div className="picker-dialog-head">
          <h2>{label}</h2>
          <button
            type="button"
            className="picker-close"
            aria-label={t('common.close')}
            onClick={() => setOpen(false)}
          >
            <X size={18} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <div className="calendar-nav">
          <button
            type="button"
            className="calendar-nav-button"
            aria-label={t('picker.previousYear')}
            disabled={!isMonthInRange(previousYear.year, previousYear.monthIndex)}
            onClick={() => navigate(-12)}
          >
            <ChevronsLeft className="flip-rtl" size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calendar-nav-button"
            aria-label={t('picker.previousMonth')}
            disabled={!isMonthInRange(previousMonth.year, previousMonth.monthIndex)}
            onClick={() => navigate(-1)}
          >
            <ChevronLeft className="flip-rtl" size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <p className="calendar-month" aria-live="polite">
            {monthLabel}
          </p>
          <button
            type="button"
            className="calendar-nav-button"
            aria-label={t('picker.nextMonth')}
            disabled={!isMonthInRange(nextMonth.year, nextMonth.monthIndex)}
            onClick={() => navigate(1)}
          >
            <ChevronRight className="flip-rtl" size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="calendar-nav-button"
            aria-label={t('picker.nextYear')}
            disabled={!isMonthInRange(nextYear.year, nextYear.monthIndex)}
            onClick={() => navigate(12)}
          >
            <ChevronsRight className="flip-rtl" size={18} strokeWidth={1.9} aria-hidden="true" />
          </button>
        </div>

        <div className="calendar-weekdays" aria-hidden="true">
          {weekdayLabels.map((weekday, index) => (
            <span key={`${weekday}-${index}`}>{weekday}</span>
          ))}
        </div>
        <div className="calendar-grid" role="group" aria-label={monthLabel}>
          {cells.map((cell) => {
            const selected =
              cell.year === draft.year && cell.monthIndex === draft.monthIndex && cell.day === draft.day;
            const isToday =
              cell.year === today.year && cell.monthIndex === today.monthIndex && cell.day === today.day;
            const reference = cell.inRange
              ? wallClockToDate(
                  { year: cell.year, monthIndex: cell.monthIndex, day: cell.day, hour: 0, minute: 0, second: 0 },
                  'utc',
                )
              : null;
            return (
              <button
                key={`${cell.year}-${cell.monthIndex}-${cell.day}`}
                type="button"
                className={`calendar-day${cell.inCurrentMonth ? '' : ' is-outside'}${
                  selected ? ' is-selected' : ''
                }${isToday ? ' is-today' : ''}${cell.inRange ? '' : ' is-out-of-range'}`}
                aria-label={
                  reference
                    ? dayFormatter.format(reference)
                    : `${cell.year}-${pad(cell.monthIndex + 1)}-${pad(cell.day)}`
                }
                aria-pressed={selected}
                aria-current={isToday ? 'date' : undefined}
                disabled={!cell.inRange}
                onClick={() => selectCell(cell)}
              >
                {cell.day}
              </button>
            );
          })}
        </div>

        <div className="calendar-time">
          {timeFields.map(({ field, label: fieldLabel, max }) => {
            const digits = timeText[field];
            const numeric = Number(digits);
            const invalid =
              digits === '' || !Number.isInteger(numeric) || numeric < 0 || numeric > max;
            const inputId = `${idPrefix}-${field}`;
            return (
              <div key={field} className="time-field">
                <label htmlFor={inputId}>{fieldLabel}</label>
                <input
                  id={inputId}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  dir="ltr"
                  value={digits}
                  aria-invalid={invalid}
                  onChange={(event) => handleTimeChange(field, event.currentTarget.value)}
                  onBlur={() => handleTimeBlur(field)}
                />
              </div>
            );
          })}
        </div>

        <div className="picker-dialog-footer">
          <button type="button" className="btn btn-secondary btn-sm" onClick={chooseToday}>
            {t('picker.today')}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(false)}>
            {t('picker.done')}
          </button>
        </div>
      </PickerModal>
    </div>
  );
}
