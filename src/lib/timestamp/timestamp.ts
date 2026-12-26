export type TimestampUnit = 'auto' | 'seconds' | 'milliseconds';
export type TimestampErrorCode = 'empty' | 'invalid' | 'range';

export const MAX_DATE_MS = 8_640_000_000_000_000;
export const AUTO_MS_THRESHOLD = 100_000_000_000;

export class TimestampError extends Error {
  readonly code: TimestampErrorCode;

  constructor(code: TimestampErrorCode, message?: string) {
    super(message ?? `Timestamp conversion failed: ${code}`);
    this.name = 'TimestampError';
    this.code = code;
  }
}

export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

/** Parse a numeric Unix timestamp into integer epoch milliseconds. */
export function parseUnixTimestamp(raw: string, unit: TimestampUnit): number {
  const trimmed = raw.trim();
  if (!trimmed) throw new TimestampError('empty');
  if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) throw new TimestampError('invalid');
  const value = Number(trimmed);
  if (!Number.isFinite(value)) throw new TimestampError('invalid');
  const resolvedUnit =
    unit === 'auto' ? (Math.abs(value) >= AUTO_MS_THRESHOLD ? 'milliseconds' : 'seconds') : unit;
  if (resolvedUnit !== 'seconds' && resolvedUnit !== 'milliseconds') {
    throw new TimestampError('invalid');
  }
  const epochMs = Math.round(resolvedUnit === 'seconds' ? value * 1000 : value);
  if (!Number.isFinite(epochMs) || Math.abs(epochMs) > MAX_DATE_MS) {
    throw new TimestampError('range');
  }
  return Object.is(epochMs, -0) ? 0 : epochMs;
}

function assertValidEpoch(epochMs: number): Date {
  if (!Number.isFinite(epochMs) || Math.abs(epochMs) > MAX_DATE_MS) {
    throw new RangeError('Timestamp is outside the valid Date range.');
  }
  const date = new Date(epochMs);
  if (Number.isNaN(date.getTime())) throw new RangeError('Timestamp is outside the valid Date range.');
  return date;
}

export function formatIsoUtc(epochMs: number): string {
  return assertValidEpoch(epochMs).toISOString();
}

export function formatUnixSeconds(epochMs: number): number {
  assertValidEpoch(epochMs);
  return Math.floor(epochMs / 1000);
}

export function zonedDateTimeParts(epochMs: number, timeZone?: string): ZonedDateTimeParts {
  const date = assertValidEpoch(epochMs);
  const formatter = new Intl.DateTimeFormat('en-US', {
    ...(timeZone ? { timeZone } : {}),
    era: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const values: Record<string, number> = {};
  let era = '';
  for (const part of formatter.formatToParts(date)) {
    if (part.type === 'era') era = part.value;
    else if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  const eraYear = values.year ?? 0;
  const year = /^B/i.test(era) ? 1 - eraYear : eraYear;
  return {
    year,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  };
}

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

function formatYear(year: number): string {
  return year < 0 ? `-${pad(-year, 4)}` : pad(year, 4);
}

export function formatZonedDateTime(epochMs: number, timeZone?: string): string {
  const parts = zonedDateTimeParts(epochMs, timeZone);
  return `${formatYear(parts.year)}-${pad(parts.month)}-${pad(parts.day)} ${pad(parts.hour)}:${pad(parts.minute)}:${pad(parts.second)}`;
}

export function weekdayName(epochMs: number, locale = 'en-US', timeZone?: string): string {
  const date = assertValidEpoch(epochMs);
  return new Intl.DateTimeFormat(locale, {
    ...(timeZone ? { timeZone } : {}),
    weekday: 'long',
  }).format(date);
}
