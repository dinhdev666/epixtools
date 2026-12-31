import { CalendarClock, Check, CircleAlert, Copy, Info, ListChecks } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import { CRON_FIELD_ORDER, CronError, nextRuns, parseCron } from '@/lib/cron/cron';
import type { CronField, CronFieldName, CronSchedule } from '@/lib/cron/cron';
import '@/styles/tool-kit.css';
import '@/styles/tool-cron.css';

interface CronStudioProps {
  locale: string;
  messages: Messages;
}

type StudioKey = TranslationKey | `cron.${string}` | `tool.cron.${string}`;

const COPY_RESET_MS = 2000;
const RUN_COUNT = 5;
const WEEKDAY_ANCHOR = Date.UTC(2024, 0, 7); // Sunday
const DAY_MS = 86_400_000;
const subscribeNoop = () => () => {};
const getClientHydration = () => true;
const getServerHydration = () => false;

const FIELD_LABEL_KEYS: Record<CronFieldName, StudioKey> = {
  minute: 'cron.fieldMinute',
  hour: 'cron.fieldHour',
  dayOfMonth: 'cron.fieldDayOfMonth',
  month: 'cron.fieldMonth',
  dayOfWeek: 'cron.fieldDayOfWeek',
};

const FIELD_ALL_KEYS: Record<CronFieldName, StudioKey> = {
  minute: 'cron.meaningMinuteAll',
  hour: 'cron.meaningHourAll',
  dayOfMonth: 'cron.meaningDayOfMonthAll',
  month: 'cron.meaningMonthAll',
  dayOfWeek: 'cron.meaningDayOfWeekAll',
};

const FIELD_VALUE_KEYS: Record<CronFieldName, StudioKey> = {
  minute: 'cron.meaningMinute',
  hour: 'cron.meaningHour',
  dayOfMonth: 'cron.meaningDayOfMonth',
  month: 'cron.meaningMonth',
  dayOfWeek: 'cron.meaningDayOfWeek',
};

function cronErrorKey(caught: unknown): StudioKey {
  if (caught instanceof CronError) {
    if (caught.code === 'empty') return 'cron.errorEmpty';
    if (caught.code === 'fieldCount') return 'cron.errorFieldCount';
    if (caught.code === 'syntax') return 'cron.errorSyntax';
    if (caught.code === 'range') return 'cron.errorRange';
    if (caught.code === 'rangeOrder') return 'cron.errorRangeOrder';
    if (caught.code === 'step') return 'cron.errorStep';
  }
  return 'cron.errorGeneric';
}

function weekdayName(locale: string, value: number): string {
  try {
    return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(
      new Date(WEEKDAY_ANCHOR + value * DAY_MS),
    );
  } catch {
    return String(value);
  }
}

function monthName(locale: string, value: number): string {
  try {
    return new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2024, value - 1, 1)),
    );
  } catch {
    return String(value);
  }
}

function formatRun(locale: string, date: Date): string {
  try {
    return new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZoneName: 'short',
    }).format(date);
  } catch {
    return date.toISOString();
  }
}

function describeField(
  field: CronField,
  locale: string,
  t: (key: StudioKey, vars?: TranslationVars) => string,
): string {
  if (field.unrestricted) return t(FIELD_ALL_KEYS[field.name]);
  if (field.name === 'dayOfWeek') {
    return t(FIELD_VALUE_KEYS.dayOfWeek, {
      values: field.values.map((value) => weekdayName(locale, value)).join(', '),
    });
  }
  if (field.name === 'month') {
    return t(FIELD_VALUE_KEYS.month, {
      values: field.values.map((value) => monthName(locale, value)).join(', '),
    });
  }
  return t(FIELD_VALUE_KEYS[field.name], { values: field.values.join(', ') });
}

interface CronOutcome {
  schedule: CronSchedule | null;
  runs: Date[];
  error: StudioKey | null;
}

export default function CronStudio({ locale, messages }: CronStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages) as (key: string, vars?: TranslationVars) => string;
    return (key: StudioKey, vars?: TranslationVars) => translate(key, vars);
  }, [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [expression, setExpression] = useState('*/15 9-17 * * 1-5');
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const hydrated = useSyncExternalStore(subscribeNoop, getClientHydration, getServerHydration);

  useEffect(() => {
    return () => {
      copySeqRef.current += 1;
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        setNow(Date.now());
        schedule();
      }, 60_000 - (Date.now() % 60_000) + 50);
    };
    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      setNow(Date.now());
      schedule();
    };
    schedule();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      if (timer !== null) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [hydrated]);

  const outcome = useMemo<CronOutcome>(() => {
    try {
      const schedule = parseCron(expression);
      return {
        schedule,
        runs: hydrated ? nextRuns(schedule, { from: new Date(now), count: RUN_COUNT }) : [],
        error: null,
      };
    } catch (caught) {
      return { schedule: null, runs: [], error: cronErrorKey(caught) };
    }
  }, [expression, hydrated, now]);

  function resetCopyFeedback() {
    copySeqRef.current += 1;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    setCopied(false);
    setCopyFailed(false);
  }

  function handleExpression(next: string) {
    resetCopyFeedback();
    setNow(Date.now());
    setExpression(next);
  }

  async function handleCopy() {
    const schedule = outcome.schedule;
    if (!schedule) return;
    const seq = copySeqRef.current + 1;
    copySeqRef.current = seq;
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }
    const ok = await writeClipboard(schedule.normalized);
    if (seq !== copySeqRef.current) return;
    setCopied(ok);
    setCopyFailed(!ok);
    if (ok) {
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const schedule = outcome.schedule;
  const errorKey = outcome.error;

  return (
    <section className="studio glass-strong kit-studio cron-studio" aria-label={t('tool.cron.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="cron-input">
              {t('cron.inputLabel')}
            </label>
            <input
              id="cron-input"
              className="field-input cron-input"
              type="text"
              value={expression}
              placeholder={t('cron.inputPlaceholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={errorKey !== null}
              aria-describedby="cron-input-hint"
              onChange={(event) => handleExpression(event.currentTarget.value)}
            />
            <p id="cron-input-hint" className="field-hint kit-hint">
              {t('cron.inputHint')}
            </p>
          </div>

          <p className="field-hint kit-hint cron-order-hint">{t('cron.fieldOrderHint')}</p>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <CalendarClock size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('cron.resultTitle')}
          </h2>

          {errorKey !== null ? (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(errorKey)}</p>
            </div>
          ) : schedule ? (
            <>
              <section className="cron-section" aria-labelledby="cron-normalized-heading">
                <h3 id="cron-normalized-heading" className="kit-section-title">
                  {t('cron.normalizedTitle')}
                </h3>
                <p className="cron-normalized" dir="ltr">
                  {schedule.normalized}
                </p>
                <div className="kit-copy-row">
                  <button
                    type="button"
                    className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                    onClick={() => void handleCopy()}
                  >
                    {copied ? (
                      <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                    ) : (
                      <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                    )}
                    {copied ? t('cron.copied') : t('cron.copy')}
                  </button>
                </div>
                {copyFailed && (
                  <div className="notice notice-danger kit-error-box" role="alert">
                    <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                    <p>{t('cron.copyError')}</p>
                  </div>
                )}
              </section>

              <section className="cron-section" aria-labelledby="cron-fields-heading">
                <h3 id="cron-fields-heading" className="kit-section-title">
                  <ListChecks size={16} strokeWidth={1.9} aria-hidden="true" />
                  {t('cron.fieldsTitle')}
                </h3>
                <ul className="cron-fields">
                  {CRON_FIELD_ORDER.map((name) => {
                    const field = schedule.fields[name];
                    return (
                      <li key={name} className="cron-field">
                        <div className="cron-field-head">
                          <span className="cron-field-name">{t(FIELD_LABEL_KEYS[name])}</span>
                          <code className="cron-field-code" dir="ltr">
                            {field.normalized}
                          </code>
                        </div>
                        <span className="cron-field-meaning">{describeField(field, locale, t)}</span>
                      </li>
                    );
                  })}
                </ul>
                <p className="notice notice-warning cron-day-rule">
                  {t(schedule.dayRule === 'or' ? 'cron.dayRuleOr' : 'cron.dayRuleAnd')}
                </p>
              </section>

              <section className="cron-section" aria-labelledby="cron-runs-heading">
                <h3 id="cron-runs-heading" className="kit-section-title">
                  <CalendarClock size={16} strokeWidth={1.9} aria-hidden="true" />
                  {t('cron.nextRunsTitle')}
                </h3>
                {outcome.runs.length > 0 ? (
                  <ol className="cron-runs">
                    {outcome.runs.map((run, index) => (
                      <li key={run.getTime()} className="cron-run">
                        <span className="cron-run-index" aria-hidden="true">
                          {index + 1}
                        </span>
                        <span className="cron-run-time">{formatRun(locale, run)}</span>
                      </li>
                    ))}
                  </ol>
                ) : hydrated ? (
                  <p className="cron-no-runs">{t('cron.noRuns')}</p>
                ) : null}
                <p className="field-hint kit-hint">{t('cron.localTimeNote')}</p>
              </section>
            </>
          ) : null}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('cron.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('cron.notice')}
      </p>
    </section>
  );
}
