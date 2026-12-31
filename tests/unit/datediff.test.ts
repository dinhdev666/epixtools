import { describe, expect, it } from 'vitest';
import {
  DateDiffError,
  MAX_DAY_OFFSET,
  countBusinessDays,
  dateDifference,
  parseDayOffset,
  shiftCalendarDays,
  type CalendarDate,
  type DateDiffErrorCode,
} from '@/lib/datediff/datediff';

function d(year: number, month: number, day: number): CalendarDate {
  return { year, month, day };
}

function catchError(run: () => unknown, code: DateDiffErrorCode): DateDiffError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(DateDiffError);
  const error = caught as DateDiffError;
  expect(error.name).toBe('DateDiffError');
  expect(error.code).toBe(code);
  return error;
}

describe('parseDayOffset', () => {
  it('accepts non-negative whole numbers with surrounding whitespace and leading zeros', () => {
    expect(parseDayOffset('0')).toBe(0);
    expect(parseDayOffset(' 30 ')).toBe(30);
    expect(parseDayOffset('007')).toBe(7);
    expect(parseDayOffset(String(MAX_DAY_OFFSET))).toBe(MAX_DAY_OFFSET);
  });

  it('rejects empty, signed, fractional, and oversized input', () => {
    expect(parseDayOffset('')).toBeNull();
    expect(parseDayOffset('   ')).toBeNull();
    expect(parseDayOffset('-1')).toBeNull();
    expect(parseDayOffset('+1')).toBeNull();
    expect(parseDayOffset('1.5')).toBeNull();
    expect(parseDayOffset('1e3')).toBeNull();
    expect(parseDayOffset('abc')).toBeNull();
    expect(parseDayOffset('12 34')).toBeNull();
    expect(parseDayOffset(String(MAX_DAY_OFFSET + 1))).toBeNull();
    expect(parseDayOffset('99999999999999999999')).toBeNull();
  });
});

describe('dateDifference', () => {
  it('returns zeros for the same date', () => {
    const result = dateDifference(d(2024, 6, 15), d(2024, 6, 15));
    expect(result).toMatchObject({
      reversed: false,
      totalDays: 0,
      weeks: 0,
      days: 0,
      years: 0,
      months: 0,
      calendarDays: 0,
      businessDays: 0,
    });
  });

  it('splits total days into weeks and days', () => {
    const result = dateDifference(d(2024, 1, 1), d(2024, 1, 31));
    expect(result.totalDays).toBe(30);
    expect(result.weeks).toBe(4);
    expect(result.days).toBe(2);
    expect(result.reversed).toBe(false);
  });

  it('handles leap years and century rules', () => {
    expect(dateDifference(d(2024, 2, 28), d(2024, 3, 1)).totalDays).toBe(2);
    expect(dateDifference(d(2023, 2, 28), d(2023, 3, 1)).totalDays).toBe(1);
    expect(dateDifference(d(2000, 2, 28), d(2000, 3, 1)).totalDays).toBe(2);
    expect(dateDifference(d(1900, 2, 28), d(1900, 3, 1)).totalDays).toBe(1);
    expect(dateDifference(d(2024, 1, 1), d(2025, 1, 1))).toMatchObject({
      totalDays: 366,
      years: 1,
      months: 0,
      calendarDays: 0,
    });
    expect(dateDifference(d(2023, 1, 1), d(2024, 1, 1)).totalDays).toBe(365);
  });

  it('keeps calendar months whole at month ends', () => {
    expect(dateDifference(d(2024, 1, 31), d(2024, 2, 29))).toMatchObject({
      totalDays: 29,
      years: 0,
      months: 1,
      calendarDays: 0,
    });
    expect(dateDifference(d(2023, 1, 31), d(2023, 3, 1))).toMatchObject({
      totalDays: 29,
      months: 1,
      calendarDays: 1,
    });
    expect(dateDifference(d(2024, 12, 31), d(2025, 1, 1))).toMatchObject({
      totalDays: 1,
      years: 0,
      months: 0,
      calendarDays: 1,
    });
  });

  it('treats reverse ranges as absolute differences and reports the direction', () => {
    const forward = dateDifference(d(2024, 2, 1), d(2024, 3, 1));
    const reverse = dateDifference(d(2024, 3, 1), d(2024, 2, 1));
    expect(reverse.reversed).toBe(true);
    expect(forward.reversed).toBe(false);
    expect(reverse.totalDays).toBe(forward.totalDays);
    expect(reverse.totalDays).toBe(29);
    expect(reverse).toMatchObject({
      years: 0,
      months: 1,
      calendarDays: 0,
      weeks: 4,
      days: 1,
      businessDays: forward.businessDays,
    });
    expect(reverse.start).toEqual(d(2024, 2, 1));
    expect(reverse.end).toEqual(d(2024, 3, 1));
  });

  it('counts business days for forward and reverse ranges identically', () => {
    // 2024-01-01 is a Monday; 2024-01-08 is the next Monday.
    expect(dateDifference(d(2024, 1, 1), d(2024, 1, 8)).businessDays).toBe(5);
    expect(dateDifference(d(2024, 1, 8), d(2024, 1, 1)).businessDays).toBe(5);
    expect(dateDifference(d(2024, 1, 1), d(2024, 1, 1)).businessDays).toBe(0);
  });

  it('rejects invalid calendar dates', () => {
    catchError(() => dateDifference(d(2023, 2, 29), d(2024, 1, 1)), 'invalid');
    catchError(() => dateDifference(d(2024, 1, 1), d(2024, 13, 1)), 'invalid');
    catchError(() => dateDifference(d(0, 1, 1), d(2024, 1, 1)), 'invalid');
    catchError(() => dateDifference(d(2024, 1, 1), d(2024, 1, 1.5)), 'invalid');
  });
});

describe('countBusinessDays', () => {
  it('counts Monday to Friday days in [start, end)', () => {
    // Mon 2024-01-01 to Sat 2024-01-06: Mon–Fri = 5.
    expect(countBusinessDays(d(2024, 1, 1), d(2024, 1, 6))).toBe(5);
    // Sat 2024-01-06 to Sun 2024-01-07: no weekdays.
    expect(countBusinessDays(d(2024, 1, 6), d(2024, 1, 7))).toBe(0);
    // Fri 2024-01-05 to Mon 2024-01-08: Friday only.
    expect(countBusinessDays(d(2024, 1, 5), d(2024, 1, 8))).toBe(1);
    // Sunday 2024-01-07 to Monday 2024-01-08: the Monday is excluded.
    expect(countBusinessDays(d(2024, 1, 7), d(2024, 1, 8))).toBe(0);
    // Monday to Tuesday: Monday only.
    expect(countBusinessDays(d(2024, 1, 1), d(2024, 1, 2))).toBe(1);
  });

  it('returns zero for equal or reversed dates', () => {
    expect(countBusinessDays(d(2024, 1, 1), d(2024, 1, 1))).toBe(0);
    expect(countBusinessDays(d(2024, 1, 8), d(2024, 1, 1))).toBe(0);
  });

  it('scales to full years without iterating days', () => {
    // 2024 has 366 days: 52 full weeks plus Monday and Tuesday.
    expect(countBusinessDays(d(2024, 1, 1), d(2025, 1, 1))).toBe(262);
    // 2023 starts on Sunday and has 365 days: 52 weeks plus Sunday.
    expect(countBusinessDays(d(2023, 1, 1), d(2024, 1, 1))).toBe(260);
    expect(countBusinessDays(d(2000, 1, 1), d(2000, 12, 31))).toBe(260);
  });

  it('rejects invalid dates', () => {
    catchError(() => countBusinessDays(d(2023, 2, 29), d(2024, 1, 1)), 'invalid');
  });
});

describe('shiftCalendarDays', () => {
  it('adds and subtracts days across month and year boundaries', () => {
    expect(shiftCalendarDays(d(2024, 2, 28), 1, 'add')).toEqual(d(2024, 2, 29));
    expect(shiftCalendarDays(d(2023, 2, 28), 1, 'add')).toEqual(d(2023, 3, 1));
    expect(shiftCalendarDays(d(2024, 3, 1), 1, 'subtract')).toEqual(d(2024, 2, 29));
    expect(shiftCalendarDays(d(2023, 12, 31), 1, 'add')).toEqual(d(2024, 1, 1));
    expect(shiftCalendarDays(d(2024, 1, 1), 1, 'subtract')).toEqual(d(2023, 12, 31));
    expect(shiftCalendarDays(d(1900, 2, 28), 1, 'add')).toEqual(d(1900, 3, 1));
    expect(shiftCalendarDays(d(2000, 2, 28), 1, 'add')).toEqual(d(2000, 2, 29));
    expect(shiftCalendarDays(d(2024, 1, 15), 30, 'add')).toEqual(d(2024, 2, 14));
  });

  it('returns the same date for zero days', () => {
    expect(shiftCalendarDays(d(2024, 7, 4), 0, 'add')).toEqual(d(2024, 7, 4));
    expect(shiftCalendarDays(d(2024, 7, 4), 0, 'subtract')).toEqual(d(2024, 7, 4));
  });

  it('handles century spans and the supported year bounds', () => {
    // 1900 and 2100 are not leap years, so those century spans are 36,524 days.
    expect(shiftCalendarDays(d(1900, 1, 1), 36524, 'add')).toEqual(d(2000, 1, 1));
    expect(shiftCalendarDays(d(2100, 1, 1), 36525, 'subtract')).toEqual(d(2000, 1, 1));
    expect(shiftCalendarDays(d(2000, 1, 1), 36524, 'add')).toEqual(d(2099, 12, 31));
    expect(shiftCalendarDays(d(2000, 1, 1), 36525, 'add')).toEqual(d(2100, 1, 1));
    expect(shiftCalendarDays(d(9999, 12, 31), 0, 'subtract')).toEqual(d(9999, 12, 31));
    expect(shiftCalendarDays(d(1, 1, 2), 1, 'subtract')).toEqual(d(1, 1, 1));
  });

  it('throws overflow when leaving years 0001–9999', () => {
    catchError(() => shiftCalendarDays(d(9999, 12, 31), 1, 'add'), 'overflow');
    catchError(() => shiftCalendarDays(d(1, 1, 1), 1, 'subtract'), 'overflow');
    catchError(() => shiftCalendarDays(d(2024, 1, 1), MAX_DAY_OFFSET, 'add'), 'overflow');
  });

  it('throws offset for invalid day counts and invalid for bad dates', () => {
    catchError(() => shiftCalendarDays(d(2024, 1, 1), -1, 'add'), 'offset');
    catchError(() => shiftCalendarDays(d(2024, 1, 1), 1.5, 'add'), 'offset');
    catchError(() => shiftCalendarDays(d(2024, 1, 1), MAX_DAY_OFFSET + 1, 'add'), 'offset');
    catchError(() => shiftCalendarDays(d(2024, 1, 1), Number.NaN, 'add'), 'offset');
    catchError(() => shiftCalendarDays(d(2023, 2, 29), 1, 'add'), 'invalid');
    catchError(
      () => shiftCalendarDays(d(2024, 1, 1), 1, 'sideways' as unknown as 'add'),
      'invalid',
    );
  });
});
