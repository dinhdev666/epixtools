import {
  ArrowRight,
  ArrowRightLeft,
  Check,
  CircleAlert,
  Copy,
  Info,
  Ruler,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator } from '@/i18n/translate';
import { writeClipboard } from '@/lib/clipboard';
import {
  DEFAULT_UNIT_PAIRS,
  UNIT_CATEGORIES,
  UNITS_BY_CATEGORY,
  UnitError,
  convertUnit,
} from '@/lib/unit/unit';
import type { UnitCategory } from '@/lib/unit/unit';
import SelectControl from '@/components/ui/SelectControl';
import '@/styles/tool-kit.css';
import '@/styles/tool-text-extra.css';

interface UnitStudioProps {
  locale: string;
  messages: Messages;
}

type UnitOutcome =
  | { kind: 'empty' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: TranslationKey }
  | {
      kind: 'ok';
      formatted: string;
      sourceFormatted: string;
      fromSymbol: string;
      toSymbol: string;
      copyText: string;
    };

const COPY_RESET_MS = 2000;
const CATEGORY_KEYS: Record<UnitCategory, TranslationKey> = {
  length: 'unit.categoryLength',
  mass: 'unit.categoryMass',
  temperature: 'unit.categoryTemperature',
  area: 'unit.categoryArea',
  volume: 'unit.categoryVolume',
  speed: 'unit.categorySpeed',
  data: 'unit.categoryData',
};

function isUnitCategory(value: string): value is UnitCategory {
  return (UNIT_CATEGORIES as readonly string[]).includes(value);
}

export default function UnitStudio({ locale, messages }: UnitStudioProps) {
  const t = useMemo(() => createTranslator(messages), [messages]);
  const copyTimerRef = useRef<number | null>(null);
  const copySeqRef = useRef(0);

  const [category, setCategory] = useState<UnitCategory>('length');
  const [value, setValue] = useState('');
  const [fromId, setFromId] = useState<string>(DEFAULT_UNIT_PAIRS.length[0]);
  const [toId, setToId] = useState<string>(DEFAULT_UNIT_PAIRS.length[1]);
  const [copied, setCopied] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);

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

  function handleCategory(nextValue: string) {
    if (!isUnitCategory(nextValue) || nextValue === category) return;
    resetCopyFeedback();
    const [nextFrom, nextTo] = DEFAULT_UNIT_PAIRS[nextValue];
    setCategory(nextValue);
    setFromId(nextFrom);
    setToId(nextTo);
  }

  function handleValue(nextValue: string) {
    resetCopyFeedback();
    setValue(nextValue);
  }

  function handleFrom(nextValue: string) {
    if (nextValue === fromId) return;
    resetCopyFeedback();
    setFromId(nextValue);
  }

  function handleTo(nextValue: string) {
    if (nextValue === toId) return;
    resetCopyFeedback();
    setToId(nextValue);
  }

  function handleSwap() {
    if (fromId === toId) return;
    resetCopyFeedback();
    setFromId(toId);
    setToId(fromId);
  }

  const outcome = useMemo<UnitOutcome>(() => {
    const trimmed = value.trim();
    if (trimmed === '') return { kind: 'empty' };
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return { kind: 'invalid' };

    const units = UNITS_BY_CATEGORY[category];
    const fromUnit = units.find((unit) => unit.id === fromId);
    const toUnit = units.find((unit) => unit.id === toId);
    if (!fromUnit || !toUnit) return { kind: 'error', message: 'unit.errorUnit' };

    try {
      const converted = convertUnit(parsed, category, fromId, toId);
      if (!Number.isFinite(converted)) return { kind: 'invalid' };
      const formatter = new Intl.NumberFormat(locale, { maximumSignificantDigits: 12 });
      const formatted = formatter.format(converted);
      return {
        kind: 'ok',
        formatted,
        sourceFormatted: formatter.format(parsed),
        fromSymbol: fromUnit.symbol,
        toSymbol: toUnit.symbol,
        copyText: `${formatted} ${toUnit.symbol}`,
      };
    } catch (caught) {
      if (caught instanceof UnitError) {
        return caught.code === 'invalid-value'
          ? { kind: 'invalid' }
          : { kind: 'error', message: 'unit.errorUnit' };
      }
      return { kind: 'error', message: 'common.errorGeneric' };
    }
  }, [value, category, fromId, toId, locale]);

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
      copyTimerRef.current = window.setTimeout(() => {
        if (copySeqRef.current !== seq) return;
        setCopied(false);
        copyTimerRef.current = null;
      }, COPY_RESET_MS);
    }
  }

  const categoryOptions = UNIT_CATEGORIES.map((option) => ({
    value: option,
    label: t(CATEGORY_KEYS[option]),
  }));
  const unitOptions = UNITS_BY_CATEGORY[category].map((unit) => ({
    value: unit.id,
    label: unit.symbol,
  }));

  return (
    <section className="studio glass-strong kit-studio unit-studio" aria-label={t('tool.unit.name')}>
      <div className="kit-layout">
        <div className="kit-controls glass-inset">
          <div className="kit-field">
            <span id="unit-category-label" className="field-label">
              {t('unit.categoryLabel')}
            </span>
            <SelectControl
              id="unit-category"
              value={category}
              options={categoryOptions}
              onChange={handleCategory}
              labelledBy="unit-category-label"
            />
          </div>

          <div className="kit-field">
            <label className="field-label" htmlFor="unit-value">
              {t('unit.valueLabel')}
            </label>
            <input
              id="unit-value"
              className="field-input unit-value-input"
              type="text"
              inputMode="decimal"
              value={value}
              placeholder="1"
              dir="ltr"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              aria-invalid={outcome.kind === 'invalid' || outcome.kind === 'error'}
              onChange={(event) => handleValue(event.currentTarget.value)}
            />
          </div>

          <div className="unit-pair">
            <div className="kit-field">
              <span id="unit-from-label" className="field-label">
                {t('unit.fromLabel')}
              </span>
              <SelectControl
                id="unit-from"
                value={fromId}
                options={unitOptions}
                onChange={handleFrom}
                labelledBy="unit-from-label"
              />
            </div>
            <div className="kit-field">
              <span id="unit-to-label" className="field-label">
                {t('unit.toLabel')}
              </span>
              <SelectControl
                id="unit-to"
                value={toId}
                options={unitOptions}
                onChange={handleTo}
                labelledBy="unit-to-label"
              />
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary unit-swap"
            onClick={handleSwap}
          >
            <ArrowRightLeft size={17} strokeWidth={1.9} aria-hidden="true" />
            {t('unit.swap')}
          </button>

          <p className="field-hint kit-hint unit-formula-note">{t('unit.formulaNote')}</p>
        </div>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Ruler size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('unit.resultLabel')}
          </h2>

          {outcome.kind === 'empty' && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Ruler size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('unit.emptyTitle')}</p>
              <p className="kit-empty-body">{t('unit.emptyBody')}</p>
            </div>
          )}

          {(outcome.kind === 'invalid' || outcome.kind === 'error') && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{t(outcome.kind === 'invalid' ? 'unit.errorInvalid' : outcome.message)}</p>
            </div>
          )}

          {outcome.kind === 'ok' && (
            <>
              <div className="unit-result-main">
                <p className="unit-result-value" dir="ltr">
                  {outcome.formatted} {outcome.toSymbol}
                </p>
                <p className="unit-result-equation" dir="ltr">
                  <span>
                    {outcome.sourceFormatted} {outcome.fromSymbol}
                  </span>
                  <ArrowRight size={14} strokeWidth={2} aria-hidden="true" />
                  <span>
                    {outcome.formatted} {outcome.toSymbol}
                  </span>
                </p>
              </div>
              <div className="kit-copy-row">
                <button
                  type="button"
                  className={`btn btn-primary${copied ? ' is-copied' : ''}`}
                  onClick={() => void handleCopy(outcome.copyText)}
                >
                  {copied ? (
                    <Check size={17} strokeWidth={2.2} aria-hidden="true" />
                  ) : (
                    <Copy size={17} strokeWidth={1.9} aria-hidden="true" />
                  )}
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
              </div>
              {copyFailed && (
                <div className="notice notice-danger kit-error-box" role="alert">
                  <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
                  <p>{t('common.copyError')}</p>
                </div>
              )}
            </>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {copied ? t('common.copied') : ''}
          </p>
        </div>
      </div>

      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('unit.notice')}
      </p>
    </section>
  );
}
