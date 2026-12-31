import { Calculator, CircleAlert, Info, Landmark } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { SubmitEvent } from 'react';
import type { Messages, TranslationKey } from '@/i18n/en';
import { createTranslator, type TranslationVars } from '@/i18n/translate';
import SelectControl from '@/components/ui/SelectControl';
import {
  LoanError,
  calculateLoan,
  compoundInterest,
  type CompoundResult,
  type LoanResult,
} from '@/lib/loan/loan';
import '@/styles/tool-kit.css';
import '@/styles/tool-loan.css';

interface LoanStudioProps {
  locale: string;
  messages: Messages;
}

type LoanMode = 'loan' | 'compound';

type CurrencyCode = 'USD' | 'EUR' | 'VND' | 'GBP' | 'JPY';

type FrequencyValue = '1' | '2' | '4' | '12' | '365';

type LoanOutcome =
  | { kind: 'loan'; loan: LoanResult; baseline: LoanResult | null }
  | {
      kind: 'compound';
      compound: CompoundResult;
      years: number;
      ratePct: number;
      frequency: FrequencyValue;
    };

const CURRENCY_KEYS: Record<CurrencyCode, string> = {
  USD: 'loan.currencyUsd',
  EUR: 'loan.currencyEur',
  VND: 'loan.currencyVnd',
  GBP: 'loan.currencyGbp',
  JPY: 'loan.currencyJpy',
};

const CURRENCIES: readonly CurrencyCode[] = ['USD', 'EUR', 'VND', 'GBP', 'JPY'];

const FREQUENCIES: readonly { value: FrequencyValue; key: string }[] = [
  { value: '1', key: 'loan.freqAnnual' },
  { value: '2', key: 'loan.freqSemiannual' },
  { value: '4', key: 'loan.freqQuarterly' },
  { value: '12', key: 'loan.freqMonthly' },
  { value: '365', key: 'loan.freqDaily' },
];

function parseDecimal(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+(\.\d+)?$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isFinite(value) ? value : null;
}

function parseWhole(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) ? value : null;
}

function frequencyKey(value: FrequencyValue): string {
  return FREQUENCIES.find((item) => item.value === value)?.key ?? 'loan.freqMonthly';
}

export default function LoanStudio({ locale, messages }: LoanStudioProps) {
  const translate = useMemo(() => createTranslator(messages), [messages]);
  const t = (key: string, vars?: TranslationVars): string =>
    translate(key as TranslationKey, vars);

  const [mode, setMode] = useState<LoanMode>('loan');
  const [currency, setCurrency] = useState<CurrencyCode>('USD');
  const [principal, setPrincipal] = useState('250000');
  const [rate, setRate] = useState('6');
  const [termYears, setTermYears] = useState('30');
  const [termMonths, setTermMonths] = useState('0');
  const [extra, setExtra] = useState('0');
  const [growthYears, setGrowthYears] = useState('10');
  const [frequency, setFrequency] = useState<FrequencyValue>('12');
  const [outcome, setOutcome] = useState<LoanOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const money = useMemo(() => {
    const digits = currency === 'JPY' || currency === 'VND' ? 0 : 2;
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
  }, [locale, currency]);

  const numbers = useMemo(
    () => new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }),
    [locale],
  );

  const currencyOptions = CURRENCIES.map((code) => ({
    value: code,
    label: t(CURRENCY_KEYS[code]),
  }));

  const frequencyOptions = FREQUENCIES.map((item) => ({
    value: item.value,
    label: t(item.key),
  }));

  function clearOutcome() {
    setOutcome(null);
    setError(null);
  }

  function changeMode(next: LoanMode) {
    if (next === mode) return;
    clearOutcome();
    setMode(next);
  }

  function errorKeyFor(caught: unknown): string {
    if (caught instanceof LoanError) {
      return caught.code === 'range' ? 'loan.errorRange' : 'loan.errorInput';
    }
    return 'loan.errorGeneric';
  }

  function handleCalculate(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setOutcome(null);
    setError(null);

    const principalValue = parseDecimal(principal);
    const rateValue = parseDecimal(rate);
    if (principalValue === null || rateValue === null) {
      setError('loan.errorInput');
      return;
    }

    try {
      if (mode === 'loan') {
        const years = parseWhole(termYears);
        const months = parseWhole(termMonths);
        if (years === null || months === null) {
          setError('loan.errorInput');
          return;
        }
        const extraValue = extra.trim() === '' ? 0 : parseDecimal(extra);
        if (extraValue === null) {
          setError('loan.errorInput');
          return;
        }
        const termMonthsTotal = years * 12 + months;
        if (termMonthsTotal < 1 || termMonthsTotal > 600) {
          setError('loan.errorTerm');
          return;
        }
        const input = {
          principal: principalValue,
          annualRatePct: rateValue,
          termMonths: termMonthsTotal,
          extraMonthly: extraValue,
        };
        const loan = calculateLoan(input);
        const baseline = extraValue > 0 ? calculateLoan({ ...input, extraMonthly: 0 }) : null;
        setOutcome({ kind: 'loan', loan, baseline });
        return;
      }

      const yearsValue = parseDecimal(growthYears);
      if (yearsValue === null) {
        setError('loan.errorInput');
        return;
      }
      const compound = compoundInterest({
        principal: principalValue,
        annualRatePct: rateValue,
        years: yearsValue,
        frequency: Number(frequency),
      });
      setOutcome({
        kind: 'compound',
        compound,
        years: yearsValue,
        ratePct: rateValue,
        frequency,
      });
    } catch (caught) {
      setOutcome(null);
      setError(errorKeyFor(caught));
    }
  }

  const loan = outcome?.kind === 'loan' ? outcome.loan : null;
  const compound = outcome?.kind === 'compound' ? outcome.compound : null;
  const statusText = loan
    ? t('loan.statusResult', { summary: money.format(loan.monthlyPayment) })
    : compound
      ? t('loan.statusResult', { summary: money.format(compound.finalAmount) })
      : '';

  return (
    <section className="studio glass-strong kit-studio loan-studio" aria-label={t('tool.loan.name')}>
      <div className="kit-layout">
        <form className="kit-controls glass-inset" onSubmit={handleCalculate} noValidate>
          <div className="kit-switch">
            <span id="loan-mode-label" className="field-label kit-switch-label">
              {t('loan.modeLabel')}
            </span>
            <div
              className="segmented segmented-fill kit-mode-switch loan-mode-switch"
              role="group"
              aria-labelledby="loan-mode-label"
            >
              {(['loan', 'compound'] as const).map((option) => (
                <button
                  key={option}
                  type="button"
                  className="segmented-option kit-mode-option"
                  aria-pressed={mode === option}
                  onClick={() => changeMode(option)}
                >
                  {t(option === 'loan' ? 'loan.modeLoan' : 'loan.modeCompound')}
                </button>
              ))}
            </div>
          </div>

          <div className="loan-form-grid">
            <div className="kit-field">
              <label className="field-label" htmlFor="loan-principal">
                {t('loan.principalLabel')}
              </label>
              <input
                id="loan-principal"
                className="field-input loan-number-input"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={principal}
                autoComplete="off"
                onChange={(event) => {
                  clearOutcome();
                  setPrincipal(event.currentTarget.value);
                }}
              />
            </div>
            <div className="kit-field">
              <label className="field-label" htmlFor="loan-rate">
                {t('loan.rateLabel')}
              </label>
              <input
                id="loan-rate"
                className="field-input loan-number-input"
                type="text"
                inputMode="decimal"
                dir="ltr"
                value={rate}
                autoComplete="off"
                onChange={(event) => {
                  clearOutcome();
                  setRate(event.currentTarget.value);
                }}
              />
            </div>
            <div className="kit-field loan-select-field is-wide">
              <span id="loan-currency-label" className="field-label">
                {t('loan.currencyLabel')}
              </span>
              <SelectControl
                id="loan-currency"
                value={currency}
                options={currencyOptions}
                onChange={(next) => setCurrency(next as CurrencyCode)}
                labelledBy="loan-currency-label"
                className="loan-select"
              />
            </div>

            {mode === 'loan' && (
              <>
                <fieldset className="kit-fieldset is-wide">
                  <legend className="field-label kit-legend">{t('loan.termLabel')}</legend>
                  <div className="kit-field-row">
                    <div className="kit-field">
                      <label className="field-label" htmlFor="loan-term-years">
                        {t('loan.yearsLabel')}
                      </label>
                      <input
                        id="loan-term-years"
                        className="field-input loan-number-input"
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={termYears}
                        autoComplete="off"
                        onChange={(event) => {
                          clearOutcome();
                          setTermYears(event.currentTarget.value);
                        }}
                      />
                    </div>
                    <div className="kit-field">
                      <label className="field-label" htmlFor="loan-term-months">
                        {t('loan.monthsLabel')}
                      </label>
                      <input
                        id="loan-term-months"
                        className="field-input loan-number-input"
                        type="text"
                        inputMode="numeric"
                        dir="ltr"
                        value={termMonths}
                        autoComplete="off"
                        onChange={(event) => {
                          clearOutcome();
                          setTermMonths(event.currentTarget.value);
                        }}
                      />
                    </div>
                  </div>
                </fieldset>
                <div className="kit-field is-wide">
                  <label className="field-label" htmlFor="loan-extra">
                    {t('loan.extraLabel')}
                  </label>
                  <input
                    id="loan-extra"
                    className="field-input loan-number-input"
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={extra}
                    autoComplete="off"
                    onChange={(event) => {
                      clearOutcome();
                      setExtra(event.currentTarget.value);
                    }}
                  />
                </div>
              </>
            )}

            {mode === 'compound' && (
              <>
                <div className="kit-field">
                  <label className="field-label" htmlFor="loan-growth-years">
                    {t('loan.growthYearsLabel')}
                  </label>
                  <input
                    id="loan-growth-years"
                    className="field-input loan-number-input"
                    type="text"
                    inputMode="decimal"
                    dir="ltr"
                    value={growthYears}
                    autoComplete="off"
                    onChange={(event) => {
                      clearOutcome();
                      setGrowthYears(event.currentTarget.value);
                    }}
                  />
                </div>
                <div className="kit-field loan-select-field">
                  <span id="loan-frequency-label" className="field-label">
                    {t('loan.frequencyLabel')}
                  </span>
                  <SelectControl
                    id="loan-frequency"
                    value={frequency}
                    options={frequencyOptions}
                    onChange={(next) => {
                      clearOutcome();
                      setFrequency(next as FrequencyValue);
                    }}
                    labelledBy="loan-frequency-label"
                    className="loan-select"
                  />
                </div>
              </>
            )}
          </div>

          <p className="field-hint kit-hint">{t('loan.inputHint')}</p>

          <button type="submit" className="btn btn-primary kit-action">
            <Calculator size={17} strokeWidth={2} aria-hidden="true" />
            {t('loan.calculate')}
          </button>
        </form>

        <div className="kit-result glass-inset">
          <h2 className="kit-result-title">
            <Landmark size={18} strokeWidth={1.9} aria-hidden="true" />
            {t('loan.resultTitle')}
          </h2>

          {error && (
            <div className="notice notice-danger kit-error-box" role="alert">
              <CircleAlert size={17} strokeWidth={2} aria-hidden="true" />
              <p>{error}</p>
            </div>
          )}

          {loan && (
            <>
              <div className="loan-result-main">
                <p className="loan-result-label">{t('loan.monthlyPaymentLabel')}</p>
                <p className="loan-result-value" dir="ltr">
                  {money.format(loan.monthlyPayment)}
                </p>
                <p className="loan-result-note">{t('loan.monthlyPaymentNote')}</p>
              </div>

              <dl className="kit-meta-list">
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.totalInterestLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {money.format(loan.totalInterest)}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.totalPaidLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {money.format(loan.totalPaid)}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.payoffLabel')}</dt>
                  <dd className="kit-meta-value">
                    {t('loan.payoffValue', {
                      months: numbers.format(loan.payoffMonths),
                      years: numbers.format(loan.payoffYears),
                      remaining: numbers.format(loan.payoffRemainingMonths),
                    })}
                  </dd>
                </div>
                {loan.extraMonthly > 0 && (
                  <div className="kit-meta-row">
                    <dt className="kit-meta-label">{t('loan.extraMonthlyLabel')}</dt>
                    <dd className="kit-meta-value" dir="ltr">
                      {money.format(loan.extraMonthly)}
                    </dd>
                  </div>
                )}
                {outcome?.kind === 'loan' && outcome.baseline && (
                  <>
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('loan.interestSavedLabel')}</dt>
                      <dd className="kit-meta-value" dir="ltr">
                        {money.format(outcome.baseline.totalInterest - loan.totalInterest)}
                      </dd>
                    </div>
                    <div className="kit-meta-row">
                      <dt className="kit-meta-label">{t('loan.monthsSavedLabel')}</dt>
                      <dd className="kit-meta-value">
                        {t('loan.monthsValue', {
                          count: numbers.format(outcome.baseline.payoffMonths - loan.payoffMonths),
                        })}
                      </dd>
                    </div>
                  </>
                )}
              </dl>

              <div
                className="loan-table-wrap"
                role="region"
                aria-label={t('loan.loanTableCaption')}
              >
                <table className="loan-table">
                  <caption>{t('loan.loanTableCaption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('loan.tableYear')}</th>
                      <th scope="col">{t('loan.tablePayment')}</th>
                      <th scope="col">{t('loan.tablePrincipal')}</th>
                      <th scope="col">{t('loan.tableInterest')}</th>
                      <th scope="col">{t('loan.tableBalance')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {loan.yearly.map((row) => (
                      <tr key={row.year}>
                        <th scope="row">{numbers.format(row.year)}</th>
                        <td dir="ltr">{money.format(row.payment)}</td>
                        <td dir="ltr">{money.format(row.principalPaid)}</td>
                        <td dir="ltr">{money.format(row.interestPaid)}</td>
                        <td dir="ltr">{money.format(row.endingBalance)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {compound && outcome?.kind === 'compound' && (
            <>
              <div className="loan-result-main">
                <p className="loan-result-label">{t('loan.compoundFinalLabel')}</p>
                <p className="loan-result-value" dir="ltr">
                  {money.format(compound.finalAmount)}
                </p>
                <p className="loan-result-note">
                  {t('loan.compoundFinalNote', {
                    frequency: t(frequencyKey(outcome.frequency)),
                    rate: numbers.format(outcome.ratePct),
                    years: numbers.format(outcome.years),
                  })}
                </p>
              </div>

              <dl className="kit-meta-list">
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.compoundInterestLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {money.format(compound.totalInterest)}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.compoundPrincipalLabel')}</dt>
                  <dd className="kit-meta-value" dir="ltr">
                    {money.format(compound.totalContributed)}
                  </dd>
                </div>
                <div className="kit-meta-row">
                  <dt className="kit-meta-label">{t('loan.growthTimeLabel')}</dt>
                  <dd className="kit-meta-value">
                    {t('loan.growthTimeValue', { years: numbers.format(outcome.years) })}
                  </dd>
                </div>
              </dl>

              <div
                className="loan-table-wrap"
                role="region"
                aria-label={t('loan.compoundTableCaption')}
              >
                <table className="loan-table">
                  <caption>{t('loan.compoundTableCaption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('loan.tableYear')}</th>
                      <th scope="col">{t('loan.tableBalance')}</th>
                      <th scope="col">{t('loan.tableInterestEarned')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {compound.yearly.map((row) => (
                      <tr key={row.year}>
                        <th scope="row">{numbers.format(row.year)}</th>
                        <td dir="ltr">{money.format(row.endingBalance)}</td>
                        <td dir="ltr">{money.format(row.interest)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {!outcome && !error && (
            <div className="kit-empty">
              <span className="kit-empty-icon" aria-hidden="true">
                <Landmark size={24} strokeWidth={1.8} />
              </span>
              <p className="kit-empty-title">{t('loan.emptyTitle')}</p>
              <p className="kit-empty-body">{t('loan.emptyBody')}</p>
            </div>
          )}

          <p className="kit-status" role="status" aria-live="polite">
            {statusText}
          </p>
        </div>
      </div>
      <p className="notice notice-warning kit-notice">
        <Info size={17} strokeWidth={2} aria-hidden="true" />
        {t('loan.notice')}
      </p>
    </section>
  );
}
