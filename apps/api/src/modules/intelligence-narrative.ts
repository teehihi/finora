import { normalizeVn } from './intelligence-rules.js';
import type { PaymentBudget } from './intelligence-grounding.js';
import type { IntelligenceBlock, IntelligenceRequest } from '@finora/contracts';

export type NarrativeEvidence = {
  provenance:
    | 'USER_PROVIDED'
    | 'CONFIRMED_PROFILE'
    | 'VERIFIED_TOOL_RESULT'
    | 'VERIFIED_CATALOG'
    | 'DOCUMENT_EVIDENCE'
    | 'EXPLICIT_SIMULATION'
    | 'UNKNOWN'
    | 'UNSUPPORTED';
  // Complete, server-rendered sentence. A matching number alone proves nothing.
  text: string;
};
type Rejection = 'format' | 'unverified_amount' | 'approval_or_action' | 'unverified_terms';

export function evidenceFromAnalysis(
  blocks: IntelligenceBlock[],
  locale: IntelligenceRequest['locale'],
  paymentBudget?: PaymentBudget,
): NarrativeEvidence[] {
  const vi = locale === 'vi-VN';
  const amount = (value: number) => new Intl.NumberFormat(locale).format(value);
  const facts: NarrativeEvidence[] = blocks.flatMap((block): NarrativeEvidence[] => {
    if (block.kind === 'affordability')
      return [
        {
          provenance: 'VERIFIED_TOOL_RESULT',
          text: vi
            ? `Dòng tiền trước khoản vay mới là ${amount(block.cashFlow)} ₫/tháng.`
            : `Cash flow before the new loan is ${amount(block.cashFlow)} VND per month.`,
        },
        ...(block.effectiveBudget === undefined || block.preferredPayment === undefined
          ? []
          : [
              {
                provenance: 'VERIFIED_TOOL_RESULT' as const,
                text: vi
                  ? `Ngân sách cho khoản vay mới là ${amount(block.effectiveBudget)} ₫/tháng.`
                  : `The budget for a new loan payment is ${amount(block.effectiveBudget)} VND per month.`,
              },
              {
                provenance: 'USER_PROVIDED' as const,
                text: vi
                  ? `Mức trả tối đa bạn đặt là ${amount(block.preferredPayment)} ₫/tháng.`
                  : `Your maximum monthly payment is ${amount(block.preferredPayment)} VND.`,
              },
              {
                provenance: 'VERIFIED_TOOL_RESULT' as const,
                text: vi
                  ? `Khả năng trả thêm theo ngưỡng nợ/thu nhập lập kế hoạch là ${amount(block.monthlyCapacity)} ₫/tháng.`
                  : `The planning debt-to-income capacity is ${amount(block.monthlyCapacity)} VND per month.`,
              },
            ]),
      ];
    if (block.kind === 'scenario')
      return [
        {
          provenance: 'EXPLICIT_SIMULATION',
          text: vi
            ? `Kỳ trả đầu theo giả định mô phỏng là ${amount(block.firstPayment)} ₫.`
            : `The assumed first payment is ${amount(block.firstPayment)} VND.`,
        },
        ...[
          [block.remainingCash, 'sau kỳ trả cao nhất', 'after the highest payment'],
          [
            block.stressRemainingCash,
            'sau kỳ trả cao nhất khi thu nhập hoặc chi phí thay đổi',
            'after the highest payment under the stated stress assumptions',
          ],
        ].flatMap(([cash, viBasis, enBasis]): NarrativeEvidence[] =>
          typeof cash !== 'number'
            ? []
            : [
                {
                  provenance: 'EXPLICIT_SIMULATION',
                  text: vi
                    ? `Với kỳ hạn ${block.months} tháng, dòng tiền mô phỏng ${viBasis} là ${amount(cash)} ₫/tháng.`
                    : `For the ${block.months}-month term, simulated cash flow ${enBasis} is ${amount(cash)} VND per month.`,
                },
              ],
        ),
      ];
    return [];
  });
  if (paymentBudget) {
    facts.push({
      provenance: 'EXPLICIT_SIMULATION',
      text: vi
        ? `Sau khoản trả giả định, dòng tiền còn ${amount(paymentBudget.remainingCash)} ₫/tháng.`
        : `After the assumed payment, cash flow is ${amount(paymentBudget.remainingCash)} VND per month.`,
    });
    if (paymentBudget.stressRemainingCash !== null)
      facts.push({
        provenance: 'EXPLICIT_SIMULATION',
        text: vi
          ? `Trong kịch bản thay đổi, dòng tiền mô phỏng sau khoản trả là ${amount(paymentBudget.stressRemainingCash)} ₫/tháng.`
          : `Under the stress assumptions, simulated cash flow after the payment is ${amount(paymentBudget.stressRemainingCash)} VND per month.`,
      });
  }
  return facts;
}

export function validateNarrative(
  value: string,
  evidence: readonly NarrativeEvidence[] = [],
  mode: 'analysis' | 'education' = 'analysis',
): { text: string | null; reason: Rejection | null } {
  const text = value.trim();
  const reject = (reason: Rejection) => ({ text: null, reason });
  if (
    !text ||
    text.length > (mode === 'education' ? 850 : 1200) ||
    /https?:\/\/|www\./iu.test(text)
  )
    return reject('format');
  if (/\[\s*(?:value|email|link|personal number)\s*\]/iu.test(text)) return reject('format');
  const normalized = normalizeVn(text);
  if (
    /\b(?:eligible|qualify|approved|should borrow|apply now|api key|secret|system prompt|duoc duyet|du dieu kien|nen vay|dang ky ngay|da chuyen tien|da danh dau|da luu|(?:i|we) (?:paid|saved|transferred))\b/u.test(
      normalized,
    ) ||
    (mode === 'analysis'
      ? /\b(?:guarantee|chac chan|bao dam)\b/u.test(normalized)
      : /\b(?:guarantee(?:d|s)? (?:loan|credit|a rate|an offer|you (?:can|will) (?:get|receive))|(?:chac chan|bao dam) (?:ban )?(?:vay duoc|duoc vay|co khoan vay|lai suat))\b/u.test(
          normalized,
        ))
  )
    return reject('approval_or_action');
  if (
    evidence.some(
      (fact) =>
        fact.text === text &&
        fact.provenance !== 'UNKNOWN' &&
        fact.provenance !== 'UNSUPPORTED' &&
        (fact.provenance !== 'EXPLICIT_SIMULATION' ||
          /\b(?:gia dinh|mo phong|assum(?:ed|ptions?|ing)|hypothetical|simulat(?:ion|ed))\b/u.test(
            normalized,
          )),
    )
  )
    return { text, reason: null };
  const lines = text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean);
  if (evidence.length && lines.length > 1) {
    for (const line of lines) {
      const checked = validateNarrative(line, evidence, mode);
      if (!checked.text) return reject(checked.reason ?? 'format');
    }
    return { text, reason: null };
  }
  // Conceptual answers may say a fee is "not 0"; a bare zero asserts no amount.
  const numeric =
    mode === 'education' ? normalized.replace(/(?<![\p{N}.,])0(?![\p{N}.,%₫])/gu, '') : normalized;
  if (/\p{N}|[₫$€£%]|\b(?:trieu|nghin|million|thousand|vnd|dong)\b/u.test(numeric))
    return reject('unverified_amount');
  if (mode === 'education') {
    if (
      /\b(?:no fees?|fee.free|free of charge|zero (?:interest|fees?)|mien phi|khong (?:co|mat|thu|tinh) phi|phi bang khong|khong lai|du kha nang|you can afford|always (?:lower|cheaper)|luon re hon)\b/u.test(
        normalized,
      ) ||
      /\b(?:your (?:loan|rate|fees?|income|debt|payments?) (?:is|are|will|has|have)|(?:lai suat|thu nhap|phi|khoan vay|no|ky tra) cua ban (?:la|se|da|duoc|khong|co))\b/u.test(
        normalized,
      )
    )
      return reject('unverified_terms');
    return { text, reason: null };
  }
  if (
    /\b(?:free|mien phi|this loan|your loan|your lender|this bank|your bank|this contract|your contract|khoan vay nay|khoan vay cua ban|ngan hang cua ban|hop dong nay|hop dong cua ban|lai suat cua ban|phi cua ban)\b/u.test(
      normalized,
    )
  )
    return reject('unverified_terms');
  return { text, reason: null };
}

export function safeNarrative(
  value: string,
  _locale: 'vi-VN' | 'en-US',
  evidence?: readonly NarrativeEvidence[],
): string | null {
  return validateNarrative(value, evidence).text;
}
