import { MAX_DATE_MS } from './timestamp';

export type CalendarMode = 'local' | 'utc';

export interface WallClock {
  year: number;
  /** Zero-based month, 0 = January. */
  monthIndex: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export interface CalendarCell {
  year: number;
  monthIndex: number;
  day: number;
  inCurrentMonth: boolean;
  /** False when the cell lies before or after JavaScript's representable Date range. */
  inRange: boolean;
}

const DAY_MS = 86_400_000;
const MIN_DATE_MS = -MAX_DATE_MS;

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, monthIndex: number): number {
  const month = ((monthIndex % 12) + 12) % 12;
  const normalizedYear = year + Math.floor(monthIndex / 12);
  if (month === 1) return isLeapYear(normalizedYear) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month]!;
}

/** Proleptic Gregorian days since 1970-01-01, safe for BCE and far-future years. */
function daysFromCivil(year: number, monthIndex: number, day: number): number {
  let y = year;
  const m = monthIndex + 1;
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const mp = m + (m > 2 ? -3 : 9);
  const doy = Math.floor((153 * mp + 2) / 5) + day - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

function civilFromDays(days: number): { year: number; monthIndex: number; day: number } {
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  let year = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  year += month <= 2 ? 1 : 0;
  return { year, monthIndex: month - 1, day };
}

/** Build six weeks of cells starting on `firstDay` (0 = Sunday … 6 = Saturday). */
export function buildMonthGrid(year: number, monthIndex: number, firstDay: number): CalendarCell[] {
  const firstDayNumber = daysFromCivil(year, monthIndex, 1);
  const weekday = ((firstDayNumber + 4) % 7 + 7) % 7;
  const normalizedFirst = ((firstDay % 7) + 7) % 7;
  const offset = (weekday - normalizedFirst + 7) % 7;
  const cells: CalendarCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const dayNumber = firstDayNumber + index - offset;
    const civil = civilFromDays(dayNumber);
    const ms = dayNumber * DAY_MS;
    cells.push({
      year: civil.year,
      monthIndex: civil.monthIndex,
      day: civil.day,
      inCurrentMonth: civil.year === year && civil.monthIndex === monthIndex,
      inRange: Number.isSafeInteger(ms) && ms >= MIN_DATE_MS && ms <= MAX_DATE_MS,
    });
  }
  return cells;
}

export function isMonthInRange(year: number, monthIndex: number): boolean {
  const firstDayNumber = daysFromCivil(year, monthIndex, 1);
  const lastDayNumber = daysFromCivil(year, monthIndex + 1, 1) - 1;
  return firstDayNumber * DAY_MS <= MAX_DATE_MS && lastDayNumber * DAY_MS >= MIN_DATE_MS;
}

/** A valid Date inside the requested month, clamped to the JS Date range at the extremes. */
export function referenceDateForMonth(year: number, monthIndex: number): Date {
  const last = daysInMonth(year, monthIndex);
  const preferred = [15, 1, last, 20, 10, 5, 25, 2];
  for (const day of preferred) {
    if (day < 1 || day > last) continue;
    const ms = daysFromCivil(year, monthIndex, day) * DAY_MS;
    if (ms >= MIN_DATE_MS && ms <= MAX_DATE_MS) return new Date(ms);
  }
  const firstMs = daysFromCivil(year, monthIndex, 1) * DAY_MS;
  return new Date(Math.min(MAX_DATE_MS, Math.max(MIN_DATE_MS, firstMs)));
}

export function addMonths(
  year: number,
  monthIndex: number,
  delta: number,
): { year: number; monthIndex: number } {
  const total = year * 12 + monthIndex + delta;
  const nextYear = Math.floor(total / 12);
  return { year: nextYear, monthIndex: total - nextYear * 12 };
}

export function wallClockToDate(parts: WallClock, mode: CalendarMode): Date {
  const date = new Date(0);
  if (mode === 'utc') {
    date.setUTCFullYear(parts.year, parts.monthIndex, parts.day);
    date.setUTCHours(parts.hour, parts.minute, parts.second, 0);
  } else {
    date.setFullYear(parts.year, parts.monthIndex, parts.day);
    date.setHours(parts.hour, parts.minute, parts.second, 0);
  }
  return date;
}

export function dateToWallClock(date: Date, mode: CalendarMode): WallClock {
  if (mode === 'utc') {
    return {
      year: date.getUTCFullYear(),
      monthIndex: date.getUTCMonth(),
      day: date.getUTCDate(),
      hour: date.getUTCHours(),
      minute: date.getUTCMinutes(),
      second: date.getUTCSeconds(),
    };
  }
  return {
    year: date.getFullYear(),
    monthIndex: date.getMonth(),
    day: date.getDate(),
    hour: date.getHours(),
    minute: date.getMinutes(),
    second: date.getSeconds(),
  };
}
