import type { IntelligenceRequest } from '@finora/contracts';
import { z } from 'zod';
import type { PreviousTurn } from './intelligence-context.js';
import { recallAnswer } from './intelligence-recall.js';
import { isGreeting, normalizeVn, type Intent } from './intelligence-rules.js';

const concepts = {
  budgetChoices: {
    pattern:
      /\blap ngan sach\b.{0,55}\b(?:hay|hoac|va)\b.{0,25}\b(?:kiem tra|danh gia|xem) (?:muc |khoan )?chi tieu\b|\bbudget(?:ing)?\b.{0,45}\b(?:or|versus|vs)\b.{0,30}\b(?:evaluate|review|check) spending\b/u,
    vi: 'Lập ngân sách là chia thu nhập trước cho chi phí thiết yếu, trả nợ, tiết kiệm và chi tiêu linh hoạt. Kiểm tra mức chi tiêu là nhìn lại các khoản đã chi để xem chúng có làm hụt tiền cho các mục đó không.',
    en: 'Budgeting allocates your income ahead of time to essentials, debt, savings and flexible spending. Reviewing spending looks at actual expenses to see whether they leave enough for those priorities.',
  },
  spending: {
    pattern:
      /\b(?:(?:muc |khoan )?chi tieu|chi phi sinh hoat|tieu bao nhieu|spending|living expenses)\b/u,
    vi: 'Để xem mức chi tiêu có hợp lý, hãy đối chiếu chi tiêu với thu nhập thực nhận sau khi dành phần cho các khoản phải trả và mục tiêu tiết kiệm. Tách chi phí thiết yếu khỏi khoản có thể điều chỉnh để biết nên xem lại phần nào.',
    en: 'To judge spending, compare it with take-home income after allowing for obligations and savings goals. Separate essentials from expenses you can adjust to see what you might review.',
  },
  budget: {
    pattern:
      /\b(?:lap ngan sach|chia ngan sach|ke hoach chi tieu|budgeting|make a budget|spending plan)\b/u,
    vi: 'Khi lập ngân sách, hãy bắt đầu bằng thu nhập thực nhận. Dành tiền cho chi phí thiết yếu, trả nợ và tiết kiệm, rồi xác định phần còn lại cho chi tiêu linh hoạt.',
    en: 'Start your budget with take-home income. Set aside money for essentials, debt and savings, then decide what remains for flexible spending.',
  },
  dti: {
    pattern: /\b(?:dti|ty le no tren thu nhap|debt.to.income)\b/u,
    vi: 'Tỷ lệ nợ trên thu nhập cho biết phần thu nhập hàng tháng dùng để trả nợ. Tỷ lệ càng cao thì phần thu nhập còn lại cho các chi phí khác càng ít.',
    en: 'The debt-to-income ratio shows the share of monthly income used for debt payments. A higher ratio leaves less income for other expenses.',
  },
  flat: {
    pattern: /\b(?:lai phang|flat interest|flat rate)\b/u,
    vi: 'Lãi phẳng được tính trên số tiền vay ban đầu trong suốt kỳ hạn. Với lãi trên dư nợ giảm dần, tiền lãi mỗi kỳ được tính trên phần gốc còn lại.',
    en: 'Flat interest is calculated on the original loan amount throughout the term. Reducing-balance interest is calculated on the outstanding principal each period.',
  },
  reducing: {
    pattern: /\b(?:du no giam dan|reducing.balance|declining.balance)\b/u,
    vi: 'Lãi trên dư nợ giảm dần được tính trên phần gốc còn lại. Khi bạn trả bớt gốc, số dư dùng để tính lãi cho kỳ tiếp theo giảm.',
    en: 'Reducing-balance interest is calculated on the outstanding principal. As you repay principal, the balance used to calculate the next interest charge decreases.',
  },
  apr: {
    pattern: /\b(?:apr|lai suat thuc te|annual percentage rate)\b/u,
    vi: 'APR thể hiện chi phí vay quy đổi theo năm, thường gồm lãi và những khoản phí được tính theo cách công bố của bên cho vay. Hãy xem rõ phí nào đã được tính khi so sánh hai khoản vay.',
    en: 'APR expresses borrowing cost as an annual rate. It typically accounts for interest and certain fees. Check which charges are included when comparing offers.',
  },
  compound: {
    pattern: /\b(?:lai kep|compound interest)\b/u,
    vi: 'Lãi kép được tính trên cả tiền gốc và phần lãi đã phát sinh. Hợp đồng vay có thể dùng cách tính khác.',
    en: 'Compound interest applies to both principal and previously accrued interest. A loan agreement may use a different method.',
  },
  unknownFee: {
    pattern:
      /\b(?:(?:khong|chua) (?:cong bo|neu|ghi|niem yet|cho biet)|khong ro|chua ro|khong biet|chua biet|undisclosed|unknown|not (?:disclosed|stated|published)).{0,40}\b(?:phi|fees?|bao hiem|insurance)\b|\b(?:phi|fees?|bao hiem|insurance)\b.{0,40}\b(?:(?:khong|chua) (?:cong bo|neu|ghi|niem yet)|undisclosed|not (?:disclosed|stated|published))\b/u,
    vi: 'Không. Phí không được công bố là phí chưa biết, không có nghĩa là bằng 0. Finora không tính khoản đó là 0 và không xếp hạng tổng chi phí khi còn phí chưa biết. Hãy hỏi bên cho vay biểu phí bằng văn bản, gồm phí bảo hiểm có bắt buộc hay không, thu một lần hay trừ vào tiền giải ngân.',
    en: 'No. An undisclosed fee is unknown, not zero. Finora does not count it as zero and does not rank total cost while a fee is unknown. Ask the lender for the written fee schedule, including whether insurance is mandatory and whether it is charged upfront or deducted from the disbursement.',
  },
  fees: {
    pattern: /\b(?:phi|fees?)\b/u,
    vi: 'Phí là khoản thu riêng ngoài tiền gốc và lãi. Hãy xem biểu phí và hợp đồng cụ thể để biết khoản nào áp dụng.',
    en: 'Fees are charges separate from principal and interest. Check the applicable fee schedule and contract for details.',
  },
  term: {
    pattern: /\b(?:ky han|loan term|repayment term)\b/u,
    vi: 'Kỳ hạn là thời gian dự kiến để trả hết khoản vay. Khi so sánh kỳ hạn, hãy xem cả số tiền mỗi kỳ và tổng chi phí.',
    en: 'The term is the planned time to repay a loan. Compare both each payment and total cost when looking at different terms.',
  },
} as const;
type Concept = keyof typeof concepts;
export const dialogueTopicSchema = z.enum(Object.keys(concepts) as Concept[]);
type Dialogue =
  | { kind: 'identity' | 'purpose' | 'loan' | 'clarify' | 'greeting' | 'thanks' }
  | { kind: 'education'; concept?: Concept; fromHistory?: boolean; style?: 'example' | 'simple' };

const identity =
  /^(?:(?:cho (?:toi|minh) hoi )?ban la (?:ai|ai ben nao|ai cua (?:ai|ben nao)|claude|chatgpt|openai)|ban (?:dung|chay|su dung) (?:ai|model|mo hinh)(?: nao)?|ai (?:ben|cua) nao|(?:who|what) are you|what (?:ai|model|provider) (?:are you|do you use)|are you (?:claude|chatgpt))(?: vay| the| a)?$/u;
const referential =
  /^(?:con )?(?:cai do|dieu do|y do|that|it|no (?:co y nghia|nghia la|thi sao|la gi))(?:\s|$)|^(?:noi ro hon|giai thich them|explain (?:that|more)|what does that mean|roi sao|tiep theo|what next)(?:\s|$)|^(?:giai thich(?: (?:di|nhe|giup (?:minh|toi)))?|explain(?: please)?)$/u;

const simpleReply = /^(?:cam on|thanks|thank you|ok(?:ay)?|duoc)(?: ban| finora| nhe| roi)?$/u;
const bareAmount = /^[\d.,]+\s*(?:trieu|nghin|ngan|ty|dong|vnd|million|thousand|₫)?$/u;

function dialogueText(value: string) {
  return normalizeVn(value)
    .trim()
    .replace(/[?!.]+$/u, '')
    .trim();
}

function conceptOf(question: string) {
  const priority: Concept[] = [
    'budgetChoices',
    'dti',
    'flat',
    'reducing',
    'apr',
    'compound',
    'unknownFee',
    'budget',
    'spending',
    'fees',
    'term',
  ];
  return priority.find((key) => concepts[key].pattern.test(question));
}

function recentConcept(history: readonly PreviousTurn[]) {
  for (const turn of history.slice(0, 50)) {
    if (turn.topic) return turn.topic;
    const prompt = dialogueText(turn.prompt);
    if (referential.test(prompt) || simpleReply.test(prompt) || isGreeting(prompt)) continue;
    const concept = conceptOf(prompt);
    if (concept) return concept;
    if (concepts.budgetChoices.pattern.test(dialogueText(turn.answer ?? '')))
      return 'budgetChoices';
    // A short value can be the user's reply to a question. The previous answer
    // is examined locally to recover only a public topic from older turns.
    if (bareAmount.test(prompt)) {
      const offered = conceptOf(dialogueText(turn.answer ?? ''));
      if (offered) return offered;
      continue;
    }
    return undefined;
  }
}

const publicQuestions: Record<Concept, string> = {
  budgetChoices:
    'Explain the difference between making a budget and reviewing whether spending is reasonable. Explain both approaches directly.',
  spending:
    'Explain how to check whether spending is reasonable in relation to take-home income, obligations, and savings.',
  budget:
    'Explain how to make a household budget with essential costs, debt, savings, and flexible spending.',
  dti: 'Explain what the debt-to-income ratio means and why it matters.',
  flat: 'Explain flat interest and how it differs from reducing-balance interest.',
  reducing: 'Explain why the remaining principal matters for reducing-balance interest.',
  apr: 'Explain what APR means and how to use it when comparing loan costs.',
  compound:
    'Explain compound interest conceptually, without making assumptions about loan contract terms.',
  unknownFee:
    'Explain why a loan fee or insurance charge that a lender has not disclosed must be treated as unknown rather than zero, and what the borrower should ask the lender.',
  fees: 'Explain what loan fees are and where a consumer can find which ones apply.',
  term: 'Explain what a loan term is and why payment size and total cost should both be compared.',
};

export function publicDialogueQuestion(dialogue: Dialogue | undefined) {
  if (dialogue?.kind !== 'education' || !dialogue.concept) return undefined;
  if (
    !dialogue.fromHistory &&
    !dialogue.style &&
    !['budgetChoices', 'spending', 'budget', 'unknownFee'].includes(dialogue.concept)
  )
    return undefined;
  // Outbound context is deliberately limited to a code-owned generic question.
  const style =
    dialogue.style === 'example'
      ? ' Give a short qualitative example with no numbers and no reference to the user’s situation.'
      : dialogue.style === 'simple'
        ? ' Use simple words and explain any technical term.'
        : '';
  return publicQuestions[dialogue.concept] + style;
}

export function dialogueQuestion(
  prompt: string,
  history: readonly PreviousTurn[],
): Dialogue | undefined {
  const question = dialogueText(prompt);
  if (identity.test(question)) return { kind: 'identity' };
  if (/^(?:chao|xin chao|hello|hi)(?: ban| finora)?$/u.test(question)) return { kind: 'greeting' };
  if (/^(?:cam on|thanks|thank you)(?: ban| finora| nhe)?$/u.test(question))
    return { kind: 'thanks' };
  if (
    /\b(?:muc dich vay|vay de lam gi|vay lam gi|loan purpose|what did i want to borrow for)\b/u.test(
      question,
    ) &&
    /\b(?:la gi|lam gi|luc nay|ban dau|my|what)\b/u.test(question)
  )
    return { kind: 'purpose' };
  if (
    /^(?:con )?(?:khoan (?:vay )?do|khoan vay (?:cua toi|luc nay)|that loan|my loan)(?: thi sao| what about it)?$/u.test(
      question,
    ) ||
    /^(?:what about (?:that|my) loan|how about that loan)$/u.test(question)
  )
    return { kind: 'loan' };
  const choice =
    /^(?:toi |minh )?(?:chon |lay |noi ve |giai thich )?(?:huong|cach|phuong an) (?:thu )?(nhat|hai|dau tien|1|2)(?: nhe| di)?$|^(?:the )?(first|second) (?:one|option)(?: please)?$/u.exec(
      question,
    );
  if (choice && recentConcept(history) === 'budgetChoices')
    return {
      kind: 'education',
      concept: /^(?:nhat|dau tien|1|first)$/u.test(choice[1] ?? choice[2]!) ? 'budget' : 'spending',
      fromHistory: true,
    };
  const style =
    /^(?:cho (?:minh |toi )?)?vi du(?: de hieu| cu the)?(?: nhe| di)?$|^(?:give (?:me )?)?an example(?: please)?$/u.test(
      question,
    )
      ? 'example'
      : /^(?:noi|giai thich) (?:don gian|de hieu) hon$|^(?:explain|say) (?:it )?more simply$/u.test(
            question,
          )
        ? 'simple'
        : undefined;
  if (style || (referential.test(question) && !conceptOf(question) && !/\p{N}/u.test(question))) {
    const concept = recentConcept(history);
    return concept ? { kind: 'education', concept, fromHistory: true, style } : { kind: 'clarify' };
  }
  if (concepts.budgetChoices.pattern.test(question))
    return { kind: 'education', concept: 'budgetChoices' };
  // A conceptual question about an undisclosed charge must not start profile intake.
  if (
    concepts.unknownFee.pattern.test(question) &&
    /\b(?:dung khong|phai khong|co phai|bang 0|bang khong|la 0|mien phi|zero|free|right|is it|does that mean|co nghia)\b/u.test(
      question,
    )
  )
    return { kind: 'education', concept: 'unknownFee' };
  if (
    concepts.spending.pattern.test(question) &&
    /\b(?:hop ly|qua nhieu|reasonable|too much)\b/u.test(question) &&
    !/\b(?:gia su|what if|suppose|hypothetical)\b/u.test(question)
  )
    return { kind: 'education', concept: 'spending' };
  if (
    /\b(?:la gi|nghia la gi|giai thich|khac nhau|vi sao|tai sao|what (?:is|does)|explain|difference|why)\b/u.test(
      question,
    ) &&
    !/\p{N}|\b(?:cua toi|cho toi vay|my loan|my profile|my income|my payment)\b/u.test(question)
  )
    return { kind: 'education', concept: conceptOf(question) };
  return undefined;
}

const purposes = {
  personal: ['chi tiêu cá nhân', 'personal spending'],
  education: ['học tập', 'education'],
  home: ['nhà ở', 'housing'],
  vehicle: ['xe cộ', 'a vehicle'],
  business: ['kinh doanh', 'business'],
} as const;

export function dialogueAnswer(
  dialogue: Dialogue | undefined,
  context: Partial<Intent>,
  locale: IntelligenceRequest['locale'],
) {
  const vi = locale === 'vi-VN';
  switch (dialogue?.kind) {
    case 'loan': {
      const amount = recallAnswer(
        { field: 'principal', original: false },
        context,
        null,
        [],
        locale,
      );
      return context.principal === undefined
        ? amount
        : amount +
            (vi
              ? ' Bạn muốn xem khả năng trả nợ hay tính lịch trả cho khoản đó?'
              : ' Would you like to check affordability or estimate its repayment schedule?');
    }
    case 'purpose': {
      const purpose = context.vehicleRepair
        ? vi
          ? 'sửa xe'
          : 'vehicle repair'
        : context.purpose && purposes[context.purpose][vi ? 0 : 1];
      return purpose
        ? vi
          ? 'Bạn muốn vay để ' + purpose + '.'
          : 'You wanted to borrow for ' + purpose + '.'
        : vi
          ? 'Mình chưa có mục đích vay trong cuộc trò chuyện này.'
          : 'I do not have a loan purpose in this conversation yet.';
    }
    case 'identity':
      return vi
        ? 'Mình là Finora, có thể giúp bạn hiểu khoản vay và ước tính lịch trả nợ.'
        : 'I’m Finora. I can help explain borrowing and estimate repayments.';
    case 'education':
      if (dialogue.concept) return concepts[dialogue.concept][vi ? 'vi' : 'en'];
      return vi
        ? 'Mình chưa có lời giải thích đáng tin cậy cho câu này. Bạn có thể nêu cụ thể thuật ngữ hoặc phần điều khoản muốn hiểu.'
        : 'I do not have a reliable explanation for this question. Could you name the term or clause you want to understand?';
    case 'clarify':
      return vi
        ? 'Bạn muốn mình nói rõ phần nào trong cuộc trò chuyện?'
        : 'Which part of the conversation would you like me to explain?';
    case 'greeting':
      return vi
        ? 'Chào bạn! Mình là Finora. Bạn muốn mình giúp tìm hiểu điều gì?'
        : 'Hi, I’m Finora. What would you like to explore?';
    case 'thanks':
      return vi ? 'Không có gì!' : 'You’re welcome!';
    default:
      return vi
        ? 'Bạn có thể nói rõ câu hỏi hoặc phần bạn muốn mình tiếp tục từ cuộc trò chuyện này không?'
        : 'Could you clarify your question or tell me which part of this conversation you want to continue?';
  }
}
