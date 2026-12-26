import { describe, expect, it } from 'vitest';
import {
  TimestampError,
  formatIsoUtc,
  formatUnixSeconds,
  formatZonedDateTime,
  parseUnixTimestamp,
  weekdayName,
  zonedDateTimeParts,
} from '@/lib/timestamp/timestamp';
import {
  addMonths,
  buildMonthGrid,
  dateToWallClock,
  daysInMonth,
  isMonthInRange,
  referenceDateForMonth,
  wallClockToDate,
} from '@/lib/timestamp/calendar';

describe('timestamp parsing', () => {
  it('parses seconds, milliseconds, and decimals', () => {
    expect(parseUnixTimestamp('1700000000', 'seconds')).toBe(1_700_000_000_000);
    expect(parseUnixTimestamp('1700000000000', 'milliseconds')).toBe(1_700_000_000_000);
    expect(parseUnixTimestamp('1700000000.125', 'seconds')).toBe(1_700_000_000_125);
    expect(parseUnixTimestamp('-1', 'seconds')).toBe(-1000);
    expect(parseUnixTimestamp('0', 'milliseconds')).toBe(0);
    expect(parseUnixTimestamp('  +86400.5  ', 'seconds')).toBe(86_400_500);
    expect(parseUnixTimestamp('.5', 'seconds')).toBe(500);
  });

  it('auto-detects seconds below 12 integer digits and milliseconds from 12 digits', () => {
    expect(parseUnixTimestamp('99999999999', 'auto')).toBe(99_999_999_999_000);
    expect(parseUnixTimestamp('100000000000', 'auto')).toBe(100_000_000_000);
    expect(parseUnixTimestamp('1700000000123', 'auto')).toBe(1_700_000_000_123);
    expect(parseUnixTimestamp('-1700000000', 'auto')).toBe(-1_700_000_000_000);
    expect(parseUnixTimestamp('-1700000000000', 'auto')).toBe(-1_700_000_000_000);
    expect(parseUnixTimestamp('0', 'auto')).toBe(0);
  });

  it('reports empty, malformed, and out-of-range input', () => {
    for (const raw of ['', '   ', '\n']) {
      expect(() => parseUnixTimestamp(raw, 'seconds')).toThrow(TimestampError);
      try {
        parseUnixTimestamp(raw, 'seconds');
      } catch (error) {
        expect((error as TimestampError).code).toBe('empty');
      }
    }
    for (const raw of ['abc', '12px', '1e9', '0x10', '1,000', '.', '+', 'NaN', 'Infinity']) {
      expect(() => parseUnixTimestamp(raw, 'auto')).toThrow(TimestampError);
      try {
        parseUnixTimestamp(raw, 'auto');
      } catch (error) {
        expect((error as TimestampError).code).toBe('invalid');
      }
    }
    for (const [raw, unit] of [
      ['8640000000001', 'seconds'],
      ['8640000000000001', 'milliseconds'],
      ['999999999999999999999', 'auto'],
    ] as const) {
      expect(() => parseUnixTimestamp(raw, unit)).toThrow(TimestampError);
      try {
        parseUnixTimestamp(raw, unit);
      } catch (error) {
        expect((error as TimestampError).code).toBe('range');
      }
    }
    expect(parseUnixTimestamp('8640000000000', 'seconds')).toBe(8_640_000_000_000_000);
    expect(parseUnixTimestamp('-8640000000000', 'seconds')).toBe(-8_640_000_000_000_000);
  });
});

describe('timestamp formatting', () => {
  it('formats ISO UTC, Unix seconds, and Unix milliseconds', () => {
    expect(formatIsoUtc(0)).toBe('1970-01-01T00:00:00.000Z');
    expect(formatIsoUtc(1_700_000_000_000)).toBe('2023-11-14T22:13:20.000Z');
    expect(formatIsoUtc(1_700_000_000_123)).toBe('2023-11-14T22:13:20.123Z');
    expect(formatUnixSeconds(1_700_000_000_123)).toBe(1_700_000_000);
    expect(formatUnixSeconds(-1)).toBe(-1);
    expect(formatUnixSeconds(-1000)).toBe(-1);
  });

  it('formats UTC and named IANA zones deterministically', () => {
    const epoch = 1_700_000_000_000;
    expect(zonedDateTimeParts(epoch, 'UTC')).toEqual({
      year: 2023,
      month: 11,
      day: 14,
      hour: 22,
      minute: 13,
      second: 20,
    });
    expect(formatZonedDateTime(epoch, 'UTC')).toBe('2023-11-14 22:13:20');
    expect(formatZonedDateTime(epoch, 'Asia/Ho_Chi_Minh')).toBe('2023-11-15 05:13:20');
    expect(formatZonedDateTime(epoch, 'America/New_York')).toBe('2023-11-14 17:13:20');
    expect(formatZonedDateTime(epoch, 'Asia/Tokyo')).toBe('2023-11-15 07:13:20');
    expect(formatZonedDateTime(0, 'UTC')).toBe('1970-01-01 00:00:00');
    expect(formatZonedDateTime(1_700_000_000_123, 'UTC')).toBe('2023-11-14 22:13:20');
  });

  it('returns localized weekday names for the selected zone', () => {
    expect(weekdayName(1_700_000_000_000, 'en-US', 'UTC')).toBe('Tuesday');
    expect(weekdayName(1_700_000_000_000, 'en-US', 'Asia/Ho_Chi_Minh')).toBe('Wednesday');
    expect(weekdayName(1_700_000_000_000, 'de-DE', 'UTC')).toBe('Dienstag');
  });

  it('formats BCE and extreme JavaScript dates with era-aware years', () => {
    expect(formatIsoUtc(-62_167_219_200_000)).toBe('0000-01-01T00:00:00.000Z');
    expect(zonedDateTimeParts(-62_167_219_200_000, 'UTC')).toEqual({
      year: 0,
      month: 1,
      day: 1,
      hour: 0,
      minute: 0,
      second: 0,
    });
    expect(formatZonedDateTime(-62_167_219_200_000, 'UTC')).toBe('0000-01-01 00:00:00');
    expect(formatZonedDateTime(-8_640_000_000_000_000, 'UTC')).toBe('-271821-04-20 00:00:00');
    expect(formatZonedDateTime(8_640_000_000_000_000, 'UTC')).toBe('275760-09-13 00:00:00');
    expect(formatZonedDateTime(Date.UTC(2024, 0, 1), 'UTC')).toBe('2024-01-01 00:00:00');
  });
});

describe('custom calendar helpers', () => {
  it('knows month lengths and leap years', () => {
    expect(daysInMonth(2024, 1)).toBe(29);
    expect(daysInMonth(2023, 1)).toBe(28);
    expect(daysInMonth(1900, 1)).toBe(28);
    expect(daysInMonth(2000, 1)).toBe(29);
    expect(daysInMonth(2026, 0)).toBe(31);
    expect(daysInMonth(2026, 3)).toBe(30);
    expect(daysInMonth(2026, 11)).toBe(31);
  });

  it('builds a 42-cell month grid aligned to Sunday or Monday', () => {
    const sundayFirst = buildMonthGrid(2024, 0, 0);
    expect(sundayFirst).toHaveLength(42);
    expect(sundayFirst[0]).toEqual({
      year: 2023,
      monthIndex: 11,
      day: 31,
      inCurrentMonth: false,
      inRange: true,
    });
    expect(sundayFirst[1]).toEqual({
      year: 2024,
      monthIndex: 0,
      day: 1,
      inCurrentMonth: true,
      inRange: true,
    });
    expect(sundayFirst.filter((cell) => cell.inCurrentMonth)).toHaveLength(31);
    expect(sundayFirst.at(-1)?.inCurrentMonth).toBe(false);

    const mondayFirst = buildMonthGrid(2024, 0, 1);
    expect(mondayFirst[0]).toEqual({
      year: 2024,
      monthIndex: 0,
      day: 1,
      inCurrentMonth: true,
      inRange: true,
    });
    expect(mondayFirst).toHaveLength(42);
    for (let index = 1; index < mondayFirst.length; index += 1) {
      const previous = wallClockToDate(
        { ...mondayFirst[index - 1]!, hour: 0, minute: 0, second: 0 },
        'utc',
      );
      const current = wallClockToDate(
        { ...mondayFirst[index]!, hour: 0, minute: 0, second: 0 },
        'utc',
      );
      expect(current.getTime() - previous.getTime()).toBe(86_400_000);
    }
    expect(buildMonthGrid(2023, 11, 1)[0]).toEqual({
      year: 2023,
      monthIndex: 10,
      day: 27,
      inCurrentMonth: false,
      inRange: true,
    });
  });

  it('navigates months across year boundaries', () => {
    expect(addMonths(2026, 0, -1)).toEqual({ year: 2025, monthIndex: 11 });
    expect(addMonths(2026, 11, 1)).toEqual({ year: 2027, monthIndex: 0 });
    expect(addMonths(2026, 5, 0)).toEqual({ year: 2026, monthIndex: 5 });
    expect(addMonths(2026, 0, -13)).toEqual({ year: 2024, monthIndex: 11 });
  });

  it('round-trips wall-clock parts in local and UTC modes', () => {
    const parts = { year: 2026, monthIndex: 11, day: 26, hour: 10, minute: 30, second: 45 };
    const utc = wallClockToDate(parts, 'utc');
    expect(utc.getTime()).toBe(Date.UTC(2026, 11, 26, 10, 30, 45));
    expect(dateToWallClock(utc, 'utc')).toEqual(parts);
    const local = wallClockToDate(parts, 'local');
    expect(dateToWallClock(local, 'local')).toEqual(parts);
    const epoch = wallClockToDate(
      { year: 1970, monthIndex: 0, day: 1, hour: 0, minute: 0, second: 0 },
      'utc',
    );
    expect(epoch.getTime()).toBe(0);
  });

  it('clamps month grids and reference dates at the JavaScript Date boundaries', () => {
    expect(isMonthInRange(-271821, 2)).toBe(false);
    expect(isMonthInRange(-271821, 3)).toBe(true);
    expect(isMonthInRange(275760, 8)).toBe(true);
    expect(isMonthInRange(275760, 9)).toBe(false);

    const minGrid = buildMonthGrid(-271821, 3, 0);
    expect(minGrid).toHaveLength(42);
    expect(minGrid.every((cell) => Number.isFinite(cell.year) && Number.isFinite(cell.day))).toBe(true);
    expect(minGrid.find((cell) => cell.monthIndex === 3 && cell.day === 19)?.inRange).toBe(false);
    expect(minGrid.find((cell) => cell.monthIndex === 3 && cell.day === 20)?.inRange).toBe(true);

    const maxGrid = buildMonthGrid(275760, 8, 0);
    expect(maxGrid).toHaveLength(42);
    expect(maxGrid.every((cell) => Number.isFinite(cell.year) && Number.isFinite(cell.day))).toBe(true);
    expect(maxGrid.find((cell) => cell.monthIndex === 8 && cell.day === 13)?.inRange).toBe(true);
    expect(maxGrid.find((cell) => cell.monthIndex === 8 && cell.day === 14)?.inRange).toBe(false);

    const minReference = referenceDateForMonth(-271821, 3);
    const maxReference = referenceDateForMonth(275760, 8);
    expect(minReference.getTime()).toBeGreaterThanOrEqual(-8_640_000_000_000_000);
    expect(maxReference.getTime()).toBeLessThanOrEqual(8_640_000_000_000_000);
    expect(Number.isNaN(minReference.getTime())).toBe(false);
    expect(Number.isNaN(maxReference.getTime())).toBe(false);
  });
});
