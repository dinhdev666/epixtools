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
}

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

export function daysInMonth(year: number, monthIndex: number): number {
  const month = ((monthIndex % 12) + 12) % 12;
  const normalizedYear = year + Math.floor(monthIndex / 12);
  if (month === 1) return isLeapYear(normalizedYear) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month]!;
}

function utcDate(year: number, monthIndex: number, day: number): Date {
  const date = new Date(0);
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCFullYear(year, monthIndex, day);
  return date;
}

/** Build six weeks of cells starting on `firstDay` (0 = Sunday … 6 = Saturday). */
export function buildMonthGrid(year: number, monthIndex: number, firstDay: number): CalendarCell[] {
  const startOfMonth = utcDate(year, monthIndex, 1);
  const weekday = startOfMonth.getUTCDay();
  const normalizedFirst = ((firstDay % 7) + 7) % 7;
  const offset = (weekday - normalizedFirst + 7) % 7;
  const cells: CalendarCell[] = [];
  for (let index = 0; index < 42; index += 1) {
    const day = new Date(startOfMonth.getTime() + (index - offset) * 86_400_000);
    cells.push({
      year: day.getUTCFullYear(),
      monthIndex: day.getUTCMonth(),
      day: day.getUTCDate(),
      inCurrentMonth: day.getUTCFullYear() === year && day.getUTCMonth() === monthIndex,
    });
  }
  return cells;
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
