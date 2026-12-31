import { Check, CircleAlert, Info, Regex, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  REGEX_FLAGS,
  REGEX_MAX_MATCHES,
  REGEX_MAX_PATTERN,
  REGEX_MAX_TEXT,
  RegexError,
  findMatches,
  highlightMatches,
} from '@/lib/regex/regex';
import type { RegexErrorCode, RegexFlag, RegexMatch } from '@/lib/regex/regex';
import '@/styles/tool-kit.css';
import '@/styles/tool-regex.css';

interface RegexStudioProps {
  locale: string;
  messages: Messages;
}

interface RegexOutcome {
  matches: RegexMatch[];
  error: RegexErrorCode | null;
}

const FLAG_LABEL_KEYS: Record<RegexFlag, string> = {
  g: 'regex.flagG',
  i: 'regex.flagI',
  m: 'regex.flagM',
  s: 'regex.flagS',
  u: 'regex.flagU',
};

export default function RegexStudio({ locale, messages }: RegexStudioProps) {
  const t = useMemo(() => {
    const translate = createTranslator(messages);
    return (key: string, vars?: Record<string, string | number>) =>
      translate(key as TranslationKey, vars);
  }, [messages]);
  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const [pattern, setPattern] = useState('');
  const [flags, setFlags] = useState<RegexFlag[]>(['g']);
  const [text, setText] = useState('');

  const outcome = useMemo<RegexOutcome>(() => {
    if (pattern.length === 0) return { matches: [], error: null };
    try {
      return { matches: findMatches(pattern, flags, text), error: null };
    } catch (caught) {
      return {
        matches: [],
        error: caught instanceof RegexError ? caught.code : 'invalid-pattern',
      };
    }
  }, [pattern, flags, text]);

  const segments = useMemo(
    () => (outcome.matches.length > 0 ? highlightMatches(text, outcome.matches) : []),
    [outcome.matches, text],
  );

  function toggleFlag(flag: RegexFlag) {
    setFlags((current) =>
      current.includes(flag)
        ? current.filter((item) => item !== flag)
        : REGEX_FLAGS.filter((item) => item === flag || current.includes(item)),
    );
  }

  function handleClear() {
    setPattern('');
    setFlags(['g']);
    setText('');
  }

  function describeError(code: RegexErrorCode): string {
    switch (code) {
      case 'empty-pattern':
        return t('regex.errorEmptyPattern');
      case 'pattern-too-large':
        return t('regex.errorPatternTooLarge', { limit: numbers.format(REGEX_MAX_PATTERN) });
      case 'text-too-large':
        return t('regex.errorTextTooLarge', { limit: numbers.format(REGEX_MAX_TEXT) });
      case 'too-many-matches':
        return t('regex.errorTooManyMatches', { limit: numbers.format(REGEX_MAX_MATCHES) });
      case 'invalid-flags':
        return t('regex.errorFlags');
      case 'invalid-pattern':
      default:
        return t('regex.errorInvalidPattern');
    }
  }

  const hasPattern = pattern.length > 0;
  const hasEmptyMatch = outcome.matches.some((match) => match.value.length === 0);
  const statusText = outcome.error
    ? ''
    : hasPattern
      ? outcome.matches.length === 0
        ? t('regex.noMatchesTitle')
        : outcome.matches.length === 1
          ? t('regex.matchCountOne')
          : t('regex.matchCount', { count: numbers.format(outcome.matches.length) })
      : '';

  return (
    <section className="studio glass-strong kit-studio regex-studio" aria-label={t('tool.regex.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="regex-pattern">
              {t('regex.patternLabel')}
            </label>
            <input
              id="regex-pattern"
              type="text"
              className="field-input regex-pattern-input"
              value={pattern}
              placeholder={t('regex.patternPlaceholder')}
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={outcome.error !== null}
              onChange={(event) => setPattern(event.currentTarget.value)}
            />
          </div>

          <fieldset className="kit-fieldset">
            <legend className="field-label kit-legend">{t('regex.flagsLabel')}</legend>
            <div className="kit-check-grid">
              {REGEX_FLAGS.map((flag) => (
                <label key={flag} className="kit-check">
                  <input
                    type="checkbox"
                    checked={flags.includes(flag)}
                    onChange={() => toggleFlag(flag)}
                  />
                  <span>{t(FLAG_LABEL_KEYS[flag])}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <div className="kit-field">
            <label className="field-label" htmlFor="regex-text">
              {t('regex.textLabel')}
            </label>
            <textarea
              id="regex-text"
              className="field-input kit-textarea regex-text-input"
              rows={8}
              value={text}
              placeholder={t('regex.textPlaceholder')}
              dir="auto"
              spellCheck={false}
              onChange={(event) => setText(event.currentTarget.value)}
            />
          </div>

          <div className="kit-actions">
            <button type="button" className="btn btn-secondary" onClick={handleClear}>
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('regex.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Regex size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('regex.resultTitle')}
          </h2>

          {outcome.error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{describeError(outcome.error)}</p>
            </div>
          )}

          {!outcome.error && !hasPattern && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Regex size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('regex.emptyTitle')}</p>
              <p className="kit-empty-body">{t('regex.emptyBody')}</p>
            </div>
          )}

          {!outcome.error && hasPattern && outcome.matches.length === 0 && (
            <div className="kit-valid-card">
              <span className="kit-valid-icon" aria-hidden="true">
                <Check size={22} strokeWidth={2.2} />
              </span>
              <p className="kit-valid-title">{t('regex.noMatchesTitle')}</p>
              <p className="kit-valid-body">{t('regex.noMatchesBody')}</p>
            </div>
          )}

          {!outcome.error && hasPattern && outcome.matches.length > 0 && (
            <>
              <div
                className="regex-highlight"
                dir="auto"
                role="group"
                aria-label={t('regex.highlightLabel')}
              >
                {segments.map((segment, index) =>
                  segment.matched ? (
                    <mark key={index}>{segment.text}</mark>
                  ) : (
                    <span key={index}>{segment.text}</span>
                  ),
                )}
              </div>
              {hasEmptyMatch && <p className="kit-hint">{t('regex.zeroWidthHint')}</p>}
              <h3 id="regex-matches-title" className="kit-section-title">
                {t('regex.matchesLabel')}
              </h3>
              <ol className="regex-match-list" aria-labelledby="regex-matches-title">
                {outcome.matches.map((match, index) => (
                  <li key={match.index + '-' + index} className="regex-match">
                    <div className="regex-match-head">
                      <span className="regex-match-number">#{index + 1}</span>
                      <span>
                        {t('regex.matchPosition', {
                          start: numbers.format(match.index),
                          end: numbers.format(match.end),
                        })}
                      </span>
                    </div>
                    <code className="regex-match-value">
                      {match.value.length > 0 ? match.value : t('regex.emptyMatch')}
                    </code>
                    {match.groups.length > 0 ? (
                      <div className="regex-groups">
                        <span className="regex-groups-label">{t('regex.groupsLabel')}</span>
                        <ul className="regex-group-list">
                          {match.groups.map((group, groupIndex) => (
                            <li key={groupIndex} className="regex-group">
                              <span className="regex-group-index">{'$' + (groupIndex + 1)}</span>
                              <code className="regex-group-value">
                                {group === undefined || group === ''
                                  ? t('regex.emptyGroup')
                                  : group}
                              </code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <span className="regex-no-groups">{t('regex.noGroups')}</span>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('regex.notice')}
      </p>
    </section>
  );
}
