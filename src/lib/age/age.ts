/**
 * Pure calendar-date and duration math for the age calculator.
 *
 * Calendar dates are proleptic Gregorian dates with no time zone. All date
 * arithmetic runs on UTC midnights, so daylight-saving transitions never shift
 * a result by a day. Supported years are 1 through 9999.
 */

export interface CalendarDate {
  year: number;
  /** 1 = January, 12 = December. */
  month: number;
  /** 1 through the last day of the month. */
  day: number;
}

export interface DateDuration {
  years: number;
  months: number;
  days: number;
  /** Exact elapsed calendar days between the two dates. */
  totalDays: number;
}

export type AgeErrorCode = 'invalid' | 'future' | 'order' | 'overflow';

export class AgeError extends Error {
  readonly code: AgeErrorCode;

  constructor(code: AgeErrorCode, message?: string) {
    super(message ?? `Age/date operation failed: ${code}`);
    this.name = 'AgeError';
    this.code = code;
  }
}

export const MIN_CALENDAR_YEAR = 1;
export const MAX_CALENDAR_YEAR = 9999;

/** Non-negative calendar offsets. Omitted fields count as zero. */
export interface DurationOffset {
  years?: number;
  months?: number;
  days?: number;
}

const DAY_MS = 86_400_000;
const MONTHS_IN_YEAR = 12;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_LENGTHS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31] as const;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return MONTH_LENGTHS[month - 1] ?? 0;
}

export function isValidCalendarDate(date: CalendarDate): boolean {
  const { year, month, day } = date;
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return false;
  if (year < MIN_CALENDAR_YEAR || year > MAX_CALENDAR_YEAR) return false;
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

function requireValidDate(date: CalendarDate, label = 'date'): void {
  if (!isValidCalendarDate(date)) {
    throw new AgeError('invalid', `Invalid calendar ${label}.`);
  }
}

/**
 * Parses a strict `YYYY-MM-DD` date. Surrounding whitespace is ignored, but
 * non-padded fields, trailing text, invalid days, and years outside 0001–9999
 * return `null`.
 */
export function parseCalendarDate(input: string): CalendarDate | null {
  const match = DATE_PATTERN.exec(input.trim());
  if (!match) return null;
  const date: CalendarDate = {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
  return isValidCalendarDate(date) ? date : null;
}

/** Formats a valid calendar date as `YYYY-MM-DD`, padding the year to 4 digits. */
export function formatCalendarDate(date: CalendarDate): string {
  requireValidDate(date);
  const year = String(date.year).padStart(4, '0');
  const month = String(date.month).padStart(2, '0');
  const day = String(date.day).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function compareValidDates(a: CalendarDate, b: CalendarDate): -1 | 0 | 1 {
  if (a.year !== b.year) return a.year < b.year ? -1 : 1;
  if (a.month !== b.month) return a.month < b.month ? -1 : 1;
  if (a.day !== b.day) return a.day < b.day ? -1 : 1;
  return 0;
}

/** Chronological comparison: -1 when a < b, 0 when equal, 1 when a > b. */
export function compareCalendarDates(a: CalendarDate, b: CalendarDate): -1 | 0 | 1 {
  requireValidDate(a, 'start date');
  requireValidDate(b, 'end date');
  return compareValidDates(a, b);
}

/**
 * Returns a fresh `Date` at 00:00:00.000 UTC on the given calendar date.
 * Uses `setUTCFullYear` so years 1–99 are not mapped to 1901–1999.
 */
export function calendarDateToUtcDate(date: CalendarDate): Date {
  requireValidDate(date);
  const result = new Date(0);
  result.setUTCFullYear(date.year, date.month - 1, date.day);
  result.setUTCHours(0, 0, 0, 0);
  return result;
}

/** Local calendar day of `now`, for defaulting a date picker. */
export function todayCalendarDate(now: Date = new Date()): CalendarDate {
  if (Number.isNaN(now.getTime())) {
    throw new AgeError('invalid', 'Cannot read the calendar date of an invalid Date.');
  }
  const date: CalendarDate = {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
  requireValidDate(date, 'today');
  return date;
}

/** UTC midnight ordinal, in whole days since 1970-01-01. */
function ordinalOf(date: CalendarDate): number {
  return calendarDateToUtcDate(date).getTime() / DAY_MS;
}

const MIN_ORDINAL = ordinalOf({ year: MIN_CALENDAR_YEAR, month: 1, day: 1 });
const MAX_ORDINAL = ordinalOf({ year: MAX_CALENDAR_YEAR, month: 12, day: 31 });

/**
 * Shifts a valid date by `deltaMonths` and clamps the day to the target
 * month's length. Years and months share this single clamped shift so a day is
 * never clamped twice. Throws `overflow` when the target year leaves 1–9999.
 */
function tryShiftMonthsClamped(date: CalendarDate, deltaMonths: number): CalendarDate | null {
  const totalMonths = (date.year - 1) * MONTHS_IN_YEAR + (date.month - 1) + deltaMonths;
  const year = Math.floor(totalMonths / MONTHS_IN_YEAR) + 1;
  if (!Number.isFinite(totalMonths) || year < MIN_CALENDAR_YEAR || year > MAX_CALENDAR_YEAR) {
    return null;
  }
  const month = totalMonths - (year - 1) * MONTHS_IN_YEAR + 1;
  return { year, month, day: Math.min(date.day, daysInMonth(year, month)) };
}

function shiftMonthsClamped(date: CalendarDate, deltaMonths: number): CalendarDate {
  const shifted = tryShiftMonthsClamped(date, deltaMonths);
  if (!shifted) {
    throw new AgeError('overflow', 'Resulting date is outside the supported calendar range.');
  }
  return shifted;
}

/**
 * Calendar difference from `start` to `end`, requiring `start <= end`.
 *
 * Years and months are the largest whole-month shift from the original start
 * that does not pass `end` (months stay 0–11), so the day is clamped only once
 * and `addDuration(start, result, 1)` reproduces `end`. Remaining days are the
 * exact UTC ordinal difference from that shifted date. `totalDays` is always
 * the exact elapsed day count.
 */
export function diffCalendarDates(start: CalendarDate, end: CalendarDate): DateDuration {
  requireValidDate(start, 'start date');
  requireValidDate(end, 'end date');
  if (compareValidDates(start, end) > 0) {
    throw new AgeError('order', 'Start date must not be after end date.');
  }

  const totalDays = ordinalOf(end) - ordinalOf(start);

  let years = end.year - start.year;
  if (compareValidDates(shiftMonthsClamped(start, years * MONTHS_IN_YEAR), end) > 0) {
    years -= 1;
  }

  let months = (((end.month - start.month) % MONTHS_IN_YEAR) + MONTHS_IN_YEAR) % MONTHS_IN_YEAR;
  let candidate = shiftMonthsClamped(start, years * MONTHS_IN_YEAR + months);

  while (months > 0 && compareValidDates(candidate, end) > 0) {
    months -= 1;
    candidate = shiftMonthsClamped(start, years * MONTHS_IN_YEAR + months);
  }

  while (months < MONTHS_IN_YEAR - 1) {
    // A month shift beyond year 9999 can only be later than any valid end.
    const next = tryShiftMonthsClamped(start, years * MONTHS_IN_YEAR + months + 1);
    if (!next || compareValidDates(next, end) > 0) break;
    months += 1;
    candidate = next;
  }

  const days = ordinalOf(end) - ordinalOf(candidate);
  return { years, months, days, totalDays };
}

/** Age/duration on `asOf`. Throws `future` when `birth` is after `asOf`. */
export function ageOn(birth: CalendarDate, asOf: CalendarDate): DateDuration {
  requireValidDate(birth, 'birth date');
  requireValidDate(asOf, 'as-of date');
  if (compareValidDates(birth, asOf) > 0) {
    throw new AgeError('future', 'Birth date must not be after the as-of date.');
  }
  return diffCalendarDates(birth, asOf);
}

/**
 * Adds (`direction = 1`) or subtracts (`direction = -1`) a duration.
 *
 * Years and months are combined into one month shift from `date` and clamped
 * once to the target month's length. Days are then added or subtracted as
 * exact UTC calendar days, so the calendar part is always applied first.
 * Offsets must be non-negative integers; omitted offsets count as zero.
 * Throws `invalid` for bad input and `overflow` when the result leaves years
 * 1–9999.
 */
export function addDuration(date: CalendarDate, duration: DurationOffset, direction: 1 | -1): CalendarDate {
  requireValidDate(date);
  if (direction !== 1 && direction !== -1) {
    throw new AgeError('invalid', 'Direction must be 1 or -1.');
  }

  const years = duration.years ?? 0;
  const months = duration.months ?? 0;
  const days = duration.days ?? 0;
  for (const offset of [years, months, days]) {
    if (!Number.isInteger(offset) || offset < 0) {
      throw new AgeError('invalid', 'Duration offsets must be non-negative integers.');
    }
  }

  const shifted = shiftMonthsClamped(date, direction * (years * MONTHS_IN_YEAR + months));
  if (days === 0) return shifted;

  const targetOrdinal = ordinalOf(shifted) + direction * days;
  if (!Number.isFinite(targetOrdinal) || targetOrdinal < MIN_ORDINAL || targetOrdinal > MAX_ORDINAL) {
    throw new AgeError('overflow', 'Resulting date is outside the supported calendar range.');
  }

  const result = new Date(targetOrdinal * DAY_MS);
  return {
    year: result.getUTCFullYear(),
    month: result.getUTCMonth() + 1,
    day: result.getUTCDate(),
  };
}
