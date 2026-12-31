/**
 * Pure IANA time-zone engine for a time-zone converter and meeting planner.
 * Uses only Intl: no network, no dependencies. Wall-clock fields are explicit
 * (month 1-12, 24-hour clock), every input is validated, and DST gaps/folds are
 * reported instead of silently collapsed. Offsets are whole minutes, which is
 * exact for all modern zones (historical sub-minute LMT offsets round).
 */

export type TimezoneErrorCode =
  | 'invalidZone'
  | 'invalidInstant'
  | 'invalidWallClock'
  | 'invalidInput'
  | 'nonexistent';

export class TimezoneError extends Error {
  readonly code: TimezoneErrorCode;

  constructor(code: TimezoneErrorCode, message?: string) {
    super(message ?? `Time zone conversion failed: ${code}`);
    this.name = 'TimezoneError';
    this.code = code;
  }
}

export const MAX_INSTANT = 8_640_000_000_000_000;
export const MAX_ZONE_LENGTH = 64;
export const MAX_ZONES = 50;
export const MAX_PARTICIPANTS = 24;

const MINUTE_MS = 60_000;
const DAY_MS = 86_400_000;
const MAX_FORMATTERS = 128;
const ZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;
const SAMPLE_OFFSETS_MS = [-2 * DAY_MS, -DAY_MS, 0, DAY_MS, 2 * DAY_MS];

export interface WallClock {
  year: number;
  /** 1 = January … 12 = December. */
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

export type WallClockInput = Omit<WallClock, 'second'> & { second?: number };

const pad = (value: number, length = 2) => String(value).padStart(length, '0');

function isLeapYear(year: number): boolean {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
}

function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28;
  return [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

/** Interpret wall-clock fields as if they were UTC; the basis for offset math. */
function wallAsUtc(wall: WallClock): number {
  const date = new Date(0);
  date.setUTCFullYear(wall.year, wall.month - 1, wall.day);
  date.setUTCHours(wall.hour, wall.minute, wall.second, 0);
  return date.getTime();
}

function assertWallClock(wall: WallClockInput): WallClock {
  const second = wall.second ?? 0;
  const fields = [wall.year, wall.month, wall.day, wall.hour, wall.minute, second];
  if (!fields.every((value) => Number.isInteger(value))) {
    throw new TimezoneError('invalidWallClock', 'Wall-clock fields must be whole numbers.');
  }
  if (
    wall.month < 1 ||
    wall.month > 12 ||
    wall.day < 1 ||
    wall.day > daysInMonth(wall.year, wall.month)
  ) {
    throw new TimezoneError('invalidWallClock', 'Wall-clock date is not a real calendar day.');
  }
  if (
    wall.hour < 0 ||
    wall.hour > 23 ||
    wall.minute < 0 ||
    wall.minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    throw new TimezoneError('invalidWallClock', 'Wall-clock time must be 00:00:00 through 23:59:59.');
  }
  const normalized: WallClock = {
    year: wall.year,
    month: wall.month,
    day: wall.day,
    hour: wall.hour,
    minute: wall.minute,
    second,
  };
  const epoch = wallAsUtc(normalized);
  if (!Number.isFinite(epoch) || Math.abs(epoch) > MAX_INSTANT) {
    throw new TimezoneError('invalidWallClock', 'Wall-clock date is outside the supported range.');
  }
  return normalized;
}

export function assertInstant(instant: number): number {
  if (typeof instant !== 'number' || !Number.isFinite(instant) || Math.abs(instant) > MAX_INSTANT) {
    throw new TimezoneError('invalidInstant', 'Instant must be a finite epoch-millisecond value in range.');
  }
  return Math.trunc(instant);
}

const formatterCache = new Map<string, Intl.DateTimeFormat>();

function remember<T>(cache: Map<string, T>, key: string, value: T): T {
  if (cache.size >= MAX_FORMATTERS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
  return value;
}

function getFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = formatterCache.get(timeZone);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      era: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    });
  } catch {
    throw new TimezoneError('invalidZone', `Unknown time zone "${timeZone}".`);
  }
  return remember(formatterCache, timeZone, formatter);
}

/** Validate an IANA zone name and return it trimmed; rejects junk and offset strings. */
export function normalizeTimeZone(raw: string): string {
  const zone = typeof raw === 'string' ? raw.trim() : '';
  if (zone.length === 0 || zone.length > MAX_ZONE_LENGTH || !ZONE_PATTERN.test(zone)) {
    throw new TimezoneError('invalidZone', `Unknown time zone "${String(raw)}".`);
  }
  getFormatter(zone);
  return zone;
}

export function isValidTimeZone(raw: string): boolean {
  try {
    normalizeTimeZone(raw);
    return true;
  } catch {
    return false;
  }
}

let cachedZoneList: readonly string[] | null = null;

/** Supported IANA zones plus UTC, sorted once and frozen. */
export function listTimeZones(): readonly string[] {
  if (cachedZoneList) return cachedZoneList;
  const zones = new Set<string>(['UTC']);
  if (typeof Intl.supportedValuesOf === 'function') {
    try {
      for (const zone of Intl.supportedValuesOf('timeZone')) zones.add(zone);
    } catch {
      // ponytail: runtimes without supportedValuesOf('timeZone') still offer UTC.
    }
  }
  cachedZoneList = Object.freeze([...zones].sort());
  return cachedZoneList;
}

function zoneParts(formatter: Intl.DateTimeFormat, instant: number): WallClock {
  const values: Record<string, number> = {};
  let era = '';
  for (const part of formatter.formatToParts(new Date(instant))) {
    if (part.type === 'era') era = part.value;
    else if (part.type !== 'literal') values[part.type] = Number(part.value);
  }
  const eraYear = values.year ?? 0;
  return {
    year: /^B/i.test(era) ? 1 - eraYear : eraYear,
    month: values.month ?? 0,
    day: values.day ?? 0,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
    second: values.second ?? 0,
  };
}

/** Minutes east of UTC at an instant (already validated zone). */
function offsetAt(zone: string, instant: number): number {
  const wall = zoneParts(getFormatter(zone), instant);
  const truncatedSecond = Math.floor(instant / 1000) * 1000;
  return Math.round((wallAsUtc(wall) - truncatedSecond) / MINUTE_MS);
}

export function instantToWallClock(instant: number, timeZone: string): WallClock {
  const zone = normalizeTimeZone(timeZone);
  return zoneParts(getFormatter(zone), assertInstant(instant));
}

export function getOffsetMinutes(instant: number, timeZone: string): number {
  const zone = normalizeTimeZone(timeZone);
  return offsetAt(zone, assertInstant(instant));
}

/** Render whole offset minutes as ±HH:MM. */
export function formatOffset(offsetMinutes: number): string {
  if (!Number.isInteger(offsetMinutes) || Math.abs(offsetMinutes) >= 24 * 60) {
    throw new TimezoneError('invalidInput', 'Offset must be whole minutes between -1439 and 1439.');
  }
  const sign = offsetMinutes < 0 ? '-' : '+';
  const absolute = Math.abs(offsetMinutes);
  return `${sign}${pad(Math.floor(absolute / 60))}:${pad(absolute % 60)}`;
}

function formatYear(year: number): string {
  return year < 0 ? `-${pad(-year, 4)}` : pad(year, 4);
}

export function formatWallClock(wall: WallClockInput): string {
  const value = assertWallClock(wall);
  return `${formatYear(value.year)}-${pad(value.month)}-${pad(value.day)} ${pad(value.hour)}:${pad(value.minute)}:${pad(value.second)}`;
}

export function formatIsoDateTime(wall: WallClockInput, offsetMinutes: number): string {
  const value = assertWallClock(wall);
  return `${formatYear(value.year)}-${pad(value.month)}-${pad(value.day)}T${pad(value.hour)}:${pad(value.minute)}:${pad(value.second)}${formatOffset(offsetMinutes)}`;
}

export type WallClockStatus = 'exact' | 'ambiguous' | 'gap';
export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';

export interface WallClockResolution {
  status: WallClockStatus;
  /** Epoch-ms instants matching the wall clock, ascending: exact 1, ambiguous 2, gap 0. */
  candidates: number[];
  /** UTC offsets in minutes, parallel to `candidates`. */
  candidateOffsets: number[];
  /** Gaps only: skipped minutes and the shifted-forward instant used by 'compatible'. */
  gap: { minutes: number; shiftedInstant: number } | null;
  /** Instant selected by the disambiguation mode; null only for 'reject' on ambiguous/gap. */
  instant: number | null;
}

function sameWall(a: WallClock, b: WallClock): boolean {
  return (
    a.year === b.year &&
    a.month === b.month &&
    a.day === b.day &&
    a.hour === b.hour &&
    a.minute === b.minute &&
    a.second === b.second
  );
}

/**
 * Resolve a local wall clock in a zone, reporting DST folds ('ambiguous') and
 * skipped times ('gap') instead of hiding them. 'compatible' picks the earlier
 * instant for folds and shifts gap times forward by the gap (ICU/Java default).
 */
export function resolveWallClock(
  wall: WallClockInput,
  timeZone: string,
  disambiguation: Disambiguation = 'compatible',
): WallClockResolution {
  const zone = normalizeTimeZone(timeZone);
  const target = assertWallClock(wall);
  const formatter = getFormatter(zone);
  const wallUtc = wallAsUtc(target);
  const offsets = new Set<number>();
  for (const delta of SAMPLE_OFFSETS_MS) {
    const sample = wallUtc + delta;
    if (Math.abs(sample) <= MAX_INSTANT) offsets.add(offsetAt(zone, sample));
  }
  const found: Array<{ instant: number; offset: number }> = [];
  const seen = new Set<number>();
  for (const offset of offsets) {
    const candidate = wallUtc - offset * MINUTE_MS;
    if (Math.abs(candidate) > MAX_INSTANT || seen.has(candidate)) continue;
    if (!sameWall(zoneParts(formatter, candidate), target)) continue;
    seen.add(candidate);
    found.push({ instant: candidate, offset });
  }
  found.sort((a, b) => a.instant - b.instant);
  if (found.length > 0) {
    const candidates = found.map((entry) => entry.instant);
    const candidateOffsets = found.map((entry) => entry.offset);
    const status: WallClockStatus = candidates.length > 1 ? 'ambiguous' : 'exact';
    const first = candidates[0] ?? null;
    let instant: number | null = first;
    if (status === 'ambiguous') {
      if (disambiguation === 'later') instant = candidates[1] ?? null;
      else if (disambiguation === 'reject') instant = null;
    }
    return { status, candidates, candidateOffsets, gap: null, instant };
  }
  const before = offsetAt(zone, Math.max(-MAX_INSTANT, wallUtc - 2 * DAY_MS));
  const after = offsetAt(zone, Math.min(MAX_INSTANT, wallUtc + 2 * DAY_MS));
  const shiftedInstant = wallUtc - before * MINUTE_MS;
  const gap = { minutes: Math.max(0, after - before), shiftedInstant };
  return {
    status: 'gap',
    candidates: [],
    candidateOffsets: [],
    gap,
    instant: disambiguation === 'reject' ? null : gap.shiftedInstant,
  };
}

/** Resolve a wall clock to one instant, throwing when 'reject' hits a gap/fold. */
export function wallClockToInstant(
  wall: WallClockInput,
  timeZone: string,
  disambiguation: Disambiguation = 'compatible',
): number {
  const resolution = resolveWallClock(wall, timeZone, disambiguation);
  if (resolution.instant === null) {
    throw new TimezoneError('nonexistent', `Wall-clock time does not exist unambiguously in ${timeZone}.`);
  }
  return resolution.instant;
}

export interface ZoneFormatOptions {
  /** BCP 47 locale for the localized string. Default 'en-US'. */
  locale?: string;
  includeSeconds?: boolean;
}

export interface ZoneTimeView {
  timeZone: string;
  instant: number;
  wall: WallClock;
  offsetMinutes: number;
  /** ±HH:MM offset from UTC. */
  offset: string;
  /** ISO 8601 local date-time with offset, e.g. 2024-03-10T03:30:00-04:00. */
  iso: string;
  /** Wall-clock text, e.g. 2024-03-10 03:30:00. */
  wallClock: string;
  /** Locale-aware date/time rendered by Intl. */
  localized: string;
  /** Short zone label from Intl in en-US, e.g. EDT, EST, GMT+7. */
  zoneName: string;
}

const localizedFormatters = new Map<string, Intl.DateTimeFormat>();
const zoneNameFormatters = new Map<string, Intl.DateTimeFormat>();

function localizedFormatter(locale: string, zone: string, includeSeconds: boolean): Intl.DateTimeFormat {
  const key = `${locale}|${zone}|${includeSeconds ? 's' : 'm'}`;
  const cached = localizedFormatters.get(key);
  if (cached) return cached;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat(locale, {
      timeZone: zone,
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
    });
  } catch {
    throw new TimezoneError('invalidInput', `Invalid locale "${locale}".`);
  }
  return remember(localizedFormatters, key, formatter);
}

function zoneNameAt(zone: string, instant: number): string {
  let formatter = zoneNameFormatters.get(zone);
  if (!formatter) {
    formatter = remember(
      zoneNameFormatters,
      zone,
      new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'short' }),
    );
  }
  const part = formatter.formatToParts(new Date(instant)).find((item) => item.type === 'timeZoneName');
  return part?.value ?? '';
}

/** Format one instant in one zone with wall clock, offset and Intl label. */
export function formatZoneTime(
  instant: number,
  timeZone: string,
  options: ZoneFormatOptions = {},
): ZoneTimeView {
  const zone = normalizeTimeZone(timeZone);
  const at = assertInstant(instant);
  const wall = zoneParts(getFormatter(zone), at);
  const offsetMinutes = Math.round((wallAsUtc(wall) - Math.floor(at / 1000) * 1000) / MINUTE_MS);
  const locale = options.locale ?? 'en-US';
  return {
    timeZone: zone,
    instant: at,
    wall,
    offsetMinutes,
    offset: formatOffset(offsetMinutes),
    iso: formatIsoDateTime(wall, offsetMinutes),
    wallClock: formatWallClock(wall),
    localized: localizedFormatter(locale, zone, options.includeSeconds ?? true).format(new Date(at)),
    zoneName: zoneNameAt(zone, at),
  };
}

/** Format the same instant side by side across zones (0-50). */
export function formatZoneComparison(
  instant: number,
  timeZones: readonly string[],
  options: ZoneFormatOptions = {},
): ZoneTimeView[] {
  const at = assertInstant(instant);
  if (!Array.isArray(timeZones) || timeZones.length > MAX_ZONES) {
    throw new TimezoneError('invalidInput', `Compare at most ${MAX_ZONES} time zones.`);
  }
  return timeZones.map((zone) => formatZoneTime(at, zone, options));
}

export interface MeetingParticipant {
  timeZone: string;
  /** Local hour the working day starts, 0-23. Default 9. */
  startHour?: number;
  /** Local hour the working day ends, 1-24. Default 17. */
  endHour?: number;
}

export interface MeetingOverlapOptions {
  /** Calendar date (month 1-12) in the anchor zone's local day. */
  date: { year: number; month: number; day: number };
  participants: readonly MeetingParticipant[];
  /** Zone whose local day `date` names. Default: the first participant's zone. */
  anchorTimeZone?: string;
  /** Meeting length in minutes, 15-720. Default 60. */
  durationMinutes?: number;
  /** Scan step in minutes, 15-60. Default 30. */
  stepMinutes?: number;
  /** Max merged overlap windows returned, 1-48. Default 12. */
  maxResults?: number;
}

export interface MeetingOverlap {
  startInstant: number;
  endInstant: number;
  /** Local start/end wall clocks and offsets per participant for this window. */
  localTimes: Array<{
    timeZone: string;
    start: WallClock;
    end: WallClock;
    startOffset: string;
    endOffset: string;
  }>;
}

function wallDayNumber(wall: WallClock): number {
  const date = new Date(0);
  date.setUTCFullYear(wall.year, wall.month - 1, wall.day);
  date.setUTCHours(0, 0, 0, 0);
  return Math.round(date.getTime() / DAY_MS);
}

function inWorkingHours(
  formatter: Intl.DateTimeFormat,
  startInstant: number,
  durationMs: number,
  workStart: number,
  workEnd: number,
): boolean {
  const startWall = zoneParts(formatter, startInstant);
  const endWall = zoneParts(formatter, startInstant + durationMs);
  const startMinutes = startWall.hour * 60 + startWall.minute;
  const dayDelta = Math.max(0, wallDayNumber(endWall) - wallDayNumber(startWall));
  const endMinutes = endWall.hour * 60 + endWall.minute + dayDelta * 1440;
  return startMinutes >= workStart && endMinutes <= workEnd;
}

/**
 * Find merged instants where every participant's local working hours overlap.
 * Working hours are evaluated on the actual local wall clock, so DST shifts
 * move the suggested windows with the clocks.
 */
export function findMeetingOverlaps(options: MeetingOverlapOptions): MeetingOverlap[] {
  const { date, participants } = options;
  if (!Array.isArray(participants) || participants.length === 0 || participants.length > MAX_PARTICIPANTS) {
    throw new TimezoneError('invalidInput', `Provide between 1 and ${MAX_PARTICIPANTS} participants.`);
  }
  const durationMinutes = options.durationMinutes ?? 60;
  const stepMinutes = options.stepMinutes ?? 30;
  const maxResults = options.maxResults ?? 12;
  if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
    throw new TimezoneError('invalidInput', 'durationMinutes must be a whole number between 15 and 720.');
  }
  if (!Number.isInteger(stepMinutes) || stepMinutes < 15 || stepMinutes > 60) {
    throw new TimezoneError('invalidInput', 'stepMinutes must be a whole number between 15 and 60.');
  }
  if (!Number.isInteger(maxResults) || maxResults < 1 || maxResults > 48) {
    throw new TimezoneError('invalidInput', 'maxResults must be a whole number between 1 and 48.');
  }
  assertWallClock({ ...date, hour: 0, minute: 0, second: 0 });
  const prepared = participants.map((participant, index) => {
    const zone = normalizeTimeZone(participant.timeZone);
    const startHour = participant.startHour ?? 9;
    const endHour = participant.endHour ?? 17;
    if (
      !Number.isInteger(startHour) ||
      !Number.isInteger(endHour) ||
      startHour < 0 ||
      startHour > 23 ||
      endHour < 1 ||
      endHour > 24 ||
      endHour <= startHour
    ) {
      throw new TimezoneError(
        'invalidInput',
        `Participant ${index + 1} working hours must satisfy 0 <= startHour < endHour <= 24.`,
      );
    }
    return { zone, formatter: getFormatter(zone), workStart: startHour * 60, workEnd: endHour * 60 };
  });
  const anchorZone = options.anchorTimeZone === undefined ? prepared[0]?.zone ?? 'UTC' : normalizeTimeZone(options.anchorTimeZone);
  const dayStart = wallClockToInstant({ ...date, hour: 0, minute: 0 }, anchorZone);
  const next = new Date(0);
  next.setUTCFullYear(date.year, date.month - 1, date.day + 1);
  next.setUTCHours(0, 0, 0, 0);
  const dayEnd = wallClockToInstant(
    { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(), hour: 0, minute: 0 },
    anchorZone,
  );
  const durationMs = durationMinutes * MINUTE_MS;
  const stepMs = stepMinutes * MINUTE_MS;
  const last = dayEnd - durationMs;
  const windows: Array<{ start: number; end: number }> = [];
  for (let slot = dayStart; slot <= last; slot += stepMs) {
    if (Math.abs(slot) > MAX_INSTANT || Math.abs(slot + durationMs) > MAX_INSTANT) continue;
    const fits = prepared.every((entry) =>
      inWorkingHours(entry.formatter, slot, durationMs, entry.workStart, entry.workEnd),
    );
    if (!fits) continue;
    const previous = windows[windows.length - 1];
    if (previous && slot <= previous.end) previous.end = Math.max(previous.end, slot + durationMs);
    else windows.push({ start: slot, end: slot + durationMs });
  }
  return windows.slice(0, maxResults).map((window) => ({
    startInstant: window.start,
    endInstant: window.end,
    localTimes: prepared.map((entry) => ({
      timeZone: entry.zone,
      start: zoneParts(entry.formatter, window.start),
      end: zoneParts(entry.formatter, window.end),
      startOffset: formatOffset(offsetAt(entry.zone, window.start)),
      endOffset: formatOffset(offsetAt(entry.zone, window.end)),
    })),
  }));
}
