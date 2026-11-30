import type { IntelligenceBlock } from '@finora/contracts';
import { normalizeVn } from './intelligence-rules.js';

export type PaymentBudget = {
  monthlyPayment: number;
  remainingCash: number;
  stressRemainingCash: number | null;
  incomeReductionPercent: number | null;
};

const educationTopics = [
  ['Finora identity and scope', /\b(?:ban la ai|ai ben nao|who are you|what can you do)\b/u],
  ['annual percentage rate (APR)', /\b(?:apr|lai suat thuc te)\b/u],
  [
    'flat versus declining-balance interest',
    /\b(?:lai phang|du no giam dan|flat rate|reducing balance|declining balance)\b/u,
  ],
  ['compound interest', /\b(?:lai kep|compound interest)\b/u],
  ['loan interest', /\b(?:lai suat|lai|interest)\b/u],
  ['fees and insurance', /\b(?:phi|bao hiem|fees?|insurance)\b/u],
  ['repayment term', /\b(?:ky han|term|duration)\b/u],
  ['debt-to-income', /\b(?:ty le no|debt.to.income|dti)\b/u],
  ['loan agreement', /\b(?:hop dong|contract)\b/u],
  ['borrowing and repayment', /\b(?:vay|tra no|loan|loans|borrow|repay)\b/u],
] as const;

// Project only known primitives. Never stringify a block, transcript, or source record.
export function providerContext(
  route: 'recall' | 'summary' | 'document' | 'consultation' | 'general',
  prompt: string,
  blocks: readonly IntelligenceBlock[],
  paymentBudget?: PaymentBudget,
) {
  if (route === 'recall' || route === 'summary' || route === 'document')
    return 'Finora will answer this request from private data on its own server.';
  if (route === 'general') {
    const question = normalizeVn(prompt);
    const topics = educationTopics
      .filter(([, pattern]) => pattern.test(question))
      .map(([topic]) => topic);
    return topics.length ? 'Explain these financial education topics: ' + topics.join('; ') : null;
  }
  const budget = blocks.find((block) => block.kind === 'affordability');
  const knownFields = [
    'income',
    'expenses',
    'debt',
    'principal',
    'months',
    'annualRate',
    'method',
    'incomeStability',
    'currentSavings',
    'minimumReserve',
    'preferredPayment',
  ];
  const missingFields = blocks.flatMap((block) =>
    block.kind === 'missing' ? block.fields.filter((field) => knownFields.includes(field)) : [],
  );
  const plans = blocks.filter((block) => block.kind === 'scenario').slice(0, 3);
  return JSON.stringify({
    currency: 'VND',
    missingFields: [...new Set(missingFields)],
    goal: paymentBudget
      ? 'explain the budget after the stated monthly payment and, if present, the stress case'
      : plans.length > 1
        ? 'explain the trade-off between the modeled repayment plans'
        : 'explain the repayment budget or plan; say when facts are insufficient',
    budget: budget && {
      basis: budget.basis,
      monthlyIncome: budget.income,
      monthlyExpenses: budget.expenses,
      existingMonthlyDebt: budget.debt,
      monthlyCashBeforeNewPayment: budget.cashFlow,
      planningCapacityForNewPayment: budget.monthlyCapacity,
      ...(budget.effectiveBudget !== undefined
        ? {
            userMaximumMonthlyPayment: budget.preferredPayment,
            effectiveBudgetForNewPayment: budget.effectiveBudget,
            cashLeftAtEffectiveBudget: budget.remainingAfterBudget,
            projectedDebtToIncomePercent: budget.projectedDebtRatio,
          }
        : {}),
    },
    paymentBudget: paymentBudget && {
      monthlyPayment: paymentBudget.monthlyPayment,
      remainingCash: paymentBudget.remainingCash,
      stressRemainingCash: paymentBudget.stressRemainingCash,
      incomeReductionPercent: paymentBudget.incomeReductionPercent,
    },
    plans: plans.map((plan) => ({
      source: plan.source,
      principal: plan.principal,
      months: plan.months,
      annualRatePercent: plan.annualRate,
      method: plan.method,
      fee: plan.fee,
      firstPayment: plan.firstPayment,
      highestPayment: plan.peakPayment,
      repaymentExcludingFees: plan.repayment,
      totalIncludingKnownFees: plan.total,
      remainingCashAfterHighestPayment: plan.remainingCash,
      stressRemainingCashAfterHighestPayment: plan.stressRemainingCash,
      stressIncomeReductionPercent: plan.stressBasis?.incomeReductionPercent,
      stressExpenseIncreasePercent: plan.stressBasis?.expenseIncreasePercent,
    })),
  });
}
