/**
 * Pure five-field cron parsing and next-run calculation.
 * Wall-clock times are resolved through Intl in a fixed time zone, so the
 * engine is deterministic for a given `from` instant and time zone.
 */

export type CronFieldName = 'minute' | 'hour' | 'dayOfMonth' | 'month' | 'dayOfWeek';

export const CRON_FIELD_ORDER: readonly CronFieldName[] = [
  'minute',
  'hour',
  'dayOfMonth',
  'month',
  'dayOfWeek',
];

export type CronErrorCode =
  | 'empty'
  | 'fieldCount'
  | 'syntax'
  | 'range'
  | 'rangeOrder'
  | 'step'
  | 'from'
  | 'count'
  | 'timezone';

/** Typed failure so callers can map each malformed expression case separately. */
export class CronError extends Error {
  readonly code: CronErrorCode;
  readonly field: CronFieldName | undefined;

  constructor(code: CronErrorCode, options: { field?: CronFieldName; message?: string } = {}) {
    super(options.message ?? `Cron expression error: ${code}`);
    this.name = 'CronError';
    this.code = code;
    this.field = options.field;
  }
}

export interface CronField {
  name: CronFieldName;
  source: string;
  normalized: string;
  /** Sorted unique values; day-of-week is normalized to 0 (Sunday) through 6 (Saturday). */
  values: number[];
  /** True when the field covers its whole domain, including stepped and 0-7 forms. */
  unrestricted: boolean;
}

export type CronDayRule = 'and' | 'or';

export interface CronSchedule {
  expression: string;
  normalized: string;
  /** 'or' when both day-of-month and day-of-week are restricted (classic cron rule). */
  dayRule: CronDayRule;
  fields: Record<CronFieldName, CronField>;
}

interface FieldSpec {
  min: number;
  max: number;
  domainMin: number;
  domainMax: number;
}

const FIELD_SPECS: Record<CronFieldName, FieldSpec> = {
  minute: { min: 0, max: 59, domainMin: 0, domainMax: 59 },
  hour: { min: 0, max: 23, domainMin: 0, domainMax: 23 },
  dayOfMonth: { min: 1, max: 31, domainMin: 1, domainMax: 31 },
  month: { min: 1, max: 12, domainMin: 1, domainMax: 12 },
  dayOfWeek: { min: 0, max: 7, domainMin: 0, domainMax: 6 },
};

const ITEM_PATTERN = /^(\*|\d+)(?:-(\d+))?(?:\/(\d+))?$/;
const CRON_MAX_LENGTH = 256;

function normalizeValue(name: CronFieldName, value: number): number {
  return name === 'dayOfWeek' && value === 7 ? 0 : value;
}

function normalizeField(values: readonly number[], min: number, max: number): string {
  const first = values[0];
  const last = values[values.length - 1];
  if (first === undefined || last === undefined) return '';
  if (values.length === max - min + 1 && first === min && last === max) return '*';
  if (values.length > 1 && last - first + 1 === values.length) return `${first}-${last}`;
  if (values.length > 1 && first === min) {
    const second = values[1];
    if (second !== undefined) {
      const step = second - first;
      let arithmetic = step > 1;
      for (let index = 2; arithmetic && index < values.length; index += 1) {
        const current = values[index];
        const previous = values[index - 1];
        if (current === undefined || previous === undefined || current - previous !== step) {
          arithmetic = false;
        }
      }
      if (arithmetic && last + step > max) return `*/${step}`;
    }
  }
  return values.join(',');
}

function parseField(name: CronFieldName, source: string): CronField {
  const spec = FIELD_SPECS[name];
  const selected = new Set<number>();
  for (const item of source.split(',')) {
    const match = ITEM_PATTERN.exec(item);
    const startToken = match?.[1];
    if (!match || startToken === undefined) {
      throw new CronError('syntax', { field: name, message: `Invalid token "${item}" in ${name}.` });
    }
    const endToken = match[2];
    const stepToken = match[3];
    if (startToken === '*' && endToken !== undefined) {
      throw new CronError('syntax', { field: name, message: `Invalid range in ${name}.` });
    }
    const start = startToken === '*' ? spec.min : Number(startToken);
    if (!Number.isInteger(start) || start < spec.min || start > spec.max) {
      throw new CronError('range', { field: name, message: `Value out of range in ${name}.` });
    }
    let end: number;
    if (endToken !== undefined) {
      end = Number(endToken);
      if (!Number.isInteger(end) || end < spec.min || end > spec.max) {
        throw new CronError('range', { field: name, message: `Value out of range in ${name}.` });
      }
      if (start > end) {
        throw new CronError('rangeOrder', { field: name, message: `Range start exceeds end in ${name}.` });
      }
    } else {
      end = startToken === '*' || stepToken !== undefined ? spec.max : start;
    }
    const step = stepToken === undefined ? 1 : Number(stepToken);
    if (!Number.isInteger(step) || step < 1) {
      throw new CronError('step', { field: name, message: `Step must be a positive whole number in ${name}.` });
    }
    for (let value = start; value <= end; value += step) {
      selected.add(normalizeValue(name, value));
    }
  }
  const values = Array.from(selected).sort((a, b) => a - b);
  const domainSize = spec.domainMax - spec.domainMin + 1;
  return {
    name,
    source,
    normalized: normalizeField(values, spec.domainMin, spec.domainMax),
    values,
    unrestricted: values.length === domainSize,
  };
}

/** Parse and normalize a standard five-field cron expression. */
export function parseCron(expression: string): CronSchedule {
  const trimmed = expression.trim();
  if (trimmed.length === 0) throw new CronError('empty', { message: 'Enter a cron expression.' });
  if (trimmed.length > CRON_MAX_LENGTH) {
    throw new CronError('syntax', { message: 'Cron expression is too long.' });
  }
  const tokens = trimmed.split(/\s+/);
  if (tokens.length !== 5) {
    throw new CronError('fieldCount', {
      message: 'A cron expression needs exactly five fields: minute hour day month weekday.',
    });
  }
  const fields = {} as Record<CronFieldName, CronField>;
  for (const [index, name] of CRON_FIELD_ORDER.entries()) {
    const source = tokens[index];
    if (source === undefined) throw new CronError('fieldCount');
    fields[name] = parseField(name, source);
  }
  const bothRestricted = !fields.dayOfMonth.unrestricted && !fields.dayOfWeek.unrestricted;
  return {
    expression: trimmed,
    normalized: CRON_FIELD_ORDER.map((name) => fields[name].normalized).join(' '),
    dayRule: bothRestricted ? 'or' : 'and',
    fields,
  };
}

export const CRON_MAX_RUNS = 100;
/** How far ahead nextRuns looks before giving up; covers five leap-day runs. */
export const CRON_HORIZON_DAYS = 366 * 30;

export interface NextRunsOptions {
  from: Date;
  count?: number;
  /** IANA time zone used for wall-clock matching; defaults to the runtime's local zone. */
  timeZone?: string;
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function defaultTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    throw new CronError('timezone', { message: `Unknown time zone "${timeZone}".` });
  }
  formatterCache.set(timeZone, formatter);
  return formatter;
}

function zonedParts(formatter: Intl.DateTimeFormat, instant: number): ZonedParts {
  const parts = formatter.formatToParts(new Date(instant));
  const pick = (type: string): number => {
    const part = parts.find((item) => item.type === type);
    return part ? Number(part.value) : Number.NaN;
  };
  return {
    year: pick('year'),
    month: pick('month'),
    day: pick('day'),
    hour: pick('hour'),
    minute: pick('minute'),
    second: pick('second'),
  };
}

function offsetMs(formatter: Intl.DateTimeFormat, instant: number): number {
  const parts = zonedParts(formatter, instant);
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second);
  return asUtc - Math.floor(instant / 1000) * 1000;
}

/** Resolve a wall-clock time in the formatter's zone; returns null for DST gaps. */
function wallTimeToInstant(
  formatter: Intl.DateTimeFormat,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number | null {
  const guess = Date.UTC(year, month - 1, day, hour, minute, 0);
  const first = guess - offsetMs(formatter, guess);
  const instant = guess - offsetMs(formatter, first);
  const check = zonedParts(formatter, instant);
  if (
    check.year !== year ||
    check.month !== month ||
    check.day !== day ||
    check.hour !== hour ||
    check.minute !== minute
  ) {
    return null;
  }
  return instant;
}

/**
 * Return the next run instants strictly after `from`.
 * Day-of-month and day-of-week use OR semantics when both are restricted.
 */
export function nextRuns(schedule: CronSchedule, options: NextRunsOptions): Date[] {
  const { from, timeZone, count = 5 } = options;
  if (!(from instanceof Date) || Number.isNaN(from.getTime())) {
    throw new CronError('from', { message: 'The starting date is invalid.' });
  }
  if (!Number.isInteger(count) || count < 1 || count > CRON_MAX_RUNS) {
    throw new CronError('count', { message: `Count must be between 1 and ${CRON_MAX_RUNS}.` });
  }
  const formatter = getFormatter(timeZone ?? defaultTimeZone());
  const startInstant = Math.floor(from.getTime() / 60_000) * 60_000 + 60_000;
  const startParts = zonedParts(formatter, startInstant);
  let cursor = Date.UTC(startParts.year, startParts.month - 1, startParts.day);
  const { minute, hour, dayOfMonth, month, dayOfWeek } = schedule.fields;
  const runs: Date[] = [];
  for (let offset = 0; offset < CRON_HORIZON_DAYS && runs.length < count; offset += 1) {
    const calendar = new Date(cursor);
    cursor += 86_400_000;
    const year = calendar.getUTCFullYear();
    const monthNumber = calendar.getUTCMonth() + 1;
    const dayNumber = calendar.getUTCDate();
    if (!month.values.includes(monthNumber)) continue;
    const dayOfMonthMatch = dayOfMonth.values.includes(dayNumber);
    const dayOfWeekMatch = dayOfWeek.values.includes(calendar.getUTCDay());
    const dayMatches =
      schedule.dayRule === 'or'
        ? dayOfMonthMatch || dayOfWeekMatch
        : dayOfMonthMatch && dayOfWeekMatch;
    if (!dayMatches) continue;
    for (const hourValue of hour.values) {
      for (const minuteValue of minute.values) {
        const instant = wallTimeToInstant(formatter, year, monthNumber, dayNumber, hourValue, minuteValue);
        if (instant === null || instant < startInstant) continue;
        runs.push(new Date(instant));
        if (runs.length >= count) break;
      }
      if (runs.length >= count) break;
    }
  }
  return runs;
}
