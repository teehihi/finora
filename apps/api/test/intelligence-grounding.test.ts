import type { IntelligenceBlock } from '@finora/contracts';
import { providerContext } from '../src/modules/intelligence-grounding.js';
import { evidenceFromAnalysis, validateNarrative } from '../src/modules/intelligence-narrative.js';

const budget = {
  monthlyPayment: 4_000_000,
  remainingCash: 1_000_000,
  stressRemainingCash: -2_000_000,
  incomeReductionPercent: 20,
};

describe('external financial grounding', () => {
  it('ships only approved figures and semantics, never raw chat or arbitrary block fields', () => {
    const blocks: IntelligenceBlock[] = [
      {
        kind: 'affordability',
        income: 15_000_000,
        expenses: 10_000_000,
        debt: 0,
        cashFlow: 5_000_000,
        monthlyCapacity: 4_000_000,
        debtRatio: 0,
        basis: 'user',
      },
      { kind: 'notice', message: 'privateNote' },
      { kind: 'missing', fields: ['annualRate', 'secretName'], message: 'privateMessage' },
    ];
    const context = providerContext(
      'consultation',
      'Lương 15 triệu, tên Synthetic Name, CCCD 012345678901, private@example.test',
      blocks,
      budget,
    )!;
    expect(JSON.parse(context)).toMatchObject({
      currency: 'VND',
      missingFields: ['annualRate'],
      budget: { monthlyIncome: 15_000_000, monthlyExpenses: 10_000_000, existingMonthlyDebt: 0 },
      paymentBudget: budget,
    });
    expect(context).not.toMatch(
      /Synthetic Name|012345678901|example.test|privateNote|secretName|privateMessage/,
    );
  });

  it('never echoes arbitrary education, recall, summary or document text', () => {
    expect(providerContext('general', 'APR là gì, tôi tên Synthetic Name', [])).toContain('APR');
    expect(providerContext('general', 'APR là gì, tôi tên Synthetic Name', [])).not.toContain(
      'Synthetic',
    );
    expect(providerContext('general', 'Synthetic Name', [])).toBeNull();
    for (const route of ['document', 'recall', 'summary'] as const)
      expect(providerContext(route, 'Synthetic Name', [], budget)).not.toMatch(/Synthetic|4000000/);
  });

  it('keeps engine-grounded wording and rejects altered or fabricated figures', () => {
    const facts = evidenceFromAnalysis([], 'vi-VN', budget);
    const answer =
      facts.map(({ text }) => text).join('\n') + '\nKhoản dự phòng vẫn cần được cân nhắc.';
    expect(validateNarrative(answer, facts).text).toBe(answer);
    expect(validateNarrative(answer.replace('-2.000.000', '2.000.000'), facts).text).toBeNull();
    expect(validateNarrative('Bên cho vay tính thêm phí 300.000 ₫.', facts).text).toBeNull();
  });
});
