import {
  CalendarClock,
  Check,
  CircleAlert,
  Clock,
  Copy,
  Globe2,
  Info,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SubmitEvent } from 'react';
import DateTimePicker from '@/components/ui/DateTimePicker';
import SelectControl from '@/components/ui/SelectControl';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { dateToWallClock, wallClockToDate } from '@/lib/timestamp/calendar';
import {
  MAX_PARTICIPANTS,
  MAX_ZONES,
  TimezoneError,
  findMeetingOverlaps,
  formatZoneTime,
  instantToWallClock,
  listTimeZones,
  normalizeTimeZone,
  resolveWallClock,
} from '@/lib/timezone/timezone';
import type { MeetingParticipant, WallClockInput, WallClockStatus } from '@/lib/timezone/timezone';
import '@/styles/tool-kit.css';
import '@/styles/tool-timezone.css';

interface TimezoneStudioProps {
  locale: string;
  messages: Messages;
}

type Mode = 'convert' | 'meeting';

interface ZoneRow {
  id: number;
  zone: string;
}

interface ParticipantRow {
  id: number;
  zone: string;
  startHour: string;
  endHour: string;
}

interface ConvertRowView {
  zone: string;
  localized: string;
  wallClock: string;
  offset: string;
  zoneName: string;
}

interface ConvertOutcome {
  status: WallClockStatus;
  utcWallClock: string;
  rows: ConvertRowView[];
}

interface MeetingZoneView {
  zone: string;
  start: string;
  end: string;
  offset: string;
}

interface MeetingSlotView {
  id: string;
  anchorZone: string;
  start: string;
  end: string;
  zones: MeetingZoneView[];
}

interface MeetingOutcome {
  anchorZone: string;
  slots: MeetingSlotView[];
}

const COPY_RESET_MS = 2000;
const DEFAULT_COMPARE_ZONES = ['America/New_York', 'Europe/London', 'Asia/Tokyo'] as const;
const PREFERRED_ZONES = [...DEFAULT_COMPARE_ZONES, 'Australia/Sydney', 'UTC'] as const;

function detectLocalZone(): string {
  try {
    return normalizeTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return 'UTC';
  }
}

function currentEpochMs(): number {
  return Date.now();
}

function pickUnusedZone(used: readonly string[]): string {
  const taken = new Set(used);
  for (const zone of PREFERRED_ZONES) {
    if (!taken.has(zone)) return zone;
  }
  return listTimeZones().find((zone) => !taken.has(zone)) ?? 'UTC';
}

function parseHour(raw: string, min: number, max: number): number | null {
  const text = raw.trim();
  if (!/^\d{1,2}$/.test(text)) return null;
  const value = Number(text);
  return Number.isInteger(value) && value >= min && value <= max ? value : null;
}

function formatLocalRange(
  locale: string,
  timeZone: string,
  startInstant: number,
  endInstant: number,
): { start: string; end: string } {
  const startWall = instantToWallClock(startInstant, timeZone);
  const endWall = instantToWallClock(endInstant, timeZone);
  const crossDay =
    startWall.year !== endWall.year ||
    startWall.month !== endWall.month ||
    startWall.day !== endWall.day;
  const formatter = new Intl.DateTimeFormat(locale, {
    timeZone,
    hour: 'numeric',
    minute: '2-digit',
    ...(crossDay ? { month: 'short', day: 'numeric' } : {}),
  });
  return {
    start: formatter.format(new Date(startInstant)),
    end: formatter.format(new Date(endInstant)),
  };
}

function errorKeyFor(caught: unknown): TranslationKey {
  if (caught instanceof TimezoneError) {
    switch (caught.code) {
      case 'invalidZone':
        return 'timezone.errorInvalidZone';
      case 'invalidWallClock':
      case 'invalidInstant':
      case 'nonexistent':
        return 'timezone.errorInvalidDate';
      case 'invalidInput':
        return 'timezone.errorInvalidInput';
    }
  }
  return 'timezone.errorGeneric';
}

export default function TimezoneStudio({ locale, messages }: TimezoneStudioProps) {
  const translate = useMemo(() => createTranslator(messages), [messages]);
  const t = (key: TranslationKey, vars?: TranslationVars): string => translate(key, vars);
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const zoneOptions = useMemo(
    () => listTimeZones().map((zone) => ({ value: zone, label: zone })),
    [],
  );

  const nextZoneIdRef = useRef(DEFAULT_COMPARE_ZONES.length + 1);
  const nextParticipantIdRef = useRef(1);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [mode, setMode] = useState<Mode>('convert');
  const [anchor, setAnchor] = useState('UTC');
  const [compareRows, setCompareRows] = useState<ZoneRow[]>(() =>
    DEFAULT_COMPARE_ZONES.map((zone, index) => ({ id: index + 1, zone })),
  );
  const [convertDate, setConvertDate] = useState<Date | null>(null);
  const [meetingDate, setMeetingDate] = useState<Date | null>(null);
  const [participants, setParticipants] = useState<ParticipantRow[]>([]);
  const [duration, setDuration] = useState('60');
  const [convertOutcome, setConvertOutcome] = useState<ConvertOutcome | null>(null);
  const [meetingOutcome, setMeetingOutcome] = useState<MeetingOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const localZone = detectLocalZone();
      setAnchor(localZone);
      const today = instantToWallClock(currentEpochMs(), localZone);
      setMeetingDate(
        wallClockToDate(
          {
            year: today.year,
            monthIndex: today.month - 1,
            day: today.day,
            hour: 0,
            minute: 0,
            second: 0,
          },
          'utc',
        ),
      );
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function clearConvertOutcome() {
    resetCopyFeedback();
    setConvertOutcome(null);
    setMeetingOutcome(null);
    setError(null);
    setStatus('');
  }

  function clearMeetingOutcome() {
    resetCopyFeedback();
    setMeetingOutcome(null);
    setConvertOutcome(null);
    setError(null);
    setStatus('');
  }

  function changeMode(next: Mode) {
    if (next === mode) return;
    resetCopyFeedback();
    setMode(next);
    setConvertOutcome(null);
    setMeetingOutcome(null);
    setError(null);
    setStatus('');
  }

  function handleAnchorChange(next: string) {
    clearConvertOutcome();
    setAnchor(next);
  }

  function handleCompareZoneChange(id: number, zone: string) {
    clearConvertOutcome();
    setCompareRows((rows) => rows.map((row) => (row.id === id ? { ...row, zone } : row)));
  }

  function addZoneRow() {
    clearConvertOutcome();
    if (compareRows.length >= MAX_ZONES - 1) {
      setError(t('timezone.errorTooManyZones'));
      return;
    }
    const id = nextZoneIdRef.current;
    nextZoneIdRef.current += 1;
    const zone = pickUnusedZone([anchor, ...compareRows.map((row) => row.zone)]);
    setCompareRows((rows) => [...rows, { id, zone }]);
  }

  function removeZoneRow(id: number) {
    clearConvertOutcome();
    setCompareRows((rows) => rows.filter((row) => row.id !== id));
  }

  function handleConvertDate(date: Date) {
    clearConvertOutcome();
    setConvertDate(date);
  }

  function handleMeetingDate(date: Date) {
    clearMeetingOutcome();
    setMeetingDate(date);
  }

  function handleDuration(next: string) {
    clearMeetingOutcome();
    setDuration(next);
  }

  function addParticipant() {
    clearMeetingOutcome();
    if (participants.length >= MAX_PARTICIPANTS) {
      setError(t('timezone.errorInvalidInput'));
      return;
    }
    const id = nextParticipantIdRef.current;
    nextParticipantIdRef.current += 1;
    const zone =
      participants.length === 0 ? anchor : pickUnusedZone([anchor, ...participants.map((row) => row.zone)]);
    setParticipants((rows) => [...rows, { id, zone, startHour: '9', endHour: '17' }]);
  }

  function updateParticipant(id: number, patch: Partial<Omit<ParticipantRow, 'id'>>) {
    clearMeetingOutcome();
    setParticipants((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function removeParticipant(id: number) {
    clearMeetingOutcome();
    setParticipants((rows) => rows.filter((row) => row.id !== id));
  }

  function runConvert(wall: WallClockInput, anchorValue: string, rows: readonly ZoneRow[]) {
    setConvertOutcome(null);
    setMeetingOutcome(null);
    setError(null);
    setStatus('');
    try {
      if (anchorValue.trim() === '') {
        setError(t('timezone.errorNoZones'));
        return;
      }
      const anchorZone = normalizeTimeZone(anchorValue);
      const zones: string[] = [anchorZone];
      for (const row of rows) {
        const raw = row.zone.trim();
        if (raw === '') continue;
        const zone = normalizeTimeZone(raw);
        if (!zones.includes(zone)) zones.push(zone);
      }
      if (zones.length > MAX_ZONES) {
        setError(t('timezone.errorTooManyZones'));
        return;
      }
      const resolution = resolveWallClock(wall, anchorZone, 'compatible');
      if (resolution.instant === null) {
        setError(t('timezone.errorInvalidDate'));
        return;
      }
      const instant = resolution.instant;
      const rowsView: ConvertRowView[] = zones.map((zone) => {
        const view = formatZoneTime(instant, zone, { locale });
        return {
          zone: view.timeZone,
          localized: view.localized,
          wallClock: view.wallClock,
          offset: view.offset,
          zoneName: view.zoneName,
        };
      });
      setConvertOutcome({
        status: resolution.status,
        utcWallClock: formatZoneTime(instant, 'UTC', { locale }).wallClock,
        rows: rowsView,
      });
      setStatus(t('timezone.statusReady'));
    } catch (caught) {
      setError(t(errorKeyFor(caught)));
    }
  }

  function handleConvert(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    if (!convertDate) {
      setConvertOutcome(null);
      setError(t('timezone.errorInvalidDate'));
      setStatus('');
      return;
    }
    const wall = dateToWallClock(convertDate, 'utc');
    runConvert(
      {
        year: wall.year,
        month: wall.monthIndex + 1,
        day: wall.day,
        hour: wall.hour,
        minute: wall.minute,
      },
      anchor,
      compareRows,
    );
  }

  function handleNow() {
    resetCopyFeedback();
    if (anchor.trim() === '') {
      setConvertOutcome(null);
      setError(t('timezone.errorNoZones'));
      setStatus('');
      return;
    }
    let zone: string;
    try {
      zone = normalizeTimeZone(anchor);
    } catch {
      setConvertOutcome(null);
      setError(t('timezone.errorInvalidZone'));
      setStatus('');
      return;
    }
    const wall = instantToWallClock(currentEpochMs(), zone);
    setConvertDate(
      wallClockToDate(
        {
          year: wall.year,
          monthIndex: wall.month - 1,
          day: wall.day,
          hour: wall.hour,
          minute: wall.minute,
          second: 0,
        },
        'utc',
      ),
    );
    runConvert(
      { year: wall.year, month: wall.month, day: wall.day, hour: wall.hour, minute: wall.minute },
      zone,
      compareRows,
    );
  }

  function handleMeeting(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    resetCopyFeedback();
    setMeetingOutcome(null);
    setConvertOutcome(null);
    setError(null);
    setStatus('');
    try {
      if (participants.length === 0) {
        setError(t('timezone.errorInvalidInput'));
        return;
      }
      if (!meetingDate) {
        setError(t('timezone.errorInvalidDate'));
        return;
      }
      const dateWall = dateToWallClock(meetingDate, 'utc');
      const durationText = duration.trim();
      if (!/^\d+$/.test(durationText)) {
        setError(t('timezone.errorInvalidInput'));
        return;
      }
      const durationMinutes = Number(durationText);
      if (!Number.isInteger(durationMinutes) || durationMinutes < 15 || durationMinutes > 720) {
        setError(t('timezone.errorInvalidInput'));
        return;
      }
      const prepared: MeetingParticipant[] = [];
      for (const participant of participants) {
        if (participant.zone.trim() === '') {
          setError(t('timezone.errorInvalidZone'));
          return;
        }
        const zone = normalizeTimeZone(participant.zone);
        const startHour = parseHour(participant.startHour, 0, 23);
        const endHour = parseHour(participant.endHour, 1, 24);
        if (startHour === null || endHour === null || endHour <= startHour) {
          setError(t('timezone.errorInvalidInput'));
          return;
        }
        prepared.push({ timeZone: zone, startHour, endHour });
      }
      const anchorZone = prepared[0]?.timeZone ?? 'UTC';
      const overlaps = findMeetingOverlaps({
        date: { year: dateWall.year, month: dateWall.monthIndex + 1, day: dateWall.day },
        participants: prepared,
        anchorTimeZone: anchorZone,
        durationMinutes,
      });
      const slots: MeetingSlotView[] = overlaps.map((slot) => {
        const anchorRange = formatLocalRange(locale, anchorZone, slot.startInstant, slot.endInstant);
        return {
          id: `${slot.startInstant}-${slot.endInstant}`,
          anchorZone,
          start: anchorRange.start,
          end: anchorRange.end,
          zones: slot.localTimes.map((entry) => {
            const range = formatLocalRange(locale, entry.timeZone, slot.startInstant, slot.endInstant);
            return {
              zone: entry.timeZone,
              start: range.start,
              end: range.end,
              offset:
                entry.startOffset === entry.endOffset
                  ? entry.startOffset
                  : `${entry.startOffset}–${entry.endOffset}`,
            };
          }),
        };
      });
      setMeetingOutcome({ anchorZone, slots });
      setStatus(t('timezone.statusReady'));
    } catch (caught) {
      setMeetingOutcome(null);
      setError(t(errorKeyFor(caught)));
    }
  }

  function convertCopyText(outcome: ConvertOutcome): string {
    const lines = [t('timezone.resultTitle'), `${t('timezone.utcLabel')}: ${outcome.utcWallClock}`];
    if (outcome.status === 'gap') lines.push(t('timezone.gapNote'));
    if (outcome.status === 'ambiguous') lines.push(t('timezone.foldNote'));
    for (const row of outcome.rows) {
      lines.push(
        `${row.zone}: ${row.localized} · ${row.wallClock} (${row.offset}${row.zoneName ? ` ${row.zoneName}` : ''})`,
      );
    }
    return lines.join('\n');
  }

  function meetingCopyText(outcome: MeetingOutcome): string {
    const lines = [t('timezone.meetingTitle')];
    for (const slot of outcome.slots) {
      lines.push(t('timezone.meetingSlot', { start: slot.start, end: slot.end, zones: slot.anchorZone }));
      for (const zone of slot.zones) {
        lines.push(`  ${zone.zone}: ${zone.start}–${zone.end} (${zone.offset})`);
      }
    }
    return lines.join('\n');
  }

  async function handleCopy(text: string) {
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(text);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) {
      setStatus(t('common.copied'));
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        setStatus((current) => (current === t('common.copied') ? '' : current));
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const isConvert = mode === 'convert';
  const selectedDate = isConvert ? convertDate : meetingDate;
  const selectedDateHandler = isConvert ? handleConvertDate : handleMeetingDate;

  return (
    <section className="studio glass-strong kit-studio timezone-studio" aria-label={t('tool.timezone.name')}>
      <div className="kit-layout">
        <form
          className="kit-controls glass-inset timezone-controls"
          aria-label={t('timezone.formLabel')}
          onSubmit={isConvert ? handleConvert : handleMeeting}
          noValidate
        >
          <div className="kit-switch">
            <span id="timezone-mode-label" className="field-label kit-switch-label">
              {t('timezone.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch timezone-mode-switch"
              role="group"
              aria-labelledby="timezone-mode-label"
            >
              {(['convert', 'meeting'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => changeMode(option)}
                >
                  {t(option === 'convert' ? 'timezone.modeConvert' : 'timezone.modeMeeting')}
                </button>
              ))}
            </div>
          </div>

          <div className="kit-field timezone-date-field">
            <span className="field-label">{t('timezone.dateLabel')}</span>
            <DateTimePicker
              locale={locale}
              messages={messages}
              value={selectedDate}
              mode="utc"
              onChange={selectedDateHandler}
              label={t('timezone.dateLabel')}
              placeholder={t('timezone.dateLabel')}
            />
          </div>

          {isConvert ? (
            <>
              <div className="kit-field">
                <label className="field-label" htmlFor="timezone-anchor-zone">
                  {t('timezone.zoneLabel')}
                </label>
                <SelectControl
                  id="timezone-anchor-zone"
                  className="kit-select timezone-select"
                  value={anchor}
                  options={zoneOptions}
                  onChange={handleAnchorChange}
                />
              </div>

              <fieldset className="kit-fieldset timezone-zones">
                <legend className="field-label kit-legend">{t('timezone.zonesLabel')}</legend>
                {compareRows.length > 0 && (
                  <ul className="timezone-zone-list">
                    {compareRows.map((row, index) => (
                      <li key={row.id} className="timezone-zone-row">
                        <SelectControl
                          id={`timezone-compare-zone-${row.id}`}
                          className="kit-select timezone-select"
                          value={row.zone}
                          options={zoneOptions}
                          onChange={(zone) => handleCompareZoneChange(row.id, zone)}
                          ariaLabel={`${t('timezone.zoneLabel')} ${numbers.format(index + 1)}`}
                        />
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm timezone-remove"
                          aria-label={t('timezone.removeZone', { zone: row.zone })}
                          onClick={() => removeZoneRow(row.id)}
                        >
                          <Trash2 size={16} strokeWidth={1.9} aria-hidden="true" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                <button
                  type="button"
                  id="timezone-add-zone"
                  className="btn btn-secondary timezone-add"
                  onClick={addZoneRow}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden="true" />
                  {t('timezone.addZone')}
                </button>
              </fieldset>

              <div className="kit-actions">
                <button
                  type="button"
                  id="timezone-now"
                  className="btn btn-secondary"
                  onClick={handleNow}
                >
                  <Clock size={17} strokeWidth={1.9} aria-hidden="true" />
                  {t('timezone.nowAction')}
                </button>
                <button type="submit" id="timezone-convert" className="btn btn-primary">
                  <CalendarClock size={17} strokeWidth={2} aria-hidden="true" />
                  {t('timezone.convertAction')}
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="kit-field">
                <label className="field-label" htmlFor="timezone-duration">
                  {t('timezone.durationLabel')}
                </label>
                <input
                  id="timezone-duration"
                  className="field-input timezone-number"
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={duration}
                  autoComplete="off"
                  onChange={(event) => handleDuration(event.currentTarget.value)}
                />
              </div>

              <fieldset className="kit-fieldset timezone-participants">
                <legend className="field-label kit-legend">{t('timezone.participantsLabel')}</legend>
                {participants.length > 0 && (
                  <ul className="timezone-participant-list">
                    {participants.map((participant, index) => {
                      const ordinal = numbers.format(index + 1);
                      const zoneId = `timezone-participant-zone-${participant.id}`;
                      const startId = `timezone-participant-start-${participant.id}`;
                      const endId = `timezone-participant-end-${participant.id}`;
                      return (
                        <li key={participant.id} className="timezone-participant">
                          <div className="timezone-participant-head">
                            <p className="timezone-participant-title">
                              {t('timezone.participantsLabel')} {ordinal}
                            </p>
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm timezone-remove"
                              aria-label={`${t('timezone.removeParticipant')} ${ordinal}`}
                              onClick={() => removeParticipant(participant.id)}
                            >
                              <Trash2 size={16} strokeWidth={1.9} aria-hidden="true" />
                            </button>
                          </div>
                          <div className="kit-field">
                            <label className="field-label" htmlFor={zoneId}>
                              {t('timezone.participantZoneLabel')}
                            </label>
                            <SelectControl
                              id={zoneId}
                              className="kit-select timezone-select"
                              value={participant.zone}
                              options={zoneOptions}
                              onChange={(zone) => updateParticipant(participant.id, { zone })}
                            />
                          </div>
                          <div className="timezone-hours">
                            <div className="kit-field">
                              <label className="field-label" htmlFor={startId}>
                                {t('timezone.startHourLabel')}
                              </label>
                              <input
                                id={startId}
                                className="field-input timezone-number"
                                type="text"
                                inputMode="numeric"
                                dir="ltr"
                                value={participant.startHour}
                                autoComplete="off"
                                onChange={(event) =>
                                  updateParticipant(participant.id, {
                                    startHour: event.currentTarget.value,
                                  })
                                }
                              />
                            </div>
                            <div className="kit-field">
                              <label className="field-label" htmlFor={endId}>
                                {t('timezone.endHourLabel')}
                              </label>
                              <input
                                id={endId}
                                className="field-input timezone-number"
                                type="text"
                                inputMode="numeric"
                                dir="ltr"
                                value={participant.endHour}
                                autoComplete="off"
                                onChange={(event) =>
                                  updateParticipant(participant.id, {
                                    endHour: event.currentTarget.value,
                                  })
                                }
                              />
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                <button
                  type="button"
                  id="timezone-add-participant"
                  className="btn btn-secondary timezone-add"
                  onClick={addParticipant}
                >
                  <Plus size={16} strokeWidth={2} aria-hidden="true" />
                  {t('timezone.addParticipant')}
                </button>
              </fieldset>

              <button type="submit" id="timezone-find-meeting" className="btn btn-primary kit-action">
                <Users size={17} strokeWidth={2} aria-hidden="true" />
                {t('timezone.meetingAction')}
              </button>
            </>
          )}
        </form>

        <div className="kit-result glass-inset timezone-result">
          <h2 className="kit-result-title">
            <Globe2 size={18} strokeWidth={1.9} aria-hidden="true" />
            {isConvert ? t('timezone.resultTitle') : t('timezone.meetingTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box timezone-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          {isConvert
            ? convertOutcome
              ? (
                  <>
                    {convertOutcome.status === 'gap' && (
                      <p className="notice notice-warning kit-notice timezone-gap-note">
                        <Info size={17} strokeWidth={2} aria-hidden="true" />
                        {t('timezone.gapNote')}
                      </p>
                    )}
                    {convertOutcome.status === 'ambiguous' && (
                      <p className="notice notice-warning kit-notice timezone-fold-note">
                        <Info size={17} strokeWidth={2} aria-hidden="true" />
                        {t('timezone.foldNote')}
                      </p>
                    )}
                    <p className="timezone-utc-summary">
                      <span className="timezone-summary-label">{t('timezone.utcLabel')}</span>
                      <span dir="ltr">{convertOutcome.utcWallClock}</span>
                    </p>
                    <ul className="timezone-result-list">
                      {convertOutcome.rows.map((row) => (
                        <li key={row.zone} className="timezone-result-card">
                          <div className="timezone-card-head">
                            <span className="timezone-card-zone-label">
                              {t('timezone.zoneColumn')}
                            </span>
                            <p className="timezone-card-zone" dir="ltr">
                              {row.zone}
                            </p>
                            {row.zoneName && (
                              <span className="timezone-card-badge" dir="ltr">
                                {row.zoneName}
                              </span>
                            )}
                          </div>
                          <dl className="timezone-card-meta">
                            <div className="timezone-meta-item is-primary">
                              <dt>{t('timezone.localLabel')}</dt>
                              <dd dir="auto">{row.localized}</dd>
                            </div>
                            <div className="timezone-meta-item">
                              <dt>{t('timezone.timeLabel')}</dt>
                              <dd dir="ltr">{row.wallClock}</dd>
                            </div>
                            <div className="timezone-meta-item">
                              <dt>{t('timezone.offsetLabel')}</dt>
                              <dd dir="ltr">{row.offset}</dd>
                            </div>
                          </dl>
                        </li>
                      ))}
                    </ul>
                    <div className="kit-copy-row">
                      <button
                        type="button"
                        id="timezone-copy"
                        className="btn btn-secondary"
                        onClick={() => void handleCopy(convertCopyText(convertOutcome))}
                      >
                        {copied ? (
                          <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                        ) : (
                          <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                        )}
                        {copied ? t('common.copied') : t('timezone.copyResult')}
                      </button>
                    </div>
                  </>
                )
              : (
                  !error && (
                    <div className="kit-empty timezone-empty">
                      <span className="kit-empty-icon" aria-hidden="true">
                        <Globe2 size={24} strokeWidth={1.8} />
                      </span>
                      <p className="kit-empty-title">{t('timezone.emptyTitle')}</p>
                      <p className="kit-empty-body">{t('timezone.emptyBody')}</p>
                    </div>
                  )
                )
            : meetingOutcome
              ? (
                  meetingOutcome.slots.length === 0
                    ? (
                        <div className="kit-empty timezone-empty timezone-no-overlap">
                          <span className="kit-empty-icon" aria-hidden="true">
                            <Users size={24} strokeWidth={1.8} />
                          </span>
                          <p className="kit-empty-body">{t('timezone.meetingNoOverlap')}</p>
                        </div>
                      )
                    : (
                        <>
                          <ul className="timezone-slot-list">
                            {meetingOutcome.slots.map((slot) => (
                              <li key={slot.id} className="timezone-slot">
                                <h3 className="timezone-slot-title">
                                  {t('timezone.meetingSlot', {
                                    start: slot.start,
                                    end: slot.end,
                                    zones: slot.anchorZone,
                                  })}
                                </h3>
                                <dl className="timezone-slot-zones">
                                  {slot.zones.map((zone, index) => (
                                    <div key={`${zone.zone}-${index}`} className="timezone-slot-row">
                                      <div className="timezone-slot-cell is-zone">
                                        <dt>{t('timezone.zoneColumn')}</dt>
                                        <dd dir="ltr">{zone.zone}</dd>
                                      </div>
                                      <div className="timezone-slot-cell">
                                        <dt>{t('timezone.localLabel')}</dt>
                                        <dd dir="auto">
                                          {zone.start}–{zone.end}
                                        </dd>
                                      </div>
                                      <div className="timezone-slot-cell is-offset">
                                        <dt>{t('timezone.offsetLabel')}</dt>
                                        <dd dir="ltr">{zone.offset}</dd>
                                      </div>
                                    </div>
                                  ))}
                                </dl>
                              </li>
                            ))}
                          </ul>
                          <div className="kit-copy-row">
                            <button
                              type="button"
                              id="timezone-copy"
                              className="btn btn-secondary"
                              onClick={() => void handleCopy(meetingCopyText(meetingOutcome))}
                            >
                              {copied ? (
                                <Check size={16} strokeWidth={2.2} aria-hidden="true" />
                              ) : (
                                <Copy size={16} strokeWidth={1.9} aria-hidden="true" />
                              )}
                              {copied ? t('common.copied') : t('timezone.copyResult')}
                            </button>
                          </div>
                        </>
                      )
                )
              : (
                  !error && (
                    <div className="kit-empty timezone-empty">
                      <span className="kit-empty-icon" aria-hidden="true">
                        <Users size={24} strokeWidth={1.8} />
                      </span>
                      <p className="kit-empty-title">{t('timezone.meetingEmptyTitle')}</p>
                      <p className="kit-empty-body">{t('timezone.meetingEmptyBody')}</p>
                    </div>
                  )
                )}

          {copyFailed && (
            <div className="notice notice-danger kit-error-box timezone-copy-error" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('common.copyError')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {status}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice timezone-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('timezone.notice')}
      </p>
    </section>
  );
}
