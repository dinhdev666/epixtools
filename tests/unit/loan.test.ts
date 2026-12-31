import { describe, expect, it } from 'vitest';
import {
  LoanError,
  MAX_ANNUAL_RATE_PCT,
  MAX_GROWTH_YEARS,
  MAX_TERM_MONTHS,
  calculateLoan,
  compoundInterest,
  monthlyPayment,
  type LoanErrorCode,
} from '@/lib/loan/loan';

function catchLoanError(run: () => unknown, code: LoanErrorCode): LoanError {
  let caught: unknown;
  try {
    run();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(LoanError);
  const error = caught as LoanError;
  expect(error.name).toBe('LoanError');
  expect(error.code).toBe(code);
  return error;
}

describe('monthlyPayment', () => {
  it('matches the standard annuity formula for a known mortgage', () => {
    // $200,000 at 6% for 30 years → $1,199.10 per month.
    expect(monthlyPayment(200_000, 6, 360)).toBeCloseTo(1199.10105, 4);
    // $100,000 at 5% for 10 years → $1,060.66 per month.
    expect(monthlyPayment(100_000, 5, 120)).toBeCloseTo(1060.6552, 3);
  });

  it('divides principal evenly when the rate is 0%', () => {
    expect(monthlyPayment(12_000, 0, 12)).toBe(1000);
    expect(monthlyPayment(1000, 0, 3)).toBeCloseTo(333.3333333, 6);
  });

  it('validates principal, rate, and term', () => {
    catchLoanError(() => monthlyPayment(0, 5, 12), 'range');
    catchLoanError(() => monthlyPayment(-100, 5, 12), 'range');
    catchLoanError(() => monthlyPayment(Number.NaN, 5, 12), 'invalid');
    catchLoanError(() => monthlyPayment(Number.POSITIVE_INFINITY, 5, 12), 'invalid');
    catchLoanError(() => monthlyPayment(1000, -1, 12), 'range');
    catchLoanError(() => monthlyPayment(1000, Number.POSITIVE_INFINITY, 12), 'invalid');
    catchLoanError(() => monthlyPayment(1000, 5, 0), 'range');
    catchLoanError(() => monthlyPayment(1000, 5, 12.5), 'range');
    catchLoanError(() => monthlyPayment(1000, 5, MAX_TERM_MONTHS + 1), 'range');
  });
});

describe('calculateLoan', () => {
  it('amortizes a 30-year fixed mortgage', () => {
    const result = calculateLoan({ principal: 200_000, annualRatePct: 6, termMonths: 360 });
    expect(result.monthlyPayment).toBeCloseTo(1199.10105, 4);
    expect(result.payoffMonths).toBe(360);
    expect(result.payoffYears).toBe(30);
    expect(result.payoffRemainingMonths).toBe(0);
    expect(result.totalPaid).toBeCloseTo(result.monthlyPayment * 360, 2);
    expect(result.totalPaid).toBeCloseTo(431_676.38, 1);
    expect(result.totalInterest).toBeCloseTo(231_676.38, 1);
    expect(result.totalPaid - result.totalInterest).toBeCloseTo(200_000, 2);
    expect(result.extraMonthly).toBe(0);
  });

  it('builds a yearly breakdown that reconciles to the totals', () => {
    const result = calculateLoan({ principal: 200_000, annualRatePct: 6, termMonths: 360 });
    expect(result.yearly).toHaveLength(30);
    expect(result.yearly[0]?.year).toBe(1);
    expect(result.yearly[0]?.openingBalance).toBeCloseTo(200_000, 6);
    // Standard amortization: $200,000 at 6% leaves $197,543.98 after 12 payments.
    expect(result.yearly[0]?.endingBalance).toBeCloseTo(197_543.98, 1);
    const last = result.yearly.at(-1);
    expect(last?.endingBalance).toBe(0);
    expect(last?.year).toBe(30);

    const payment = result.yearly.reduce((sum, row) => sum + row.payment, 0);
    const principal = result.yearly.reduce((sum, row) => sum + row.principalPaid, 0);
    const interest = result.yearly.reduce((sum, row) => sum + row.interestPaid, 0);
    expect(payment).toBeCloseTo(result.totalPaid, 6);
    expect(interest).toBeCloseTo(result.totalInterest, 6);
    expect(principal).toBeCloseTo(200_000, 3);
    expect(payment).toBeCloseTo(principal + interest, 6);

    for (let index = 1; index < result.yearly.length; index += 1) {
      expect(result.yearly[index]?.openingBalance).toBeCloseTo(
        result.yearly[index - 1]?.endingBalance ?? Number.NaN,
        6,
      );
    }
  });

  it('handles a 0% rate without interest', () => {
    const result = calculateLoan({ principal: 12_000, annualRatePct: 0, termMonths: 12 });
    expect(result.monthlyPayment).toBe(1000);
    expect(result.totalInterest).toBe(0);
    expect(result.totalPaid).toBeCloseTo(12_000, 6);
    expect(result.payoffMonths).toBe(12);
    expect(result.yearly).toHaveLength(1);
    expect(result.yearly[0]?.endingBalance).toBe(0);
    expect(result.yearly[0]?.principalPaid).toBeCloseTo(12_000, 6);
  });

  it('pays off early with an extra monthly payment', () => {
    const base = calculateLoan({ principal: 200_000, annualRatePct: 6, termMonths: 360 });
    const extra = calculateLoan({
      principal: 200_000,
      annualRatePct: 6,
      termMonths: 360,
      extraMonthly: 500,
    });
    expect(extra.payoffMonths).toBeLessThan(base.payoffMonths);
    expect(extra.totalInterest).toBeLessThan(base.totalInterest);
    expect(extra.totalPaid).toBeLessThan(base.totalPaid);
    expect(extra.monthlyPayment).toBe(base.monthlyPayment);
    expect(extra.extraMonthly).toBe(500);
    expect(extra.yearly.at(-1)?.endingBalance).toBe(0);
    const principal = extra.yearly.reduce((sum, row) => sum + row.principalPaid, 0);
    expect(principal).toBeCloseTo(200_000, 2);
    expect(extra.totalPaid - extra.totalInterest).toBeCloseTo(200_000, 2);
  });

  it('pays off in one month when the extra covers the balance', () => {
    const result = calculateLoan({
      principal: 1000,
      annualRatePct: 12,
      termMonths: 24,
      extraMonthly: 5000,
    });
    expect(result.payoffMonths).toBe(1);
    expect(result.totalInterest).toBeCloseTo(10, 6);
    expect(result.totalPaid).toBeCloseTo(1010, 6);
    expect(result.yearly).toHaveLength(1);
    expect(result.yearly[0]?.endingBalance).toBe(0);
  });

  it('keeps partial final years in the breakdown', () => {
    const result = calculateLoan({ principal: 10_000, annualRatePct: 0, termMonths: 18 });
    expect(result.payoffMonths).toBe(18);
    expect(result.yearly).toHaveLength(2);
    expect(result.yearly[0]?.payment).toBeCloseTo((10_000 / 18) * 12, 6);
    expect(result.yearly[1]?.payment).toBeCloseTo((10_000 / 18) * 6, 6);
    expect(result.yearly[1]?.endingBalance).toBe(0);
    expect(result.payoffYears).toBe(1);
    expect(result.payoffRemainingMonths).toBe(6);
  });

  it('validates all inputs', () => {
    catchLoanError(() => calculateLoan({ principal: 0, annualRatePct: 5, termMonths: 12 }), 'range');
    catchLoanError(() => calculateLoan({ principal: 1000, annualRatePct: -0.1, termMonths: 12 }), 'range');
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: MAX_ANNUAL_RATE_PCT + 1, termMonths: 12 }),
      'range',
    );
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: 5, termMonths: 0 }),
      'range',
    );
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: 5, termMonths: 13.5 }),
      'range',
    );
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: 5, termMonths: 12, extraMonthly: -5 }),
      'range',
    );
    catchLoanError(
      () => calculateLoan({ principal: Number.NaN, annualRatePct: 5, termMonths: 12 }),
      'invalid',
    );
    catchLoanError(
      () =>
        calculateLoan({
          principal: Number.POSITIVE_INFINITY,
          annualRatePct: 5,
          termMonths: 12,
        }),
      'invalid',
    );
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: Number.NaN, termMonths: 12 }),
      'invalid',
    );
    catchLoanError(
      () => calculateLoan({ principal: 1000, annualRatePct: 5, termMonths: MAX_TERM_MONTHS + 1 }),
      'range',
    );
  });
});

describe('compoundInterest', () => {
  it('matches the textbook annual compounding example', () => {
    // $1,000 at 10% compounded annually for 2 years → $1,210.
    const result = compoundInterest({ principal: 1000, annualRatePct: 10, years: 2, frequency: 1 });
    expect(result.finalAmount).toBeCloseTo(1210, 6);
    expect(result.totalInterest).toBeCloseTo(210, 6);
    expect(result.totalContributed).toBe(1000);
    expect(result.yearly).toEqual([
      { year: 1, endingBalance: expect.closeTo(1100, 6), interest: expect.closeTo(100, 6) },
      { year: 2, endingBalance: expect.closeTo(1210, 6), interest: expect.closeTo(210, 6) },
    ]);
  });

  it('increases with compounding frequency', () => {
    const annual = compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 1 });
    const monthly = compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 12 });
    const daily = compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 365 });
    expect(annual.finalAmount).toBeCloseTo(1628.8946, 4);
    expect(monthly.finalAmount).toBeCloseTo(1647.0095, 4);
    expect(monthly.finalAmount).toBeGreaterThan(annual.finalAmount);
    expect(daily.finalAmount).toBeGreaterThan(monthly.finalAmount);
    expect(monthly.totalInterest).toBeCloseTo(monthly.finalAmount - 1000, 9);
  });

  it('keeps the principal when the rate is 0%', () => {
    const result = compoundInterest({ principal: 5000, annualRatePct: 0, years: 5, frequency: 12 });
    expect(result.finalAmount).toBe(5000);
    expect(result.totalInterest).toBe(0);
    expect(result.yearly).toHaveLength(5);
    expect(result.yearly.every((row) => row.endingBalance === 5000 && row.interest === 0)).toBe(true);
  });

  it('handles fractional years with a partial final row', () => {
    const full = compoundInterest({ principal: 1000, annualRatePct: 10, years: 2, frequency: 1 });
    const partial = compoundInterest({ principal: 1000, annualRatePct: 10, years: 1.5, frequency: 1 });
    expect(partial.finalAmount).toBeCloseTo(1000 * Math.sqrt(1.1) * 1.1, 6);
    expect(partial.yearly).toHaveLength(2);
    expect(partial.yearly[0]?.endingBalance).toBeCloseTo(1100, 6);
    expect(partial.yearly[1]?.endingBalance).toBeCloseTo(partial.finalAmount, 6);
    expect(partial.finalAmount).toBeLessThan(full.finalAmount);
    const subYear = compoundInterest({ principal: 1000, annualRatePct: 10, years: 0.5, frequency: 1 });
    expect(subYear.yearly).toHaveLength(1);
    expect(subYear.yearly[0]?.year).toBe(1);
    expect(subYear.yearly[0]?.endingBalance).toBeCloseTo(1000 * Math.sqrt(1.1), 6);
  });

  it('rejects bad inputs and overflowing projections', () => {
    catchLoanError(
      () => compoundInterest({ principal: 0, annualRatePct: 5, years: 10, frequency: 12 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: -1, years: 10, frequency: 12 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: 0, frequency: 12 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: MAX_GROWTH_YEARS + 1, frequency: 12 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 0 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 12.5 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: 10, frequency: 400 }),
      'range',
    );
    catchLoanError(
      () => compoundInterest({ principal: Number.NaN, annualRatePct: 5, years: 10, frequency: 12 }),
      'invalid',
    );
    catchLoanError(
      () => compoundInterest({ principal: 1000, annualRatePct: 5, years: Number.POSITIVE_INFINITY, frequency: 12 }),
      'invalid',
    );
    // 1000% for 100 years overflows a finite double.
    catchLoanError(
      () => compoundInterest({ principal: 1e15, annualRatePct: 1000, years: 100, frequency: 365 }),
      'range',
    );
  });
});
