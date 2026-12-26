import { CircleAlert, Info, LetterText, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Messages } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import {
  COUNTER_MAX_CHARS,
  DEFAULT_WORDS_PER_MINUTE,
  countText,
} from '@/lib/counter/counter';
import '@/styles/tool-kit.css';
import '@/styles/tool-text-extra.css';

interface CounterStudioProps {
  locale: string;
  messages: Messages;
}

export default function CounterStudio({ locale, messages }: CounterStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const numbers = useMemo(() => new Intl.NumberFormat(locale), [locale]);
  const minutes = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }),
    [locale],
  );

  const [input, setInput] = useState('');
  const tooLarge = input.length > COUNTER_MAX_CHARS;
  const hasInput = input.length > 0;
  const stats = useMemo(
    () => (hasInput && !tooLarge ? countText(input, { locale }) : null),
    [hasInput, input, locale, tooLarge],
  );

  const statCards = stats
    ? [
        {
          key: 'characters',
          label: t('counter.charactersLabel'),
          value: numbers.format(stats.characters),
        },
        {
          key: 'charactersNoSpaces',
          label: t('counter.charactersNoSpacesLabel'),
          value: numbers.format(stats.charactersNoSpaces),
        },
        { key: 'words', label: t('counter.wordsLabel'), value: numbers.format(stats.words) },
        {
          key: 'sentences',
          label: t('counter.sentencesLabel'),
          value: numbers.format(stats.sentences),
        },
        {
          key: 'paragraphs',
          label: t('counter.paragraphsLabel'),
          value: numbers.format(stats.paragraphs),
        },
        { key: 'lines', label: t('counter.linesLabel'), value: numbers.format(stats.lines) },
        {
          key: 'reading',
          label: t('counter.readingTimeLabel'),
          value:
            stats.words === 0
              ? t('counter.readingZero')
              : stats.words < DEFAULT_WORDS_PER_MINUTE
                ? t('counter.readingUnderMinute')
                : t('counter.readingMinutes', { minutes: minutes.format(stats.readingMinutes) }),
        },
      ]
    : [];

  return (
    <section
      className="studio glass-strong kit-studio counter-studio"
      aria-label={t('tool.counter.name')}
    >
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <label className="field-label" htmlFor="counter-input">
              {t('counter.inputLabel')}
            </label>
            <textarea
              id="counter-input"
              className="field-input kit-textarea counter-textarea"
              rows={8}
              value={input}
              placeholder={t('counter.placeholder')}
              dir="auto"
              autoComplete="off"
              aria-invalid={tooLarge}
              onChange={(event) => setInput(event.currentTarget.value)}
            />
          </div>

          <div className="kit-actions">
            <button
              type="button"
              className="btn btn-secondary"
              disabled={!hasInput}
              onClick={() => setInput('')}
            >
              <Trash2 size={17} strokeWidth={1.9} aria-hidden="true" />
              {t('common.clear')}
            </button>
          </div>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <LetterText size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('counter.statsTitle')}
          </h2>

          {tooLarge && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t('counter.errorTooLarge')}</p>
            </div>
          )}

          <div className="counter-output" aria-live="polite" aria-atomic="false">
            {!tooLarge && !hasInput && (
              <div className="kit-empty">
                <span className="kit-empty-icon" aria-hidden="true">
                  <LetterText size={24} strokeWidth={1.8} />
                </span>
                <p className="kit-empty-title">{t('counter.emptyTitle')}</p>
                <p className="kit-empty-body">{t('counter.emptyBody')}</p>
              </div>
            )}

            {stats && (
              <dl className="counter-stats">
                {statCards.map((card) => (
                  <div key={card.key} className="counter-stat" data-stat={card.key}>
                    <dt className="counter-stat-label">{card.label}</dt>
                    <dd className="counter-stat-value">{card.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </div>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('counter.notice')}
      </p>
    </section>
  );
}
