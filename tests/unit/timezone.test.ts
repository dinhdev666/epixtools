import { describe, expect, it } from 'vitest';
import {
  MAX_INSTANT,
  MAX_ZONES,
  TimezoneError,
  type TimezoneErrorCode,
  findMeetingOverlaps,
  formatIsoDateTime,
  formatOffset,
  formatWallClock,
  formatZoneComparison,
  formatZoneTime,
  getOffsetMinutes,
  instantToWallClock,
  isValidTimeZone,
  listTimeZones,
  normalizeTimeZone,
  resolveWallClock,
  wallClockToInstant,
} from '@/lib/timezone/timezone';

function expectTimezoneError(action: () => unknown, code: TimezoneErrorCode): void {
  try {
    action();
  } catch (error) {
    expect(error).toBeInstanceOf(TimezoneError);
    expect((error as TimezoneError).code).toBe(code);
    return;
  }
  throw new Error(`Expected TimezoneError(${code})`);
}

describe('UTC and fixed-offset zones', () => {
  it('converts instants to wall clocks in UTC', () => {
    expect(instantToWallClock(Date.UTC(2024, 0, 15, 10, 30, 0), 'UTC')).toEqual({
      year: 2024,
      month: 1,
      day: 15,
      hour: 10,
      minute: 30,
      second: 0,
    });
    expect(getOffsetMinutes(Date.UTC(2024, 0, 15, 10, 30), 'UTC')).toBe(0);
  });

  it('resolves a UTC wall clock as exact', () => {
    const instant = Date.UTC(2024, 0, 15, 10, 30);
    const resolution = resolveWallClock({ year: 2024, month: 1, day: 15, hour: 10, minute: 30 }, 'UTC');
    expect(resolution.status).toBe('exact');
    expect(resolution.candidates).toEqual([instant]);
    expect(resolution.candidateOffsets).toEqual([0]);
    expect(resolution.gap).toBeNull();
    expect(resolution.instant).toBe(instant);
    expect(wallClockToInstant({ year: 2024, month: 1, day: 15, hour: 10, minute: 30 }, 'UTC')).toBe(instant);
  });

  it('converts Asia/Ho_Chi_Minh (UTC+7, no DST) both ways', () => {
    const instant = Date.UTC(2024, 5, 1, 5, 0, 0);
    expect(instantToWallClock(instant, 'Asia/Ho_Chi_Minh')).toEqual({
      year: 2024,
      month: 6,
      day: 1,
      hour: 12,
      minute: 0,
      second: 0,
    });
    expect(getOffsetMinutes(instant, 'Asia/Ho_Chi_Minh')).toBe(420);
    const resolution = resolveWallClock(
      { year: 2024, month: 6, day: 1, hour: 12, minute: 0 },
      'Asia/Ho_Chi_Minh',
    );
    expect(resolution.status).toBe('exact');
    expect(resolution.candidates).toEqual([instant]);
    expect(resolution.candidateOffsets).toEqual([420]);
    expect(resolution.instant).toBe(instant);
  });

  it('formats offsets as ±HH:MM', () => {
    expect(formatOffset(0)).toBe('+00:00');
    expect(formatOffset(420)).toBe('+07:00');
    expect(formatOffset(330)).toBe('+05:30');
    expect(formatOffset(-240)).toBe('-04:00');
    expect(formatOffset(-330)).toBe('-05:30');
    expectTimezoneError(() => formatOffset(1440), 'invalidInput');
    expectTimezoneError(() => formatOffset(90.5), 'invalidInput');
  });

  it('formats wall clocks and ISO date-times', () => {
    expect(formatWallClock({ year: 2024, month: 3, day: 5, hour: 4, minute: 6, second: 7 })).toBe(
      '2024-03-05 04:06:07',
    );
    expect(formatWallClock({ year: 2024, month: 3, day: 5, hour: 4, minute: 6 })).toBe('2024-03-05 04:06:00');
    expect(formatIsoDateTime({ year: 2024, month: 3, day: 10, hour: 3, minute: 30 }, -240)).toBe(
      '2024-03-10T03:30:00-04:00',
    );
  });
});

describe('America/New_York DST transitions', () => {
  it('switches offsets between winter and summer', () => {
    expect(getOffsetMinutes(Date.UTC(2024, 0, 15, 12, 0), 'America/New_York')).toBe(-300);
    expect(getOffsetMinutes(Date.UTC(2024, 6, 15, 12, 0), 'America/New_York')).toBe(-240);
    expect(instantToWallClock(Date.UTC(2024, 0, 15, 12, 0), 'America/New_York')).toMatchObject({
      year: 2024,
      month: 1,
      day: 15,
      hour: 7,
      minute: 0,
    });
    expect(instantToWallClock(Date.UTC(2024, 6, 15, 12, 0), 'America/New_York')).toMatchObject({
      year: 2024,
      month: 7,
      day: 15,
      hour: 8,
      minute: 0,
    });
  });

  it('reports the spring-forward gap explicitly', () => {
    const wall = { year: 2024, month: 3, day: 10, hour: 2, minute: 30 };
    const resolution = resolveWallClock(wall, 'America/New_York');
    expect(resolution.status).toBe('gap');
    expect(resolution.candidates).toEqual([]);
    expect(resolution.candidateOffsets).toEqual([]);
    const shifted = Date.UTC(2024, 2, 10, 7, 30);
    expect(resolution.gap).toEqual({ minutes: 60, shiftedInstant: shifted });
    expect(resolution.instant).toBe(shifted);
    expect(instantToWallClock(shifted, 'America/New_York')).toMatchObject({ hour: 3, minute: 30 });
    expect(resolveWallClock(wall, 'America/New_York', 'reject').instant).toBeNull();
    expectTimezoneError(
      () => wallClockToInstant(wall, 'America/New_York', 'reject'),
      'nonexistent',
    );
  });

  it('reports the fall-back fold with both candidates in ascending order', () => {
    const wall = { year: 2024, month: 11, day: 3, hour: 1, minute: 30 };
    const earlier = Date.UTC(2024, 10, 3, 5, 30);
    const later = Date.UTC(2024, 10, 3, 6, 30);
    const resolution = resolveWallClock(wall, 'America/New_York');
    expect(resolution.status).toBe('ambiguous');
    expect(resolution.candidates).toEqual([earlier, later]);
    expect(resolution.candidateOffsets).toEqual([-240, -300]);
    expect(resolution.instant).toBe(earlier);
    expect(resolveWallClock(wall, 'America/New_York', 'earlier').instant).toBe(earlier);
    expect(resolveWallClock(wall, 'America/New_York', 'later').instant).toBe(later);
    expect(resolveWallClock(wall, 'America/New_York', 'reject').instant).toBeNull();
    expect(wallClockToInstant(wall, 'America/New_York', 'later')).toBe(later);
    expect(instantToWallClock(earlier, 'America/New_York')).toMatchObject({ hour: 1, minute: 30 });
    expect(instantToWallClock(later, 'America/New_York')).toMatchObject({ hour: 1, minute: 30 });
    expectTimezoneError(() => wallClockToInstant(wall, 'America/New_York', 'reject'), 'nonexistent');
  });

  it('keeps exact times on both sides of the transitions', () => {
    expect(wallClockToInstant({ year: 2024, month: 3, day: 10, hour: 1, minute: 59 }, 'America/New_York')).toBe(
      Date.UTC(2024, 2, 10, 6, 59),
    );
    expect(wallClockToInstant({ year: 2024, month: 3, day: 10, hour: 3, minute: 0 }, 'America/New_York')).toBe(
      Date.UTC(2024, 2, 10, 7, 0),
    );
    expect(wallClockToInstant({ year: 2024, month: 11, day: 3, hour: 2, minute: 0 }, 'America/New_York')).toBe(
      Date.UTC(2024, 10, 3, 7, 0),
    );
    const resolution = resolveWallClock({ year: 2024, month: 3, day: 10, hour: 3, minute: 0 }, 'America/New_York');
    expect(resolution.status).toBe('exact');
    expect(resolution.candidateOffsets).toEqual([-240]);
  });
});

describe('zone validation and listing', () => {
  it('accepts real IANA zones and rejects junk', () => {
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Asia/Ho_Chi_Minh')).toBe(true);
    expect(isValidTimeZone('America/New_York')).toBe(true);
    expect(isValidTimeZone('  Europe/Paris  ')).toBe(true);
    expect(isValidTimeZone('Mars/Phobos')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
    expect(isValidTimeZone('   ')).toBe(false);
    expect(isValidTimeZone('+05:00')).toBe(false);
    expect(isValidTimeZone('America/New_York;drop')).toBe(false);
    expect(isValidTimeZone('A'.repeat(65))).toBe(false);
    expect(normalizeTimeZone('  Europe/Paris  ')).toBe('Europe/Paris');
    expectTimezoneError(() => normalizeTimeZone('Mars/Phobos'), 'invalidZone');
  });

  it('lists a bounded cached set of supported zones', () => {
    const zones = listTimeZones();
    expect(zones).toBe(listTimeZones());
    expect(Object.isFrozen(zones)).toBe(true);
    expect(zones).toContain('UTC');
    expect(zones).toContain('America/New_York');
    expect(zones.length).toBeGreaterThan(100);
    expect(zones.length).toBeLessThan(700);
    expect(zones.every((zone) => isValidTimeZone(zone))).toBe(true);
  });
});

describe('invalid inputs', () => {
  it('rejects invalid instants and zones', () => {
    expectTimezoneError(() => instantToWallClock(Number.NaN, 'UTC'), 'invalidInstant');
    expectTimezoneError(() => instantToWallClock(Number.POSITIVE_INFINITY, 'UTC'), 'invalidInstant');
    expectTimezoneError(() => instantToWallClock(MAX_INSTANT + 1, 'UTC'), 'invalidInstant');
    expectTimezoneError(() => instantToWallClock(0, 'Not/AZone'), 'invalidZone');
    expectTimezoneError(() => getOffsetMinutes(0, ''), 'invalidZone');
    expectTimezoneError(() => resolveWallClock({ year: 2024, month: 1, day: 1, hour: 0, minute: 0 }, 'Nope/Nope'), 'invalidZone');
  });

  it('rejects malformed wall clocks', () => {
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 2, day: 30, hour: 10, minute: 0 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2023, month: 2, day: 29, hour: 10, minute: 0 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 13, day: 1, hour: 10, minute: 0 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 1, day: 1, hour: 24, minute: 0 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 1, day: 1, hour: 10, minute: 60 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 1, day: 1, hour: 10, minute: 0, second: 60 }, 'UTC'),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => resolveWallClock({ year: 2024, month: 1, day: 1.5, hour: 10, minute: 0 }, 'UTC'),
      'invalidWallClock',
    );
    expect(wallClockToInstant({ year: 2024, month: 2, day: 29, hour: 10, minute: 0 }, 'UTC')).toBe(
      Date.UTC(2024, 1, 29, 10, 0),
    );
  });
});

describe('side-by-side formatting', () => {
  it('formats one instant across zones with offsets and labels', () => {
    const instant = Date.UTC(2024, 2, 10, 7, 30, 0);
    const views = formatZoneComparison(instant, ['UTC', 'Asia/Ho_Chi_Minh', 'America/New_York']);
    expect(views).toHaveLength(3);
    const [utc, hcm, ny] = views;
    expect(utc).toMatchObject({
      timeZone: 'UTC',
      instant,
      offsetMinutes: 0,
      offset: '+00:00',
      wallClock: '2024-03-10 07:30:00',
      iso: '2024-03-10T07:30:00+00:00',
    });
    expect(hcm).toMatchObject({
      timeZone: 'Asia/Ho_Chi_Minh',
      offsetMinutes: 420,
      offset: '+07:00',
      wallClock: '2024-03-10 14:30:00',
      iso: '2024-03-10T14:30:00+07:00',
    });
    expect(ny).toMatchObject({
      timeZone: 'America/New_York',
      offsetMinutes: -240,
      offset: '-04:00',
      wallClock: '2024-03-10 03:30:00',
      iso: '2024-03-10T03:30:00-04:00',
      zoneName: 'EDT',
    });
    expect(utc?.wall).toEqual({ year: 2024, month: 3, day: 10, hour: 7, minute: 30, second: 0 });
    expect(ny?.localized).toContain('2024');
  });

  it('supports locale selection and hides seconds on request', () => {
    const instant = Date.UTC(2024, 0, 15, 12, 0, 45);
    const view = formatZoneTime(instant, 'America/New_York', { locale: 'vi-VN', includeSeconds: false });
    expect(view.wallClock).toBe('2024-01-15 07:00:45');
    expect(view.localized).toContain('2024');
    expect(view.zoneName).toBe('EST');
    expectTimezoneError(() => formatZoneTime(instant, 'America/New_York', { locale: '!!!' }), 'invalidInput');
  });

  it('bounds the comparison input', () => {
    const zones = Array.from({ length: MAX_ZONES + 1 }, () => 'UTC');
    expectTimezoneError(() => formatZoneComparison(0, zones), 'invalidInput');
    expect(formatZoneComparison(0, [])).toEqual([]);
    expectTimezoneError(() => formatZoneComparison(0, ['UTC', 'Bad/Zone']), 'invalidZone');
  });
});

describe('meeting overlap helper', () => {
  it('finds overlapping working hours across zones', () => {
    const overlaps = findMeetingOverlaps({
      date: { year: 2024, month: 1, day: 15 },
      participants: [
        { timeZone: 'Asia/Ho_Chi_Minh', startHour: 9, endHour: 17 },
        { timeZone: 'UTC', startHour: 9, endHour: 17 },
      ],
      durationMinutes: 60,
      stepMinutes: 15,
    });
    expect(overlaps).toHaveLength(1);
    const overlap = overlaps[0];
    expect(overlap?.startInstant).toBe(Date.UTC(2024, 0, 15, 9, 0));
    expect(overlap?.endInstant).toBe(Date.UTC(2024, 0, 15, 10, 0));
    expect(overlap?.localTimes[0]).toMatchObject({
      timeZone: 'Asia/Ho_Chi_Minh',
      start: { year: 2024, month: 1, day: 15, hour: 16, minute: 0, second: 0 },
      end: { year: 2024, month: 1, day: 15, hour: 17, minute: 0, second: 0 },
      startOffset: '+07:00',
      endOffset: '+07:00',
    });
    expect(overlap?.localTimes[1]).toMatchObject({
      timeZone: 'UTC',
      start: { year: 2024, month: 1, day: 15, hour: 9, minute: 0, second: 0 },
      startOffset: '+00:00',
    });
  });

  it('returns no windows when working hours never align', () => {
    const overlaps = findMeetingOverlaps({
      date: { year: 2024, month: 1, day: 15 },
      participants: [
        { timeZone: 'America/New_York', startHour: 9, endHour: 17 },
        { timeZone: 'Asia/Ho_Chi_Minh', startHour: 9, endHour: 17 },
      ],
    });
    expect(overlaps).toEqual([]);
  });

  it('evaluates working hours on local wall clocks across a DST switch', () => {
    const overlaps = findMeetingOverlaps({
      date: { year: 2024, month: 3, day: 10 },
      participants: [
        { timeZone: 'America/New_York', startHour: 9, endHour: 17 },
        { timeZone: 'UTC', startHour: 9, endHour: 17 },
      ],
      durationMinutes: 60,
      stepMinutes: 30,
    });
    expect(overlaps).toHaveLength(1);
    expect(overlaps[0]?.startInstant).toBe(Date.UTC(2024, 2, 10, 13, 0));
    expect(overlaps[0]?.endInstant).toBe(Date.UTC(2024, 2, 10, 17, 0));
    expect(overlaps[0]?.localTimes[0]?.start).toMatchObject({ hour: 9, minute: 0 });
    expect(overlaps[0]?.localTimes[0]?.startOffset).toBe('-04:00');
  });

  it('rejects invalid meeting inputs', () => {
    const date = { year: 2024, month: 1, day: 15 };
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [] }),
      'invalidInput',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'UTC' }, { timeZone: 'UTC', startHour: 17, endHour: 9 }] }),
      'invalidInput',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'UTC', startHour: 9, endHour: 25 }] }),
      'invalidInput',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'Bad/Zone' }] }),
      'invalidZone',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date: { year: 2024, month: 2, day: 30 }, participants: [{ timeZone: 'UTC' }] }),
      'invalidWallClock',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'UTC' }], durationMinutes: 10 }),
      'invalidInput',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'UTC' }], stepMinutes: 5 }),
      'invalidInput',
    );
    expectTimezoneError(
      () => findMeetingOverlaps({ date, participants: [{ timeZone: 'UTC' }], maxResults: 0 }),
      'invalidInput',
    );
    expectTimezoneError(
      () =>
        findMeetingOverlaps({
          date,
          participants: Array.from({ length: 25 }, () => ({ timeZone: 'UTC' })),
        }),
      'invalidInput',
    );
  });
});
