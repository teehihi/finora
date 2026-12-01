import { describe, expect, it } from 'vitest';
import { affordability, simulate } from '../src/index';

// Mandatory ground truth from docs/MASTER_QA_TRACKER.md (Phase 2/3). Reference values
// are computed here with closed-form formulas, never by calling production helpers.
const loan = { principal: 20_000_000, annualRate: 12, months: 12, fee: 0, firstDue: '2027-01-31' };
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

describe('Phase 3 calculation ground truth (20,000,000 VND, 12%/year, 12 months)', () => {
  it('flat rate: interest 2,400,000, total 22,400,000, average payment 1,866,666.67', () => {
    const result = simulate({ ...loan, method: 'flat' });
    const referenceInterest = (20_000_000 * 0.12 * 12) / 12;
    expect(result.interest).toBe(referenceInterest);
    expect(result.repayment).toBe(22_400_000);
    expect(result.repayment / 12).toBeCloseTo(1_866_666.67, 2);
    expect(sum(result.schedule.map((row) => row.principal))).toBe(20_000_000);
    expect(result.schedule.at(-1)?.balance).toBe(0);
  });

  it('flat rate settles per-period rounding so total interest is exactly P × r × n', () => {
    // 20,000,000 × 8%/12 = 133,333.33 per period; 12 periods must total 1,600,000.
    const result = simulate({ ...loan, annualRate: 8, method: 'flat' });
    expect(result.interest).toBe(1_600_000);
    expect(result.repayment).toBe(21_600_000);
    expect(result.schedule.every((row) => row.interest >= 0 && row.payment > 0)).toBe(true);
  });

  it('equal principal: interest 1,300,000, first 1,866,666.67, final 1,683,333.33', () => {
    const result = simulate({ ...loan, method: 'equalPrincipal' });
    // Interest on a declining balance: 1% × 20M × (12 + 11 + … + 1) / 12 = 1,300,000.
    const referenceInterest = (0.01 * 20_000_000 * (12 * 13)) / 2 / 12;
    expect(referenceInterest).toBe(1_300_000);
    // Per-period rounding is to whole VND; documented tolerance ≤ 12 VND overall.
    expect(Math.abs(result.interest - referenceInterest)).toBeLessThanOrEqual(12);
    expect(Math.abs(result.repayment - 21_300_000)).toBeLessThanOrEqual(12);
    expect(Math.abs(result.schedule[0].payment - 1_866_666.67)).toBeLessThan(1);
    expect(Math.abs(result.schedule.at(-1)!.payment - 1_683_333.33)).toBeLessThan(5);
    expect(sum(result.schedule.map((row) => row.principal))).toBe(20_000_000);
    expect(result.schedule.at(-1)?.balance).toBe(0);
  });

  it('annuity: 1% monthly, payment ≈ 1,776,975.77, total ≈ 21,323,709.28', () => {
    const result = simulate({ ...loan, method: 'annuity' });
    const r = 0.01;
    const reference = (20_000_000 * r) / (1 - (1 + r) ** -12);
    expect(reference).toBeCloseTo(1_776_975.77, 1);
    expect(Math.abs(result.schedule[0].payment - reference)).toBeLessThan(1);
    // Whole-VND installments; documented tolerance ≤ 12 VND against the unrounded total.
    expect(Math.abs(result.repayment - reference * 12)).toBeLessThanOrEqual(12);
    expect(sum(result.schedule.map((row) => row.principal))).toBe(20_000_000);
    expect(result.schedule.at(-1)?.balance).toBe(0);
    expect(result.schedule.every((row) => row.balance >= 0)).toBe(true);
  });

  it('zero-interest loans repay principal only', () => {
    const result = simulate({ ...loan, annualRate: 0, method: 'annuity' });
    expect(result.interest).toBe(0);
    expect(result.repayment).toBe(20_000_000);
  });

  it('month-end and leap-year due dates stay on the last valid day', () => {
    const dates = simulate({ ...loan, firstDue: '2028-01-31', method: 'flat' }).schedule.map(
      (row) => row.date,
    );
    expect(dates.slice(0, 3)).toEqual(['2028-01-31', '2028-02-29', '2028-03-31']);
  });
});

describe('Phase 2 affordability ground truth', () => {
  const budget = (income: number, cap: number) => {
    const result = affordability({ income, expenses: 7_000_000, debt: 500_000 });
    const cashFlow = income - 7_000_000 - 500_000;
    const effective = Math.min(result.monthlyBudget, cap);
    return {
      cashFlow,
      dti: result.debtToIncome,
      capacity: result.monthlyBudget,
      effective,
      remaining: cashFlow - effective,
      projected: Math.round(((500_000 + effective) / income) * 10_000) / 100,
    };
  };
  it('income 12,000,000 with a 2,000,000 ceiling', () => {
    expect(budget(12_000_000, 2_000_000)).toEqual({
      cashFlow: 4_500_000,
      dti: 4.17,
      capacity: 3_700_000,
      effective: 2_000_000,
      remaining: 2_500_000,
      projected: 20.83,
    });
  });
  it('income 14,000,000 with a 2,000,000 ceiling', () => {
    expect(budget(14_000_000, 2_000_000)).toMatchObject({
      cashFlow: 6_500_000,
      dti: 3.57,
      capacity: 4_400_000,
      effective: 2_000_000,
      remaining: 4_500_000,
    });
  });
});
