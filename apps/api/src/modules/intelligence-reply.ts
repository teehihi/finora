import { analysisBlocks, type PreviousTurn } from './intelligence-context.js';
import { interpret, normalizeVn, type ConversationField } from './intelligence-rules.js';

export const conversationFieldLabels: Record<ConversationField, [string, string]> = {
  income: ['thu nhập tháng', 'monthly income'],
  incomeStability: ['độ ổn định thu nhập', 'income stability'],
  expenses: ['chi phí thiết yếu', 'essential expenses'],
  debt: ['tiền trả nợ hiện tại', 'existing payments'],
  currentSavings: ['tiết kiệm hiện có', 'current savings'],
  minimumReserve: ['mức quỹ dự phòng muốn giữ', 'minimum emergency reserve'],
  preferredPayment: ['mức trả hàng tháng mong muốn', 'preferred monthly payment'],
  principal: ['số tiền vay', 'loan amount'],
  months: ['kỳ hạn', 'term'],
  annualRate: ['lãi suất năm', 'annual rate'],
  method: ['cách tính lãi', 'repayment method'],
};

const moneyPrefixes = {
  income: 'Thu nhập',
  expenses: 'Chi phí sinh hoạt',
  debt: 'Nợ hiện tại',
  principal: 'Số tiền vay',
  preferredPayment: 'Trả tối đa',
  currentSavings: 'Tiết kiệm hiện tại',
  minimumReserve: 'Muốn giữ lại ít nhất',
} as const;
type MoneyField = keyof typeof moneyPrefixes;
const isMoneyField = (field: string): field is MoneyField => Object.hasOwn(moneyPrefixes, field);
const fieldNames: Record<MoneyField, RegExp> = {
  income: /^(?:thu nhap(?: thang)?|luong|(?:monthly )?income)$/u,
  expenses: /^(?:chi phi(?: sinh hoat| thiet yeu)?|chi tieu|(?:essential )?expenses)$/u,
  debt: /^(?:no hien tai|tien tra no|existing debt)$/u,
  principal: /^(?:so tien vay|loan amount)$/u,
  preferredPayment: /^(?:muc tra toi da|preferred payment)$/u,
  currentSavings: /^(?:tiet kiem(?: hien co)?|current savings)$/u,
  minimumReserve: /^(?:quy du phong|minimum reserve)$/u,
};
type Reply =
  { kind: 'resolved'; prompt: string } | { kind: 'ambiguous'; fields: ConversationField[] };

export function resolvePendingReply(prompt: string, previous?: PreviousTurn): Reply | undefined {
  if (!previous) return undefined;
  const short = normalizeVn(prompt)
    .trim()
    .replace(/[.!]+$/u, '')
    .trim();
  if (!short || short.length > 60) return undefined;
  const fields = [
    ...new Set(
      analysisBlocks(previous.blocks).flatMap((block) =>
        block.kind === 'missing' ? block.fields : [],
      ),
    ),
  ];
  const money =
    /^(?:(?:khoang|tam|about)\s+)?(?:0|[0-9][0-9.,]*)\s*(?:trieu|tr|nghin|ngan|k|ty|million|thousand|billion)?\s*(?:vnd|dong|₫)?(?:\s*\/\s*(?:thang|month)|\s+(?:moi thang|hang thang|per month))?$/u;
  const term = /^\d{1,3}\s*(?:thang|months?)$/u;
  const rate = /^\d{1,3}(?:[.,]\d+)?\s*%\s*(?:\/\s*|moi\s+|per\s+)(?:nam|year|thang|month)$/u;
  function moneyCandidates(value: string) {
    if (!money.test(value)) return [];
    return fields.filter(isMoneyField).flatMap((field) => {
      const resolved =
        moneyPrefixes[field] +
        ' ' +
        value +
        (field === 'minimumReserve' ? ' làm quỹ dự phòng' : '');
      const amount = interpret(resolved)[field];
      return amount === undefined || (field === 'principal' && amount === 0)
        ? []
        : [{ field, resolved }];
    });
  }
  if (money.test(short)) {
    const candidates = moneyCandidates(short);
    if (candidates.length === 1) return { kind: 'resolved', prompt: candidates[0]!.resolved };
    if (candidates.length > 1)
      return { kind: 'ambiguous', fields: candidates.map(({ field }) => field) };
  }
  if (!previous.interpretedReply && fields.length > 1) {
    const priorAmount = normalizeVn(previous.prompt)
      .trim()
      .replace(/[.!]+$/u, '')
      .trim();
    const candidates = moneyCandidates(priorAmount);
    const selected = candidates.filter(({ field }) => fieldNames[field].test(short));
    if (candidates.length > 1 && selected.length === 1)
      return { kind: 'resolved', prompt: selected[0]!.resolved };
  }
  if (fields.includes('months') && term.test(short) && interpret(short).months !== undefined)
    return { kind: 'resolved', prompt: 'Kỳ hạn ' + short };
  if (fields.includes('annualRate') && rate.test(short)) {
    const resolved = 'Lãi suất ' + short;
    if (interpret(resolved).annualRate !== undefined) return { kind: 'resolved', prompt: resolved };
  }
  return undefined;
}
