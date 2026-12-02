import { explainAttachedSimulation } from '../src/modules/intelligence-simulation.js';
import { financialTools } from '../src/modules/tools.js';

const input = Object.freeze({
  principal: 50_000_000,
  months: 24,
  annualRate: 12,
  method: 'annuity' as const,
  fee: null,
  firstDue: '2027-01-01',
});
const attachment = { id: 'only-the-authorized-snapshot', input };

describe('attached saved simulation explanation', () => {
  it('returns the exact saved terms and deterministic schedule without assuming a fee', () => {
    const result = explainAttachedSimulation(attachment, 'Giải thích bản mô phỏng', 'vi-VN');
    expect(result?.answer).toContain('Mình đã tính lịch theo dữ liệu và giả định bên dưới');
    expect(result?.answer).toContain('Chưa biết phí');
    expect(result?.blocks).toEqual([
      expect.objectContaining({
        ...input,
        source: 'saved_simulation',
        simulationId: attachment.id,
        firstPayment: financialTools.simulateRepaymentScenario(input).firstPayment,
        total: null,
        remainingCash: null,
      }),
    ]);
  });

  it('uses the attached snapshot for the equivalent English request', () => {
    const knownFees = { ...input, fee: 0 };
    const result = explainAttachedSimulation(
      { ...attachment, input: knownFees },
      'Explain this saved simulation.',
      'en-US',
    );
    expect(result?.answer).toContain('your saved simulation');
    expect(result?.blocks[0].total).toBe(financialTools.simulateRepaymentScenario(knownFees).total);
  });

  it('does not handle missing or invalid snapshots, general topics, or assumption changes', () => {
    expect(explainAttachedSimulation(null, 'Giải thích bản mô phỏng', 'vi-VN')).toBeUndefined();
    expect(
      explainAttachedSimulation({ ...attachment, input: {} }, 'Explain this simulation', 'en-US'),
    ).toBeUndefined();
    for (const question of [
      'Giải thích lãi suất',
      'Giải thích bản mô phỏng rồi đổi kỳ hạn thành 12 tháng',
      'Explain this simulation and modify my profile',
    ]) {
      expect(explainAttachedSimulation(attachment, question, 'vi-VN')).toBeUndefined();
    }
  });
});
