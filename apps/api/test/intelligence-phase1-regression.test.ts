import {
  captureContext,
  carryConversationBudget,
  continueIntent,
  latestContext,
  persistedAnalysis,
  type PreviousTurn,
} from '../src/modules/intelligence-context.js';
import { effectiveRepaymentBudget, interpret } from '../src/modules/intelligence-rules.js';
import { recallAnswer, recallQuestion } from '../src/modules/intelligence-recall.js';
import { dialogueAnswer, dialogueQuestion } from '../src/modules/intelligence-dialogue.js';

// Mirrors how the controller persists one canonical context per turn: analysis turns
// store the merged intent; recall and dialogue turns carry the previous state.
function converse(prompts: string[]) {
  const history: PreviousTurn[] = [];
  const states: ReturnType<typeof latestContext>[] = [];
  for (const prompt of prompts) {
    const previous = latestContext(history);
    let context = previous;
    if (!recallQuestion(prompt) && !dialogueQuestion(prompt, history)) {
      const { intent } = continueIntent(interpret(prompt), prompt, history);
      context = carryConversationBudget(captureContext(intent), previous);
    }
    history.unshift({ prompt, blocks: persistedAnalysis([], context), simulationId: null });
    states.push(context);
  }
  return { history, states, latest: () => latestContext(history) };
}

const mandatory = [
  'Tôi muốn vay 20 triệu để sửa xe.',
  'Thu nhập của tôi là 12 triệu mỗi tháng.',
  'Chi phí sinh hoạt 7 triệu, đang trả nợ 500 nghìn mỗi tháng.',
  'Tôi muốn vay trong 12 tháng và trả tối đa 2 triệu mỗi tháng.',
  'Tôi có 10 triệu tiết kiệm và muốn giữ lại 5 triệu làm quỹ dự phòng.',
  'Lúc nãy tôi muốn vay bao nhiêu tiền?',
  'Thu nhập của tôi là bao nhiêu?',
  'Đổi thu nhập thành 14 triệu/tháng.',
  'Thu nhập hiện tại của tôi là bao nhiêu?',
  'Đổi lại thu nhập thành 12 triệu/tháng.',
  'Hãy tổng hợp hồ sơ tài chính và phân tích khả năng chi trả.',
  'Nếu thu nhập giảm 30% thì sao?',
  'Thu nhập thực tế tôi đã cung cấp là bao nhiêu?',
  'Khoản vay không công bố phí bảo hiểm thì phí bằng 0 đúng không?',
  'Tìm cho tôi 3 khoản vay phù hợp nhất.',
  'Thu nhập trước khi tôi đổi lại thành 12 triệu là bao nhiêu?',
];

describe('Phase 1 mandatory conversation state', () => {
  const run = converse(mandatory);
  const canonical = {
    principal: 20_000_000,
    purpose: 'vehicle',
    vehicleRepair: true,
    income: 12_000_000,
    expenses: 7_000_000,
    debt: 500_000,
    months: 12,
    preferredPayment: 2_000_000,
    currentSavings: 10_000_000,
    minimumReserve: 5_000_000,
  };

  it('ends with the expected canonical profile', () => {
    expect(run.latest()).toMatchObject(canonical);
  });

  it('applies both income corrections and keeps unrelated fields', () => {
    expect(run.states[7]).toMatchObject({ ...canonical, income: 14_000_000 });
    expect(run.states[9]).toMatchObject(canonical);
  });

  it('does not replace a recorded income when the requested change is negated', () => {
    const run = converse([
      ...mandatory.slice(0, 5),
      'Đừng đổi thu nhập thành 14 triệu/tháng.',
      'Tôi không muốn sửa lại lương của tôi thành 15 triệu/tháng.',
    ]);
    expect(run.states[5]).toMatchObject(canonical);
    expect(run.latest()).toMatchObject(canonical);
    const recall = recallQuestion('Thu nhập hiện tại của tôi là bao nhiêu?')!;
    expect(recallAnswer(recall, run.latest() ?? {}, null, run.history, 'vi-VN')).toContain(
      '12.000.000',
    );
  });

  it('never stores a what-if reduction as actual income', () => {
    expect(run.states[11]?.income).toBe(12_000_000);
    expect(run.states[12]?.income).toBe(12_000_000);
  });

  it('keeps the loan plan and budget for an analysis request without new facts', () => {
    const history = run.history.slice(1); // state before turn 16
    const prompt = 'Tìm cho tôi 3 khoản vay phù hợp nhất.';
    const { intent } = continueIntent(interpret(prompt), prompt, history);
    expect(intent).toMatchObject({ principal: 20_000_000, months: 12, income: 12_000_000 });
    expect(intent.incomeCut).toBeUndefined();
  });

  it('recalls current, original and pre-correction income', () => {
    const answer = (prompt: string) =>
      recallAnswer(recallQuestion(prompt)!, run.latest() ?? {}, null, run.history, 'vi-VN');
    expect(answer('Thu nhập thực tế tôi đã cung cấp là bao nhiêu?')).toContain('12.000.000');
    expect(answer('Thu nhập ban đầu của tôi là bao nhiêu?')).toContain('12.000.000');
    const before = answer('Thu nhập trước khi tôi đổi lại thành 12 triệu là bao nhiêu?');
    expect(before).toMatch(/là 14\.000\.000 ₫/u);
    expect(answer('Lúc nãy tôi muốn vay bao nhiêu tiền?')).toContain('20.000.000');
  });

  it('answers the undisclosed insurance fee question without profile intake', () => {
    const dialogue = dialogueQuestion(mandatory[13]!, []);
    expect(dialogue).toEqual({ kind: 'education', concept: 'unknownFee' });
    expect(dialogueAnswer(dialogue, {}, 'vi-VN')).toMatch(/không có nghĩa là bằng 0/u);
  });
});

describe('Vietnamese correction and amount extraction', () => {
  it.each([
    ['Đổi lại thu nhập thành 12 triệu/tháng.', 12_000_000],
    ['Sửa lại lương thành 9,5 triệu', 9_500_000],
    ['Cập nhật thu nhập thành 1.500.000 đồng', 1_500_000],
    ['Thu nhập giờ còn 11 triệu', 11_000_000],
    ['thu nhập khoảng 10 triệu', 10_000_000],
  ])('%s → income %d', (prompt, income) => {
    expect(interpret(prompt).income).toBe(income);
  });

  it('ignores only the negated clause and keeps affirmative data in the same turn', () => {
    expect(
      interpret('Đừng đổi thu nhập thành 14 triệu/tháng; chi phí sinh hoạt 7 triệu, không có nợ.'),
    ).toMatchObject({ income: undefined, expenses: 7_000_000, debt: 0 });
    expect(
      interpret('Đừng đổi thu nhập thành 14 triệu; hãy đổi thu nhập thành 13 triệu.').income,
    ).toBe(13_000_000);
  });

  it('recognizes a negated amount after spacing and punctuation variations', () => {
    expect(interpret('Đừng cập nhật  thu nhập thành: 14.000.000 đồng; không có nợ.')).toMatchObject(
      { income: undefined, debt: 0 },
    );
  });

  it('ignores an explicitly prohibited income change in English', () => {
    expect(interpret("Don't change my monthly income to 14 million.").income).toBeUndefined();
  });

  it('does not read an expense increase as the expense level', () => {
    const intent = interpret('Nếu chi phí tăng thêm 2 triệu mỗi tháng thì sao?');
    expect(intent.expenses).toBeUndefined();
    expect(intent.extraExpense).toBe(2_000_000);
  });

  it('keeps a what-if income cut out of the income field', () => {
    const intent = interpret('Nếu thu nhập giảm 30% thì sao?');
    expect(intent.income).toBeUndefined();
    expect(intent.incomeCut).toBe(30);
  });

  it('distinguishes debt, savings, reserve and payment ceiling in one message', () => {
    const intent = interpret(
      'Đang trả nợ 500k mỗi tháng, có 10 triệu tiết kiệm, muốn giữ lại 5 triệu dự phòng và trả tối đa 2tr/tháng',
    );
    expect(intent).toMatchObject({
      debt: 500_000,
      currentSavings: 10_000_000,
      minimumReserve: 5_000_000,
      preferredPayment: 2_000_000,
    });
    expect(intent.income).toBeUndefined();
    expect(intent.principal).toBeUndefined();
  });
});

describe('effective repayment budget', () => {
  const profile = { income: 12_000_000, expenses: 7_000_000, debt: 500_000 };
  it('applies the user ceiling over the DTI capacity', () => {
    expect(effectiveRepaymentBudget(profile, 2_000_000)).toEqual({
      capacity: 3_700_000,
      budget: 2_000_000,
      cashFlow: 4_500_000,
      remaining: 2_500_000,
      projectedDebtRatio: 20.83,
    });
  });
  it('treats a missing ceiling and an explicit zero differently', () => {
    expect(effectiveRepaymentBudget(profile).budget).toBe(3_700_000);
    expect(effectiveRepaymentBudget(profile, 0).budget).toBe(0);
  });
});
