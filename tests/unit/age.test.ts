import { describe, expect, it, vi } from 'vitest';
import {
  AgeError,
  MAX_CALENDAR_YEAR,
  MIN_CALENDAR_YEAR,
  addDuration,
  ageOn,
  calendarDateToUtcDate,
  compareCalendarDates,
  diffCalendarDates,
  formatCalendarDate,
  isValidCalendarDate,
  parseCalendarDate,
  todayCalendarDate,
  type AgeErrorCode,
  type CalendarDate,
} from '@/lib/age/age';

const DAY_MS = 86_400_000;

function expectAgeError(action: () => unknown, code: AgeErrorCode): void {
  let thrown: unknown;
  try {
    action();
  } catch (error) {
    thrown = error;
  }
  expect(thrown).toBeInstanceOf(AgeError);
  if (!(thrown instanceof AgeError)) return;
  expect(thrown.name).toBe('AgeError');
  expect(thrown.code).toBe(code);
}

function ordinal(date: CalendarDate): number {
  return calendarDateToUtcDate(date).getTime() / DAY_MS;
}

describe('parseCalendarDate', () => {
  it('parses strict YYYY-MM-DD dates and trims surrounding whitespace', () => {
    expect(parseCalendarDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseCalendarDate(' 2024-12-31 ')).toEqual({ year: 2024, month: 12, day: 31 });
    expect(parseCalendarDate('\t0001-01-01\n')).toEqual({ year: 1, month: 1, day: 1 });
    expect(parseCalendarDate('0099-06-15')).toEqual({ year: 99, month: 6, day: 15 });
    expect(parseCalendarDate('9999-12-31')).toEqual({ year: 9999, month: 12, day: 31 });
  });

  it('accepts February 29 only in leap years', () => {
    expect(parseCalendarDate('2000-02-29')).toEqual({ year: 2000, month: 2, day: 29 });
    expect(parseCalendarDate('2024-02-29')).toEqual({ year: 2024, month: 2, day: 29 });
    expect(parseCalendarDate('1900-02-29')).toBeNull();
    expect(parseCalendarDate('2100-02-29')).toBeNull();
    expect(parseCalendarDate('2023-02-29')).toBeNull();
  });

  it('rejects malformed, padded, trailing, and out-of-range input', () => {
    const invalid = [
      '',
      '   ',
      '2024-1-1',
      '2024-01-1',
      '2024-1-01',
      '24-01-01',
      '02024-01-01',
      '10000-01-01',
      '0000-01-01',
      '2024-00-10',
      '2024-13-01',
      '2024-01-00',
      '2024-01-32',
      '2024-04-31',
      '2024-02-30',
      '2024/01/01',
      '2024-01-01T00:00:00',
      '2024-01-01Z',
      '2024-01-01 extra',
      '2024-01-01abc',
      'x2024-01-01',
      '+2024-01-01',
      '-2024-01-01',
      '2024-01-01 00:00',
      '2024–01–01',
      '２０２４-01-01',
      '2024-01-0a',
      'NaN-NaN-NaN',
    ];
    for (const input of invalid) {
      expect(parseCalendarDate(input), input).toBeNull();
    }
  });
});

describe('formatCalendarDate and isValidCalendarDate', () => {
  it('formats dates with a four-digit padded year', () => {
    expect(formatCalendarDate({ year: 1, month: 2, day: 3 })).toBe('0001-02-03');
    expect(formatCalendarDate({ year: 99, month: 12, day: 31 })).toBe('0099-12-31');
    expect(formatCalendarDate({ year: 2024, month: 2, day: 29 })).toBe('2024-02-29');
    expect(formatCalendarDate({ year: 9999, month: 12, day: 31 })).toBe('9999-12-31');
    expect(parseCalendarDate(formatCalendarDate({ year: 7, month: 4, day: 5 }))).toEqual({
      year: 7,
      month: 4,
      day: 5,
    });
  });

  it('throws invalid when formatting an invalid date', () => {
    const invalid: CalendarDate[] = [
      { year: 0, month: 1, day: 1 },
      { year: 10000, month: 1, day: 1 },
      { year: 2024, month: 13, day: 1 },
      { year: 2024, month: 0, day: 1 },
      { year: 2024, month: 2, day: 30 },
      { year: 2023, month: 2, day: 29 },
      { year: 2024, month: 1, day: 1.5 },
      { year: Number.NaN, month: 1, day: 1 },
    ];
    for (const date of invalid) {
      expectAgeError(() => formatCalendarDate(date), 'invalid');
    }
  });

  it('validates calendar dates without throwing', () => {
    expect(MIN_CALENDAR_YEAR).toBe(1);
    expect(MAX_CALENDAR_YEAR).toBe(9999);
    expect(isValidCalendarDate({ year: 1, month: 1, day: 1 })).toBe(true);
    expect(isValidCalendarDate({ year: 9999, month: 12, day: 31 })).toBe(true);
    expect(isValidCalendarDate({ year: 2000, month: 2, day: 29 })).toBe(true);
    expect(isValidCalendarDate({ year: 2024, month: 4, day: 30 })).toBe(true);
    expect(isValidCalendarDate({ year: 1900, month: 2, day: 29 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024, month: 2, day: 30 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024, month: 4, day: 31 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024, month: 0, day: 1 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024, month: 13, day: 1 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024, month: 1, day: 0 })).toBe(false);
    expect(isValidCalendarDate({ year: 0, month: 1, day: 1 })).toBe(false);
    expect(isValidCalendarDate({ year: 10000, month: 1, day: 1 })).toBe(false);
    expect(isValidCalendarDate({ year: 2024.5, month: 1, day: 1 })).toBe(false);
    expect(isValidCalendarDate({ year: Number.NaN, month: 1, day: 1 })).toBe(false);
  });
});

describe('compareCalendarDates', () => {
  it('orders dates by year, then month, then day', () => {
    expect(compareCalendarDates({ year: 2024, month: 2, day: 29 }, { year: 2024, month: 2, day: 29 })).toBe(0);
    expect(compareCalendarDates({ year: 2023, month: 12, day: 31 }, { year: 2024, month: 1, day: 1 })).toBe(-1);
    expect(compareCalendarDates({ year: 2024, month: 1, day: 1 }, { year: 2023, month: 12, day: 31 })).toBe(1);
    expect(compareCalendarDates({ year: 2024, month: 1, day: 31 }, { year: 2024, month: 2, day: 1 })).toBe(-1);
    expect(compareCalendarDates({ year: 2024, month: 2, day: 1 }, { year: 2024, month: 1, day: 31 })).toBe(1);
    expect(compareCalendarDates({ year: 2024, month: 5, day: 6 }, { year: 2024, month: 5, day: 7 })).toBe(-1);
    expect(compareCalendarDates({ year: 2024, month: 5, day: 7 }, { year: 2024, month: 5, day: 6 })).toBe(1);
    expect(compareCalendarDates({ year: 1, month: 1, day: 1 }, { year: 9999, month: 12, day: 31 })).toBe(-1);
  });

  it('throws invalid for invalid dates', () => {
    expectAgeError(
      () => compareCalendarDates({ year: 2023, month: 2, day: 29 }, { year: 2024, month: 1, day: 1 }),
      'invalid',
    );
    expectAgeError(
      () => compareCalendarDates({ year: 2024, month: 1, day: 1 }, { year: 2024, month: 13, day: 1 }),
      'invalid',
    );
  });
});

describe('calendarDateToUtcDate', () => {
  it('maps calendar dates to midnight UTC without the two-digit year offset', () => {
    const leapDay = calendarDateToUtcDate({ year: 2024, month: 2, day: 29 });
    expect(leapDay).toBeInstanceOf(Date);
    expect(leapDay.toISOString()).toBe('2024-02-29T00:00:00.000Z');
    expect(leapDay.getTime()).toBe(Date.UTC(2024, 1, 29));

    const yearOne = calendarDateToUtcDate({ year: 1, month: 1, day: 1 });
    expect(yearOne.getUTCFullYear()).toBe(1);
    expect(yearOne.getUTCMonth()).toBe(0);
    expect(yearOne.getUTCDate()).toBe(1);
    expect(yearOne.getUTCHours()).toBe(0);
    expect(yearOne.getUTCMinutes()).toBe(0);
    expect(yearOne.getUTCSeconds()).toBe(0);
    expect(yearOne.getUTCMilliseconds()).toBe(0);

    const yearNinetyNine = calendarDateToUtcDate({ year: 99, month: 6, day: 15 });
    expect(yearNinetyNine.getUTCFullYear()).toBe(99);
    expect(yearNinetyNine.getUTCMonth()).toBe(5);
    expect(yearNinetyNine.getUTCDate()).toBe(15);

    const lastDay = calendarDateToUtcDate({ year: 9999, month: 12, day: 31 });
    expect(lastDay.toISOString()).toBe('9999-12-31T00:00:00.000Z');
  });

  it('returns a fresh Date and rejects invalid dates', () => {
    const date: CalendarDate = { year: 2024, month: 1, day: 15 };
    expect(calendarDateToUtcDate(date)).not.toBe(calendarDateToUtcDate(date));
    expectAgeError(() => calendarDateToUtcDate({ year: 2024, month: 2, day: 30 }), 'invalid');
  });
});

describe('todayCalendarDate', () => {
  it('uses local calendar parts, including around midnight', () => {
    expect(todayCalendarDate(new Date(2024, 1, 29, 23, 59, 59))).toEqual({ year: 2024, month: 2, day: 29 });
    expect(todayCalendarDate(new Date(2025, 0, 1, 0, 0, 0))).toEqual({ year: 2025, month: 1, day: 1 });
    expect(todayCalendarDate(new Date(2023, 11, 31, 12, 0, 0))).toEqual({ year: 2023, month: 12, day: 31 });
  });

  it('defaults to the local day of now', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date(2024, 1, 29, 23, 30, 0));
      expect(todayCalendarDate()).toEqual({ year: 2024, month: 2, day: 29 });
      vi.setSystemTime(new Date(2025, 0, 1, 0, 5, 0));
      expect(todayCalendarDate()).toEqual({ year: 2025, month: 1, day: 1 });
    } finally {
      vi.useRealTimers();
    }
  });

  it('throws invalid for an invalid Date', () => {
    expectAgeError(() => todayCalendarDate(new Date(Number.NaN)), 'invalid');
  });
});

describe('diffCalendarDates', () => {
  it('returns zeros for identical dates', () => {
    expect(diffCalendarDates({ year: 2020, month: 1, day: 15 }, { year: 2020, month: 1, day: 15 })).toEqual({
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
    });
    expect(diffCalendarDates({ year: 2000, month: 2, day: 29 }, { year: 2000, month: 2, day: 29 })).toEqual({
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
    });
  });

  it('decomposes month-end and leap-day spans with clamping', () => {
    const cases: Array<[CalendarDate, CalendarDate, ReturnType<typeof diffCalendarDates>]> = [
      [
        { year: 2000, month: 1, day: 31 },
        { year: 2000, month: 3, day: 1 },
        { years: 0, months: 1, days: 1, totalDays: 30 },
      ],
      [
        { year: 2001, month: 1, day: 31 },
        { year: 2001, month: 2, day: 28 },
        { years: 0, months: 1, days: 0, totalDays: 28 },
      ],
      [
        { year: 2000, month: 2, day: 29 },
        { year: 2001, month: 2, day: 28 },
        { years: 1, months: 0, days: 0, totalDays: 365 },
      ],
      [
        { year: 2020, month: 1, day: 31 },
        { year: 2020, month: 2, day: 28 },
        { years: 0, months: 0, days: 28, totalDays: 28 },
      ],
      [
        { year: 2020, month: 1, day: 31 },
        { year: 2020, month: 2, day: 29 },
        { years: 0, months: 1, days: 0, totalDays: 29 },
      ],
      [
        { year: 2021, month: 1, day: 31 },
        { year: 2021, month: 3, day: 1 },
        { years: 0, months: 1, days: 1, totalDays: 29 },
      ],
      [
        { year: 2020, month: 11, day: 30 },
        { year: 2021, month: 2, day: 28 },
        { years: 0, months: 3, days: 0, totalDays: 90 },
      ],
      [
        { year: 2020, month: 1, day: 31 },
        { year: 2020, month: 3, day: 30 },
        { years: 0, months: 1, days: 30, totalDays: 59 },
      ],
    ];
    for (const [start, end, expected] of cases) {
      expect(diffCalendarDates(start, end), `${formatCalendarDate(start)} -> ${formatCalendarDate(end)}`).toEqual(
        expected,
      );
    }
  });

  it('decomposes multi-year spans canonically from the original start date', () => {
    const cases: Array<[CalendarDate, CalendarDate, ReturnType<typeof diffCalendarDates>]> = [
      [
        { year: 2020, month: 1, day: 15 },
        { year: 2024, month: 3, day: 20 },
        { years: 4, months: 2, days: 5, totalDays: 1526 },
      ],
      [
        { year: 2000, month: 2, day: 29 },
        { year: 2024, month: 2, day: 29 },
        { years: 24, months: 0, days: 0, totalDays: 8766 },
      ],
      [
        { year: 2000, month: 2, day: 29 },
        { year: 2024, month: 2, day: 28 },
        { years: 23, months: 11, days: 30, totalDays: 8765 },
      ],
      [
        { year: 2020, month: 1, day: 31 },
        { year: 2021, month: 1, day: 30 },
        { years: 0, months: 11, days: 30, totalDays: 365 },
      ],
      [
        { year: 2020, month: 1, day: 31 },
        { year: 2021, month: 3, day: 1 },
        { years: 1, months: 1, days: 1, totalDays: 395 },
      ],
      [
        { year: 2024, month: 1, day: 1 },
        { year: 2025, month: 1, day: 1 },
        { years: 1, months: 0, days: 0, totalDays: 366 },
      ],
      [
        { year: 2019, month: 3, day: 1 },
        { year: 2020, month: 3, day: 1 },
        { years: 1, months: 0, days: 0, totalDays: 366 },
      ],
      [
        { year: 2020, month: 2, day: 29 },
        { year: 2021, month: 3, day: 1 },
        { years: 1, months: 0, days: 1, totalDays: 366 },
      ],
      [
        { year: 2020, month: 12, day: 31 },
        { year: 2021, month: 1, day: 31 },
        { years: 0, months: 1, days: 0, totalDays: 31 },
      ],
    ];
    for (const [start, end, expected] of cases) {
      expect(diffCalendarDates(start, end), `${formatCalendarDate(start)} -> ${formatCalendarDate(end)}`).toEqual(
        expected,
      );
    }
  });

  it('counts single days across month, leap-day, and year boundaries', () => {
    const cases: Array<[CalendarDate, CalendarDate]> = [
      [{ year: 2024, month: 2, day: 28 }, { year: 2024, month: 2, day: 29 }],
      [{ year: 2024, month: 2, day: 29 }, { year: 2024, month: 3, day: 1 }],
      [{ year: 2023, month: 2, day: 28 }, { year: 2023, month: 3, day: 1 }],
      [{ year: 2023, month: 12, day: 31 }, { year: 2024, month: 1, day: 1 }],
    ];
    for (const [start, end] of cases) {
      expect(diffCalendarDates(start, end)).toEqual({ years: 0, months: 0, days: 1, totalDays: 1 });
    }
  });

  it('throws order when the start is after the end', () => {
    expectAgeError(
      () => diffCalendarDates({ year: 2020, month: 1, day: 16 }, { year: 2020, month: 1, day: 15 }),
      'order',
    );
    expectAgeError(
      () => diffCalendarDates({ year: 2024, month: 1, day: 1 }, { year: 2023, month: 12, day: 31 }),
      'order',
    );
  });

  it('throws invalid for invalid dates before comparing them', () => {
    expectAgeError(
      () => diffCalendarDates({ year: 2023, month: 2, day: 29 }, { year: 2024, month: 1, day: 1 }),
      'invalid',
    );
    expectAgeError(
      () => diffCalendarDates({ year: 2024, month: 1, day: 1 }, { year: 2024, month: 13, day: 1 }),
      'invalid',
    );
    expectAgeError(
      () => diffCalendarDates({ year: 2024, month: 1, day: 32 }, { year: 2024, month: 1, day: 1 }),
      'invalid',
    );
  });

  it('stays consistent with UTC ordinals and round-trips through addDuration', () => {
    const dates: CalendarDate[] = [
      { year: 1, month: 1, day: 1 },
      { year: 1, month: 12, day: 31 },
      { year: 4, month: 2, day: 29 },
      { year: 99, month: 12, day: 31 },
      { year: 100, month: 3, day: 1 },
      { year: 400, month: 2, day: 29 },
      { year: 1900, month: 2, day: 28 },
      { year: 2000, month: 1, day: 31 },
      { year: 2000, month: 2, day: 29 },
      { year: 2001, month: 2, day: 28 },
      { year: 2019, month: 3, day: 1 },
      { year: 2020, month: 1, day: 31 },
      { year: 2020, month: 2, day: 29 },
      { year: 2020, month: 12, day: 31 },
      { year: 2021, month: 1, day: 30 },
      { year: 2021, month: 3, day: 31 },
      { year: 2023, month: 12, day: 31 },
      { year: 2024, month: 1, day: 1 },
      { year: 2024, month: 2, day: 28 },
      { year: 2024, month: 2, day: 29 },
      { year: 2024, month: 3, day: 1 },
      { year: 9999, month: 12, day: 31 },
    ];
    for (const year of [1, 4, 1900, 2000, 2019, 2020, 2021, 2023, 2024, 2100, 9998, 9999]) {
      for (const month of [1, 2, 3, 4, 6, 12]) {
        for (const day of [1, 28, 29, 30, 31]) {
          const date: CalendarDate = { year, month, day };
          if (isValidCalendarDate(date)) dates.push(date);
        }
      }
    }

    for (const start of dates) {
      for (const end of dates) {
        if (compareCalendarDates(start, end) > 0) continue;
        const result = diffCalendarDates(start, end);
        const label = `${formatCalendarDate(start)} -> ${formatCalendarDate(end)}`;
        expect(Number.isInteger(result.years), label).toBe(true);
        expect(Number.isInteger(result.months), label).toBe(true);
        expect(Number.isInteger(result.days), label).toBe(true);
        expect(result.years, label).toBeGreaterThanOrEqual(0);
        expect(result.months, label).toBeGreaterThanOrEqual(0);
        expect(result.months, label).toBeLessThan(12);
        expect(result.days, label).toBeGreaterThanOrEqual(0);
        expect(result.days, label).toBeLessThanOrEqual(30);
        expect(result.totalDays, label).toBe(ordinal(end) - ordinal(start));
        expect(result.totalDays, label).toBeGreaterThanOrEqual(0);
        expect(
          addDuration(start, { years: result.years, months: result.months, days: result.days }, 1),
          label,
        ).toEqual(end);
      }
    }
  });

  it('does not mutate its inputs', () => {
    const start: CalendarDate = { year: 2000, month: 1, day: 31 };
    const end: CalendarDate = { year: 2000, month: 3, day: 1 };
    diffCalendarDates(start, end);
    expect(start).toEqual({ year: 2000, month: 1, day: 31 });
    expect(end).toEqual({ year: 2000, month: 3, day: 1 });
  });
});

describe('ageOn', () => {
  it('computes age from birth date to as-of date, including leap-day births', () => {
    expect(ageOn({ year: 2000, month: 2, day: 29 }, { year: 2024, month: 2, day: 28 })).toEqual({
      years: 23,
      months: 11,
      days: 30,
      totalDays: 8765,
    });
    expect(ageOn({ year: 2000, month: 2, day: 29 }, { year: 2024, month: 2, day: 29 })).toEqual({
      years: 24,
      months: 0,
      days: 0,
      totalDays: 8766,
    });
    expect(ageOn({ year: 2000, month: 2, day: 29 }, { year: 2024, month: 3, day: 1 })).toEqual({
      years: 24,
      months: 0,
      days: 1,
      totalDays: 8767,
    });
    expect(ageOn({ year: 1990, month: 5, day: 15 }, { year: 2024, month: 5, day: 14 })).toEqual({
      years: 33,
      months: 11,
      days: 29,
      totalDays: 12418,
    });
    expect(ageOn({ year: 1990, month: 5, day: 15 }, { year: 2024, month: 5, day: 15 })).toEqual({
      years: 34,
      months: 0,
      days: 0,
      totalDays: 12419,
    });
  });

  it('returns zeros on the birth date', () => {
    expect(ageOn({ year: 2024, month: 2, day: 29 }, { year: 2024, month: 2, day: 29 })).toEqual({
      years: 0,
      months: 0,
      days: 0,
      totalDays: 0,
    });
  });

  it('throws future when the birth date is after the as-of date', () => {
    expectAgeError(
      () => ageOn({ year: 2024, month: 1, day: 2 }, { year: 2024, month: 1, day: 1 }),
      'future',
    );
    expectAgeError(
      () => ageOn({ year: 2024, month: 2, day: 29 }, { year: 2024, month: 2, day: 28 }),
      'future',
    );
  });

  it('throws invalid for invalid birth or as-of dates', () => {
    expectAgeError(
      () => ageOn({ year: 2023, month: 2, day: 29 }, { year: 2024, month: 1, day: 1 }),
      'invalid',
    );
    expectAgeError(
      () => ageOn({ year: 2000, month: 1, day: 1 }, { year: 2024, month: 13, day: 1 }),
      'invalid',
    );
  });
});

describe('addDuration', () => {
  it('adds and subtracts years, clamping leap days', () => {
    expect(addDuration({ year: 2020, month: 2, day: 29 }, { years: 1 }, 1)).toEqual({
      year: 2021,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2020, month: 2, day: 29 }, { years: 4 }, 1)).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    });
    expect(addDuration({ year: 2024, month: 2, day: 29 }, { years: 1 }, -1)).toEqual({
      year: 2023,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2024, month: 2, day: 29 }, { years: 4 }, -1)).toEqual({
      year: 2020,
      month: 2,
      day: 29,
    });
  });

  it('adds and subtracts months, clamping to the target month length', () => {
    expect(addDuration({ year: 2020, month: 1, day: 31 }, { months: 1 }, 1)).toEqual({
      year: 2020,
      month: 2,
      day: 29,
    });
    expect(addDuration({ year: 2021, month: 1, day: 31 }, { months: 1 }, 1)).toEqual({
      year: 2021,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2021, month: 3, day: 31 }, { months: 1 }, -1)).toEqual({
      year: 2021,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2020, month: 3, day: 31 }, { months: 1 }, -1)).toEqual({
      year: 2020,
      month: 2,
      day: 29,
    });
    expect(addDuration({ year: 2020, month: 12, day: 31 }, { months: 1 }, 1)).toEqual({
      year: 2021,
      month: 1,
      day: 31,
    });
    expect(addDuration({ year: 2020, month: 1, day: 31 }, { months: 13 }, 1)).toEqual({
      year: 2021,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2020, month: 3, day: 31 }, { months: 13 }, -1)).toEqual({
      year: 2019,
      month: 2,
      day: 28,
    });
  });

  it('combines years and months into one clamped month shift', () => {
    expect(addDuration({ year: 2000, month: 2, day: 29 }, { years: 1, months: 1 }, 1)).toEqual({
      year: 2001,
      month: 3,
      day: 29,
    });
    expect(addDuration({ year: 2001, month: 3, day: 29 }, { years: 1, months: 1 }, -1)).toEqual({
      year: 2000,
      month: 2,
      day: 29,
    });
    expect(addDuration({ year: 2024, month: 1, day: 31 }, { years: 1, months: 1 }, 1)).toEqual({
      year: 2025,
      month: 2,
      day: 28,
    });
  });

  it('applies the month shift before adding or subtracting days', () => {
    expect(addDuration({ year: 2020, month: 1, day: 31 }, { months: 1, days: 1 }, 1)).toEqual({
      year: 2020,
      month: 3,
      day: 1,
    });
    expect(addDuration({ year: 2020, month: 3, day: 1 }, { months: 1, days: 1 }, -1)).toEqual({
      year: 2020,
      month: 1,
      day: 31,
    });
    expect(addDuration({ year: 2023, month: 12, day: 31 }, { days: 1 }, 1)).toEqual({
      year: 2024,
      month: 1,
      day: 1,
    });
    expect(addDuration({ year: 2024, month: 3, day: 1 }, { days: 1 }, -1)).toEqual({
      year: 2024,
      month: 2,
      day: 29,
    });
    expect(addDuration({ year: 2023, month: 3, day: 1 }, { days: 1 }, -1)).toEqual({
      year: 2023,
      month: 2,
      day: 28,
    });
    expect(addDuration({ year: 2024, month: 2, day: 28 }, { days: 2 }, 1)).toEqual({
      year: 2024,
      month: 3,
      day: 1,
    });
    expect(addDuration({ year: 2024, month: 1, day: 1 }, { days: 366 }, 1)).toEqual({
      year: 2025,
      month: 1,
      day: 1,
    });
    expect(addDuration({ year: 2023, month: 1, day: 1 }, { days: 365 }, 1)).toEqual({
      year: 2024,
      month: 1,
      day: 1,
    });
  });

  it('returns the same calendar date for empty or zero offsets', () => {
    const date: CalendarDate = { year: 2024, month: 2, day: 29 };
    expect(addDuration(date, {}, 1)).toEqual(date);
    expect(addDuration(date, { years: 0, months: 0, days: 0 }, -1)).toEqual(date);
    expect(addDuration(date, { years: 0, months: 0, days: 0 }, 1)).toEqual(date);
    expect(addDuration(date, {}, 1)).not.toBe(date);
    expect(date).toEqual({ year: 2024, month: 2, day: 29 });
  });

  it('accepts the first and last supported calendar dates', () => {
    expect(addDuration({ year: 1, month: 1, day: 1 }, { years: 9998, months: 11, days: 30 }, 1)).toEqual({
      year: 9999,
      month: 12,
      day: 31,
    });
    expect(addDuration({ year: 9999, month: 12, day: 31 }, { days: 1 }, -1)).toEqual({
      year: 9999,
      month: 12,
      day: 30,
    });
    expect(addDuration({ year: 1, month: 1, day: 2 }, { days: 1 }, -1)).toEqual({
      year: 1,
      month: 1,
      day: 1,
    });
    expect(addDuration({ year: 9999, month: 12, day: 31 }, { months: 1 }, -1)).toEqual({
      year: 9999,
      month: 11,
      day: 30,
    });
  });

  it('throws overflow when the result leaves the supported year range', () => {
    expectAgeError(() => addDuration({ year: 9999, month: 12, day: 31 }, { days: 1 }, 1), 'overflow');
    expectAgeError(() => addDuration({ year: 1, month: 1, day: 1 }, { days: 1 }, -1), 'overflow');
    expectAgeError(() => addDuration({ year: 9999, month: 12, day: 31 }, { months: 1 }, 1), 'overflow');
    expectAgeError(() => addDuration({ year: 1, month: 1, day: 1 }, { months: 1 }, -1), 'overflow');
    expectAgeError(() => addDuration({ year: 9999, month: 12, day: 31 }, { years: 1 }, 1), 'overflow');
    expectAgeError(() => addDuration({ year: 1, month: 1, day: 1 }, { years: 1 }, -1), 'overflow');
    expectAgeError(() => addDuration({ year: 9999, month: 12, day: 15 }, { days: 17 }, 1), 'overflow');
    expectAgeError(
      () => addDuration({ year: 9999, month: 12, day: 31 }, { years: Number.MAX_SAFE_INTEGER }, 1),
      'overflow',
    );
    expectAgeError(
      () => addDuration({ year: 1, month: 1, day: 1 }, { months: Number.MAX_SAFE_INTEGER }, 1),
      'overflow',
    );
    expectAgeError(
      () => addDuration({ year: 1, month: 1, day: 1 }, { days: Number.MAX_SAFE_INTEGER }, -1),
      'overflow',
    );
  });

  it('throws invalid for invalid dates, negative or fractional offsets, and non-finite offsets', () => {
    const valid: CalendarDate = { year: 2024, month: 1, day: 15 };
    expectAgeError(() => addDuration({ year: 2023, month: 2, day: 29 }, { days: 1 }, 1), 'invalid');
    expectAgeError(() => addDuration({ year: 2024, month: 13, day: 1 }, {}, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { years: -1 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { months: -1 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { days: -1 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { years: 1.5 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { months: 0.25 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { days: 1.0001 }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { years: Number.NaN }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { months: Number.POSITIVE_INFINITY }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { days: Number.NEGATIVE_INFINITY }, 1), 'invalid');
    expectAgeError(() => addDuration(valid, { days: 1 }, 0 as unknown as 1), 'invalid');
  });
});
