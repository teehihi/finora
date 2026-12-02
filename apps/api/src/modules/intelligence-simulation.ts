import { loanSchema, type IntelligenceRequest } from '@finora/contracts';
import { normalizeVn, toScenario } from './intelligence-rules.js';
import { financialTools } from './tools.js';

const explanationRequest =
  /^(?:giai thich (?:ban |kich ban )?mo phong(?: nay| da luu)?|explain (?:this |the |my )?(?:saved )?simulation)[.!?]*$/u;

// Only use the snapshot the caller has already fetched for the authenticated owner.
export function explainAttachedSimulation(
  scope: { id: string; input: unknown } | null,
  prompt: string,
  locale: IntelligenceRequest['locale'],
) {
  if (!scope || !explanationRequest.test(normalizeVn(prompt))) return undefined;
  const loan = loanSchema.safeParse(scope.input);
  if (!loan.success) return undefined;
  const result = financialTools.simulateRepaymentScenario(loan.data);
  const block = toScenario(
    loan.data,
    result,
    { isBorrowing: false, blocked: false, early: false },
    null,
    scope.id,
  );
  const vi = locale === 'vi-VN';
  const answer = vi
    ? 'Mình đã tính lịch theo dữ liệu và giả định bên dưới, đúng như bản mô phỏng đã lưu. Đây không phải điều khoản hoặc quyết định của bên cho vay.'
    : 'I calculated the schedule below using the assumptions in your saved simulation. It is not a lender’s terms or a lending decision.';
  const unknown = vi
    ? 'Chưa biết phí, nên chưa tính được tổng tiền gồm phí.'
    : 'Fees are unknown, so the total including fees cannot be calculated.';
  return { answer: result.total === null ? answer + ' ' + unknown : answer, blocks: [block] };
}
