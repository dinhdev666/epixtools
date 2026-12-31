import { describe, expect, it } from 'vitest';
import {
  CRON_FIELD_ORDER,
  CRON_MAX_RUNS,
  CronError,
  nextRuns,
  parseCron,
  type CronErrorCode,
} from '@/lib/cron/cron';

function catchCronError(run: () => unknown): CronError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(CronError);
  return caught as CronError;
}

const utc = (iso: string) => new Date(iso);

describe('parseCron', () => {
  it('parses and normalizes a standard five-field expression', () => {
    const schedule = parseCron('*/15 9-17 * * 1-5');
    expect(schedule.normalized).toBe('*/15 9-17 * * 1-5');
    expect(CRON_FIELD_ORDER).toEqual(['minute', 'hour', 'dayOfMonth', 'month', 'dayOfWeek']);
    expect(schedule.fields.minute.values).toEqual([0, 15, 30, 45]);
    expect(schedule.fields.minute.normalized).toBe('*/15');
    expect(schedule.fields.hour.values).toEqual([9, 10, 11, 12, 13, 14, 15, 16, 17]);
    expect(schedule.fields.hour.normalized).toBe('9-17');
    expect(schedule.fields.dayOfMonth.unrestricted).toBe(true);
    expect(schedule.fields.dayOfMonth.normalized).toBe('*');
    expect(schedule.fields.month.unrestricted).toBe(true);
    expect(schedule.fields.dayOfWeek.values).toEqual([1, 2, 3, 4, 5]);
    expect(schedule.fields.dayOfWeek.normalized).toBe('1-5');
    expect(schedule.dayRule).toBe('and');
  });

  it('accepts lists, ranges, steps and Sunday as 0 or 7', () => {
    expect(parseCron('0,30 8-10/2 1,15 1-12 0,6').normalized).toBe('*/30 8,10 1,15 * */6');
    expect(parseCron('5/20 * * * *').fields.minute.values).toEqual([5, 25, 45]);
    expect(parseCron('5/20 * * * *').fields.minute.normalized).toBe('5,25,45');
    expect(parseCron('0 0 * * 7').fields.dayOfWeek.values).toEqual([0]);
    expect(parseCron('0 0 * * 7').fields.dayOfWeek.normalized).toBe('0');
    expect(parseCron('0 0 * * 0-7').fields.dayOfWeek.unrestricted).toBe(true);
    expect(parseCron('0 0 * * 0-7').normalized).toBe('0 0 * * *');
    expect(parseCron('1-5/2 * * * *').fields.minute.values).toEqual([1, 3, 5]);
    expect(parseCron('*/30 * * * *').fields.minute.normalized).toBe('*/30');
    expect(parseCron('0-59 * * * *').normalized).toBe('* * * * *');
    expect(parseCron('  0\t9  *  * 1  ').normalized).toBe('0 9 * * 1');
  });

  it('flags OR semantics only when both day fields are restricted', () => {
    expect(parseCron('0 12 13 * 5').dayRule).toBe('or');
    expect(parseCron('0 12 13 * *').dayRule).toBe('and');
    expect(parseCron('0 12 * * 5').dayRule).toBe('and');
    expect(parseCron('0 12 * * *').dayRule).toBe('and');
    expect(parseCron('0 12 */2 * 5').dayRule).toBe('or');
  });

  it('reports typed errors for malformed expressions', () => {
    const cases: ReadonlyArray<[string, CronErrorCode]> = [
      ['', 'empty'],
      ['   ', 'empty'],
      ['* * * *', 'fieldCount'],
      ['* * * * * *', 'fieldCount'],
      ['60 * * * *', 'range'],
      ['* 24 * * *', 'range'],
      ['* * 0 * *', 'range'],
      ['* * 32 * *', 'range'],
      ['* * * 0 *', 'range'],
      ['* * * 13 *', 'range'],
      ['* * * * 8', 'range'],
      ['5-1 * * * *', 'rangeOrder'],
      ['*/0 * * * *', 'step'],
      ['1,,2 * * * *', 'syntax'],
      ['a * * * *', 'syntax'],
      ['1- * * * *', 'syntax'],
      ['*-5 * * * *', 'syntax'],
      ['1/2/3 * * * *', 'syntax'],
      ['-1 * * * *', 'syntax'],
      ['* * * * 1-', 'syntax'],
    ];
    for (const [expression, code] of cases) {
      const error = catchCronError(() => parseCron(expression));
      expect(error.code).toBe(code);
      expect(error.name).toBe('CronError');
      expect(error.message.length).toBeGreaterThan(0);
    }
    expect(catchCronError(() => parseCron('60 * * * *')).field).toBe('minute');
    expect(catchCronError(() => parseCron('* * * * 8')).field).toBe('dayOfWeek');
    expect(catchCronError(() => parseCron('x'.repeat(300) + ' * * * *')).code).toBe('syntax');
  });
});

describe('nextRuns', () => {
  it('returns the next five runs strictly after the given time', () => {
    const runs = nextRuns(parseCron('*/15 * * * *'), {
      from: utc('2026-01-01T00:00:00Z'),
      timeZone: 'UTC',
    });
    expect(runs).toHaveLength(5);
    expect(runs.map((date) => date.toISOString())).toEqual([
      '2026-01-01T00:15:00.000Z',
      '2026-01-01T00:30:00.000Z',
      '2026-01-01T00:45:00.000Z',
      '2026-01-01T01:00:00.000Z',
      '2026-01-01T01:15:00.000Z',
    ]);
    const onMinute = nextRuns(parseCron('15 * * * *'), {
      from: utc('2026-01-01T00:15:00Z'),
      timeZone: 'UTC',
      count: 2,
    });
    expect(onMinute.map((date) => date.toISOString())).toEqual([
      '2026-01-01T01:15:00.000Z',
      '2026-01-01T02:15:00.000Z',
    ]);
  });

  it('handles midnight, month and year boundaries', () => {
    const yearly = nextRuns(parseCron('0 0 1 1 *'), {
      from: utc('2026-12-31T12:00:00Z'),
      timeZone: 'UTC',
      count: 2,
    });
    expect(yearly.map((date) => date.toISOString())).toEqual([
      '2027-01-01T00:00:00.000Z',
      '2028-01-01T00:00:00.000Z',
    ]);
    const daily = nextRuns(parseCron('30 23 * * *'), {
      from: utc('2026-12-31T23:45:00Z'),
      timeZone: 'UTC',
      count: 2,
    });
    expect(daily.map((date) => date.toISOString())).toEqual([
      '2027-01-01T23:30:00.000Z',
      '2027-01-02T23:30:00.000Z',
    ]);
  });

  it('uses OR semantics when both day fields are restricted and AND otherwise', () => {
    const orRuns = nextRuns(parseCron('0 12 13 * 5'), {
      from: utc('2026-01-01T00:00:00Z'),
      timeZone: 'UTC',
    });
    expect(orRuns.map((date) => date.toISOString())).toEqual([
      '2026-01-02T12:00:00.000Z',
      '2026-01-09T12:00:00.000Z',
      '2026-01-13T12:00:00.000Z',
      '2026-01-16T12:00:00.000Z',
      '2026-01-23T12:00:00.000Z',
    ]);
    const andRuns = nextRuns(parseCron('0 12 13 * *'), {
      from: utc('2026-01-01T00:00:00Z'),
      timeZone: 'UTC',
      count: 2,
    });
    expect(andRuns.map((date) => date.toISOString())).toEqual([
      '2026-01-13T12:00:00.000Z',
      '2026-02-13T12:00:00.000Z',
    ]);
    const weekdayRuns = nextRuns(parseCron('0 9 * * 1-5'), {
      from: utc('2026-01-02T10:00:00Z'),
      timeZone: 'UTC',
      count: 2,
    });
    expect(weekdayRuns.map((date) => date.toISOString())).toEqual([
      '2026-01-05T09:00:00.000Z',
      '2026-01-06T09:00:00.000Z',
    ]);
  });

  it('resolves wall-clock times across daylight-saving transitions', () => {
    const spring = nextRuns(parseCron('30 2 * * *'), {
      from: utc('2026-03-07T12:00:00Z'),
      timeZone: 'America/New_York',
      count: 3,
    });
    expect(spring.map((date) => date.toISOString())).toEqual([
      '2026-03-09T06:30:00.000Z',
      '2026-03-10T06:30:00.000Z',
      '2026-03-11T06:30:00.000Z',
    ]);
    const fall = nextRuns(parseCron('30 1 * * *'), {
      from: utc('2026-10-31T12:00:00Z'),
      timeZone: 'America/New_York',
      count: 2,
    });
    expect(fall.map((date) => date.toISOString())).toEqual([
      '2026-11-01T05:30:00.000Z',
      '2026-11-02T06:30:00.000Z',
    ]);
  });

  it('finds leap-day runs and returns nothing for impossible schedules', () => {
    const leap = nextRuns(parseCron('0 0 29 2 *'), {
      from: utc('2026-01-01T00:00:00Z'),
      timeZone: 'UTC',
      count: 5,
    });
    expect(leap.map((date) => date.toISOString())).toEqual([
      '2028-02-29T00:00:00.000Z',
      '2032-02-29T00:00:00.000Z',
      '2036-02-29T00:00:00.000Z',
      '2040-02-29T00:00:00.000Z',
      '2044-02-29T00:00:00.000Z',
    ]);
    const impossible = nextRuns(parseCron('0 0 31 2 *'), {
      from: utc('2026-01-01T00:00:00Z'),
      timeZone: 'UTC',
    });
    expect(impossible).toEqual([]);
  });

  it('defaults to five runs and the local time zone, and validates options', () => {
    const schedule = parseCron('* * * * *');
    expect(nextRuns(schedule, { from: utc('2026-01-01T00:00:00Z') })).toHaveLength(5);
    expect(catchCronError(() => nextRuns(schedule, { from: new Date('invalid'), timeZone: 'UTC' })).code).toBe('from');
    expect(catchCronError(() => nextRuns(schedule, { from: utc('2026-01-01T00:00:00Z'), timeZone: 'UTC', count: 0 })).code).toBe('count');
    expect(catchCronError(() => nextRuns(schedule, { from: utc('2026-01-01T00:00:00Z'), timeZone: 'UTC', count: 1.5 })).code).toBe('count');
    expect(catchCronError(() => nextRuns(schedule, { from: utc('2026-01-01T00:00:00Z'), timeZone: 'UTC', count: CRON_MAX_RUNS + 1 })).code).toBe('count');
    expect(catchCronError(() => nextRuns(schedule, { from: utc('2026-01-01T00:00:00Z'), timeZone: 'Not/AZone' })).code).toBe('timezone');
  });

  it('is deterministic for the same from instant and time zone', () => {
    const schedule = parseCron('0 9 * * 1-5');
    const first = nextRuns(schedule, { from: utc('2026-06-01T00:00:00Z'), timeZone: 'Asia/Ho_Chi_Minh' });
    const second = nextRuns(schedule, { from: utc('2026-06-01T00:00:00Z'), timeZone: 'Asia/Ho_Chi_Minh' });
    expect(first.map((date) => date.toISOString())).toEqual(second.map((date) => date.toISOString()));
    expect(first.map((date) => date.toISOString())).toEqual([
      '2026-06-01T02:00:00.000Z',
      '2026-06-02T02:00:00.000Z',
      '2026-06-03T02:00:00.000Z',
      '2026-06-04T02:00:00.000Z',
      '2026-06-05T02:00:00.000Z',
    ]);
  });
});
