/**
 * Pure calendar-date math for the date difference calculator.
 *
 * Reuses the strict Gregorian calendar helpers from the age engine: dates are
 * date-only values (years 1–9999) computed on UTC midnights, so daylight
 * saving transitions never shift a result by a day.
 */

import {
  AgeError,
  addDuration,
  calendarDateToUtcDate,
  compareCalendarDates,
  diffCalendarDates,
  isValidCalendarDate,
  type CalendarDate,
} from '@/lib/age/age';

export type { CalendarDate };

export type DateDiffErrorCode = 'invalid' | 'offset' | 'overflow';

export class DateDiffError extends Error {
  readonly code: DateDiffErrorCode;

  constructor(code: DateDiffErrorCode, message?: string) {
    super(message ?? `Date difference operation failed: ${code}`);
    this.name = 'DateDiffError';
    this.code = code;
  }
}

/** Largest day offset the UI accepts (slightly more than the span of years 1–9999). */
export const MAX_DAY_OFFSET = 3_652_058;

const DAY_MS = 86_400_000;

export interface DateDiffResult {
  /** Earlier of the two dates. */
  start: CalendarDate;
  /** Later of the two dates. */
  end: CalendarDate;
  /** True when the entered end date came before the entered start date. */
  reversed: boolean;
  /** Exact elapsed calendar days between the two dates (always non-negative). */
  totalDays: number;
  weeks: number;
  days: number;
  years: number;
  months: number;
  /** Days left after subtracting whole calendar years and months. */
  calendarDays: number;
  /** Monday–Friday days in [start, end); holidays are not considered. */
  businessDays: number;
}

export type ShiftDirection = 'add' | 'subtract';

function ordinalOf(date: CalendarDate): number {
  return calendarDateToUtcDate(date).getTime() / DAY_MS;
}

function requireValidDate(date: CalendarDate, label: string): void {
  if (!isValidCalendarDate(date)) {
    throw new DateDiffError('invalid', `Invalid calendar ${label}.`);
  }
}

/**
 * Parses a strict non-negative whole-day offset. Surrounding whitespace is
 * ignored; negatives, decimals, signs, and values above MAX_DAY_OFFSET return
 * null.
 */
export function parseDayOffset(input: string): number | null {
  const trimmed = input.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value <= MAX_DAY_OFFSET ? value : null;
}

/**
 * Counts Monday–Friday days in [start, end). Returns 0 when end <= start.
 * Uses whole-week arithmetic, so multi-century ranges stay O(1).
 */
export function countBusinessDays(start: CalendarDate, end: CalendarDate): number {
  requireValidDate(start, 'start date');
  requireValidDate(end, 'end date');
  const span = ordinalOf(end) - ordinalOf(start);
  if (span <= 0) return 0;
  const fullWeeks = Math.floor(span / 7);
  const remainder = span % 7;
  // 1970-01-01 was a Thursday; 0 = Sunday … 6 = Saturday.
  const startWeekday = (((ordinalOf(start) + 4) % 7) + 7) % 7;
  let weekdays = fullWeeks * 5;
  for (let index = 0; index < remainder; index += 1) {
    const weekday = (startWeekday + index) % 7;
    if (weekday >= 1 && weekday <= 5) weekdays += 1;
  }
  return weekdays;
}

/**
 * Difference between two valid calendar dates. Reverse ranges are accepted and
 * reported with `reversed: true`; every count is the absolute distance, so
 * swapping the inputs produces the same numbers.
 */
export function dateDifference(start: CalendarDate, end: CalendarDate): DateDiffResult {
  requireValidDate(start, 'start date');
  requireValidDate(end, 'end date');
  const reversed = compareCalendarDates(start, end) > 0;
  const earlier = reversed ? end : start;
  const later = reversed ? start : end;
  const totalDays = ordinalOf(later) - ordinalOf(earlier);
  const calendar = diffCalendarDates(earlier, later);
  return {
    start: earlier,
    end: later,
    reversed,
    totalDays,
    weeks: Math.floor(totalDays / 7),
    days: totalDays % 7,
    years: calendar.years,
    months: calendar.months,
    calendarDays: calendar.days,
    businessDays: countBusinessDays(earlier, later),
  };
}

/**
 * Adds or subtracts a whole number of days from a calendar date. Throws
 * `offset` for negative, fractional, or oversized offsets and `overflow`
 * when the result leaves years 1–9999.
 */
export function shiftCalendarDays(
  date: CalendarDate,
  days: number,
  direction: ShiftDirection,
): CalendarDate {
  requireValidDate(date, 'base date');
  if (direction !== 'add' && direction !== 'subtract') {
    throw new DateDiffError('invalid', 'Direction must be add or subtract.');
  }
  if (!Number.isInteger(days) || days < 0 || days > MAX_DAY_OFFSET) {
    throw new DateDiffError('offset', 'Day offset is out of range.');
  }
  try {
    return addDuration(date, { days }, direction === 'add' ? 1 : -1);
  } catch (caught) {
    if (caught instanceof AgeError && caught.code === 'overflow') {
      throw new DateDiffError('overflow', 'Resulting date is outside years 1–9999.');
    }
    throw new DateDiffError('invalid', 'Could not shift the date.');
  }
}
