/**
 * Pure loan amortization and compound-interest math.
 *
 * Formulas are the standard fixed-rate annuity formulas. Amounts are kept in
 * full floating-point precision; formatting and currency rounding happen in
 * the studio so the engine stays deterministic and testable.
 */

export type LoanErrorCode = 'invalid' | 'range';

export class LoanError extends Error {
  readonly code: LoanErrorCode;

  constructor(code: LoanErrorCode, message?: string) {
    super(message ?? `Loan calculation failed: ${code}`);
    this.name = 'LoanError';
    this.code = code;
  }
}

export const MAX_PRINCIPAL = 1e15;
export const MAX_ANNUAL_RATE_PCT = 1000;
export const MIN_TERM_MONTHS = 1;
export const MAX_TERM_MONTHS = 600;
export const MAX_GROWTH_YEARS = 100;
export const MIN_COMPOUND_FREQUENCY = 1;
export const MAX_COMPOUND_FREQUENCY = 365;

export interface LoanInput {
  /** Amount borrowed, in any currency. */
  principal: number;
  /** Nominal annual interest rate in percent, e.g. 5.5 for 5.5%. */
  annualRatePct: number;
  /** Whole months, 1–600. */
  termMonths: number;
  /** Optional extra paid toward principal every month. Defaults to 0. */
  extraMonthly?: number;
}

export interface LoanYearRow {
  /** 1-based loan year. Partial final years are included. */
  year: number;
  openingBalance: number;
  /** Total of all payments made during the year. */
  payment: number;
  principalPaid: number;
  interestPaid: number;
  endingBalance: number;
}

export interface LoanResult {
  /** Scheduled monthly payment before any extra payment. */
  monthlyPayment: number;
  totalInterest: number;
  totalPaid: number;
  /** Number of months until the balance reaches zero. */
  payoffMonths: number;
  /** Whole years in the payoff time. */
  payoffYears: number;
  /** Remaining months after whole payoff years. */
  payoffRemainingMonths: number;
  extraMonthly: number;
  yearly: LoanYearRow[];
}

export interface CompoundInput {
  principal: number;
  annualRatePct: number;
  /** Compounding period length in years; positive, up to 100. */
  years: number;
  /** Compounding periods per year, 1–365 (e.g. 12 for monthly). */
  frequency: number;
}

export interface CompoundYearRow {
  /** 1-based year; the last row may be a partial year. */
  year: number;
  endingBalance: number;
  /** Cumulative interest earned up to the end of this row. */
  interest: number;
}

export interface CompoundResult {
  finalAmount: number;
  totalInterest: number;
  totalContributed: number;
  yearly: CompoundYearRow[];
}

function requireNonNegativeFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new LoanError('invalid', `${label} must be a finite number.`);
  }
  if (value < 0) {
    throw new LoanError('range', `${label} must not be negative.`);
  }
}

function requirePositiveFinite(value: number, label: string): void {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new LoanError('invalid', `${label} must be a finite number.`);
  }
  if (value <= 0) {
    throw new LoanError('range', `${label} must be greater than zero.`);
  }
}

/**
 * Fixed-rate annuity payment: P·r / (1 − (1+r)^−n), and P/n when the rate is 0.
 */
export function monthlyPayment(principal: number, annualRatePct: number, termMonths: number): number {
  requirePositiveFinite(principal, 'Principal');
  requireNonNegativeFinite(annualRatePct, 'Annual interest rate');
  if (!Number.isInteger(termMonths) || termMonths < MIN_TERM_MONTHS || termMonths > MAX_TERM_MONTHS) {
    throw new LoanError('range', `Term must be a whole number of months from ${MIN_TERM_MONTHS} to ${MAX_TERM_MONTHS}.`);
  }
  const monthlyRate = annualRatePct / 1200;
  if (monthlyRate === 0) return principal / termMonths;
  return (principal * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -termMonths));
}

/**
 * Builds the amortization schedule. Each month interest accrues on the
 * remaining balance, then the scheduled payment plus any extra reduces the
 * balance; the final payment is capped at what is still owed.
 */
export function calculateLoan(input: LoanInput): LoanResult {
  const { principal, annualRatePct, termMonths } = input;
  const extraMonthly = input.extraMonthly ?? 0;
  requirePositiveFinite(principal, 'Principal');
  requireNonNegativeFinite(annualRatePct, 'Annual interest rate');
  requireNonNegativeFinite(extraMonthly, 'Extra monthly payment');
  if (principal > MAX_PRINCIPAL) {
    throw new LoanError('range', 'Principal is above the supported maximum.');
  }
  if (annualRatePct > MAX_ANNUAL_RATE_PCT) {
    throw new LoanError('range', 'Annual interest rate is above the supported maximum.');
  }
  if (!Number.isInteger(termMonths) || termMonths < MIN_TERM_MONTHS || termMonths > MAX_TERM_MONTHS) {
    throw new LoanError('range', `Term must be a whole number of months from ${MIN_TERM_MONTHS} to ${MAX_TERM_MONTHS}.`);
  }
  if (extraMonthly > MAX_PRINCIPAL) {
    throw new LoanError('range', 'Extra monthly payment is above the supported maximum.');
  }

  const monthlyRate = annualRatePct / 1200;
  const payment = monthlyPayment(principal, annualRatePct, termMonths);
  const epsilon = Math.max(1e-9, principal * 1e-12);

  const yearly: LoanYearRow[] = [];
  let balance = principal;
  let totalPaid = 0;
  let totalInterest = 0;
  let month = 0;

  while (balance > 0 && month < termMonths) {
    month += 1;
    const yearIndex = Math.floor((month - 1) / 12);
    let row = yearly[yearIndex];
    if (!row) {
      row = {
        year: yearIndex + 1,
        openingBalance: balance,
        payment: 0,
        principalPaid: 0,
        interestPaid: 0,
        endingBalance: 0,
      };
      yearly[yearIndex] = row;
    }

    const interest = balance * monthlyRate;
    const due = Math.min(payment + extraMonthly, balance + interest);
    const principalPart = due - interest;
    balance -= principalPart;
    if (balance <= epsilon) balance = 0;

    totalPaid += due;
    totalInterest += interest;

    row.payment += due;
    row.principalPaid += principalPart;
    row.interestPaid += interest;
    row.endingBalance = balance;
  }

  return {
    monthlyPayment: payment,
    totalInterest,
    totalPaid,
    payoffMonths: month,
    payoffYears: Math.floor(month / 12),
    payoffRemainingMonths: month % 12,
    extraMonthly,
    yearly,
  };
}

/**
 * Compound growth: A = P·(1 + r/n)^(n·t), with r the annual rate as a decimal.
 * Yearly rows stop at the requested term; a fractional final year is a
 * partial row. Throws `range` when growth overflows a finite number.
 */
export function compoundInterest(input: CompoundInput): CompoundResult {
  const { principal, annualRatePct, years, frequency } = input;
  requirePositiveFinite(principal, 'Principal');
  requireNonNegativeFinite(annualRatePct, 'Annual interest rate');
  requirePositiveFinite(years, 'Years');
  if (principal > MAX_PRINCIPAL) {
    throw new LoanError('range', 'Principal is above the supported maximum.');
  }
  if (annualRatePct > MAX_ANNUAL_RATE_PCT) {
    throw new LoanError('range', 'Annual interest rate is above the supported maximum.');
  }
  if (years > MAX_GROWTH_YEARS) {
    throw new LoanError('range', 'Years is above the supported maximum.');
  }
  if (!Number.isInteger(frequency) || frequency < MIN_COMPOUND_FREQUENCY || frequency > MAX_COMPOUND_FREQUENCY) {
    throw new LoanError('range', `Compounding frequency must be a whole number from ${MIN_COMPOUND_FREQUENCY} to ${MAX_COMPOUND_FREQUENCY}.`);
  }

  const periodicRate = annualRatePct / 100 / frequency;
  const balanceAt = (timeYears: number): number =>
    principal * Math.pow(1 + periodicRate, frequency * timeYears);

  const finalAmount = balanceAt(years);
  if (!Number.isFinite(finalAmount)) {
    throw new LoanError('range', 'The projection is too large to represent.');
  }

  const rowCount = Math.max(1, Math.ceil(years - 1e-9));
  const yearly: CompoundYearRow[] = [];
  for (let year = 1; year <= rowCount; year += 1) {
    const time = Math.min(year, years);
    const endingBalance = year === rowCount ? finalAmount : balanceAt(time);
    yearly.push({ year, endingBalance, interest: endingBalance - principal });
  }

  return {
    finalAmount,
    totalInterest: finalAmount - principal,
    totalContributed: principal,
    yearly,
  };
}
