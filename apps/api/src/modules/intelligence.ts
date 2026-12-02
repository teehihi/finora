import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpException,
  NotFoundException,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';
import type { Response } from 'express';
import { setTimeout as delay } from 'node:timers/promises';
import {
  intelligenceBlocksSchema,
  intelligenceRequestSchema,
  intelligenceTurnSchema,
  documentFieldNames,
  profileSchema,
  loanSchema,
  loanMatchRequestSchema,
  savedStressAnalysisSchema,
  saveIntelligenceScenarioSchema,
  type IntelligenceBlock,
  type IntelligenceRequest,
  type IntelligenceRouting,
  type IntelligenceTurn,
  type LoanMatchResult,
  type Product,
  type PublicLoanProduct,
  type PublicLoanSearch,
} from '@finora/contracts';
import { env } from '../config/env.js';
import { db } from '../infrastructure/db.js';
import { Validate, logger } from '../common/http.js';
import { SessionGuard, type OwnedRequest } from './auth.js';
import { matchPublicLoans, searchPublicLoans } from './catalog-intelligence.js';
import { financialTools } from './tools.js';
import { getUpcomingRepayments } from './repayment-intelligence.js';
import { repaymentMonitor, type SavedPreparationSummary } from './repayment-monitor.js';
import {
  buildProfile,
  effectiveRepaymentBudget,
  interpret,
  isGreeting,
  needsExternalTools,
  nextConversationFields,
  normalizeVn,
  repaymentPreferenceGap,
  scenarioInput,
  snapshotOf,
  stressBudget,
  toAffordability,
  toScenario,
  type InputIssue,
  type Intent,
  type ConversationField,
} from './intelligence-rules.js';
import {
  analysisBlocks,
  captureContext,
  continueIntent,
  persistedAnalysis,
  latestContext,
  carryConversationBudget,
  storedRouting,
  storedTurnMemory,
  type PreviousTurn,
} from './intelligence-context.js';
import {
  IntelligenceProviderError,
  OpenAIIntelligenceProvider,
  type IntelligenceProviderMessage,
  type IntelligenceProviderTool,
} from './intelligence-provider.js';
import { AnthropicIntelligenceProvider } from './intelligence-anthropic.js';
import { providerContext, type PaymentBudget } from './intelligence-grounding.js';
import { evidenceFromAnalysis, validateNarrative } from './intelligence-narrative.js';
import { assistantInstructions, localGeneralFallback } from './intelligence-response-policy.js';
import { asksForSummary, recallAnswer, recallQuestion } from './intelligence-recall.js';
import {
  dialogueAnswer,
  dialogueQuestion,
  publicDialogueQuestion,
} from './intelligence-dialogue.js';
import { conversationFieldLabels, resolvePendingReply } from './intelligence-reply.js';
import { financialTwinFromIntent, wantsFinancialTwin } from './intelligence-twin.js';
import { explainAttachedSimulation } from './intelligence-simulation.js';

const selectTurn = {
  id: true,
  prompt: true,
  answer: true,
  provider: true,
  createdAt: true,
  blocks: true,
  simulationId: true,
  conversationId: true,
} as const;
const providers = {
  anthropic:
    env.AI_PROVIDER !== 'mock' && env.ANTHROPIC_AUTH_TOKEN
      ? new AnthropicIntelligenceProvider({
          authToken: env.ANTHROPIC_AUTH_TOKEN,
          model: env.ANTHROPIC_MODEL,
          baseUrl: env.ANTHROPIC_BASE_URL,
          timeoutMs: env.ANTHROPIC_TIMEOUT_MS,
          maxOutputTokens: env.ANTHROPIC_MAX_OUTPUT_TOKENS,
          retryCount: env.ANTHROPIC_RETRY_COUNT,
          retryDelayMs: env.ANTHROPIC_RETRY_DELAY_MS,
        })
      : undefined,
  openai:
    env.AI_PROVIDER !== 'mock' && env.OPENAI_API_KEY
      ? new OpenAIIntelligenceProvider({
          apiKey: env.OPENAI_API_KEY,
          model: env.OPENAI_MODEL,
          baseUrl: env.OPENAI_BASE_URL,
          timeoutMs: env.OPENAI_TIMEOUT_MS,
          maxOutputTokens: env.OPENAI_MAX_OUTPUT_TOKENS,
          retryCount: env.OPENAI_RETRY_COUNT,
          retryDelayMs: env.OPENAI_RETRY_DELAY_MS,
        })
      : undefined,
};
const primary = env.AI_PROVIDER === 'mock' ? undefined : providers[env.AI_PROVIDER];
const models = { mock: 'local', anthropic: env.ANTHROPIC_MODEL, openai: env.OPENAI_MODEL };
// Legacy clients may opt out, but cannot activate or choose a server-side provider.
const providerForRequest = (input: IntelligenceRequest) =>
  input.externalConsent === false ? 'mock' : (primary?.id ?? 'mock');
const num = (n: number, locale: IntelligenceRequest['locale']) =>
  new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(n);
const nextMonth = () => {
  const day = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  const [y, m] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m, 1)).toISOString().slice(0, 10);
};
const fromRow = (row: {
  id: string;
  prompt: string;
  answer: string;
  provider: string;
  createdAt: Date;
  blocks: unknown;
  simulationId: string | null;
  conversationId: string | null;
}): IntelligenceTurn =>
  intelligenceTurnSchema.parse({
    ...row,
    blocks: analysisBlocks(row.blocks),
    routing: storedRouting(row.blocks),
    createdAt: row.createdAt.toISOString(),
  });

const noInput = z.strictObject({});
const toolRegistry = [
  {
    name: 'assessRepaymentCapacity',
    description:
      'Use the signed-in account budget if available to assess cash flow. Do not send numbers or user IDs.',
    schema: noInput,
  },
  {
    name: 'searchLoanProducts',
    description:
      'Discover relevant publicly sourced Vietnamese offers based on the user request. Send no arguments.',
    schema: noInput,
  },
  {
    name: 'matchLoanProducts',
    description:
      'Ask Finora to rank published products with its deterministic affordability and data-quality policy. No user profile, scores or product details are sent to the model.',
    schema: noInput,
  },
  {
    name: 'simulateLoan',
    description:
      'Calculate installment and costs from assumptions explicitly stated by the user or a saved scenario. Never choose assumptions.',
    schema: noInput,
  },
  {
    name: 'compareLoanProducts',
    description:
      'Compare the stated standard terms or durations when comparable. Never claim approval or assume rates.',
    schema: noInput,
  },
  {
    name: 'analyzeFinancialStress',
    description: 'Quantify an explicitly stated income or expense stress scenario.',
    schema: noInput,
  },
  {
    name: 'projectFinancialTwin',
    description:
      'Select the deterministic full-term cash-flow and scenario comparison tool. All private budget values and loan terms remain on Finora; send no arguments.',
    schema: noInput,
  },
  {
    name: 'getSavedSimulations',
    description:
      'Refer to the attached owned simulation or its relevant authorized earlier scenario, if any; do not guess IDs.',
    schema: noInput,
  },
  {
    name: 'getUpcomingRepayments',
    description:
      'Read the signed-in user’s manually tracked repayment due totals. Never mark a payment.',
    schema: noInput,
  },
  {
    name: 'monitorRepayments',
    description:
      'Read the signed-in user’s due schedule and a separately confirmed preparation plan. Explain only server-calculated risks; never edit records or suggest borrowing.',
    schema: noInput,
  },
  {
    name: 'reviewAttachedDocument',
    description:
      'Review only the currently attached owned document on the Finora server. Never send its content or extracted fields to the model.',
    schema: noInput,
  },
] as const;
const declarations: IntelligenceProviderTool[] = toolRegistry.map(
  ({ name, description, schema }) => ({
    name,
    description,
    parameters: z.toJSONSchema(schema),
    strict: true,
  }),
);
type ToolName = (typeof toolRegistry)[number]['name'];
const active = new Set<string>();
const rate = new Map<string, { time: number; count: number }>();
function take(userId: string) {
  const now = Date.now();
  const curr = rate.get(userId);
  if (!curr || now - curr.time >= 60_000) {
    rate.delete(userId);
    if (rate.size >= 10_000) rate.delete(rate.keys().next().value as string);
    rate.set(userId, { time: now, count: 1 });
  } else if (curr.count >= env.FINORA_AI_REQUESTS_PER_MINUTE) {
    throw new HttpException('Intelligence request limit', 429);
  } else curr.count += 1;
}

const toolResultKinds: Record<ToolName, IntelligenceBlock['kind']> = {
  assessRepaymentCapacity: 'affordability',
  searchLoanProducts: 'offers',
  matchLoanProducts: 'matches',
  simulateLoan: 'scenario',
  compareLoanProducts: 'scenario',
  analyzeFinancialStress: 'scenario',
  projectFinancialTwin: 'digital_twin',
  getSavedSimulations: 'scenario',
  getUpcomingRepayments: 'repayment_monitor',
  monitorRepayments: 'repayment_monitor',
  reviewAttachedDocument: 'document_review',
};

function toolsForQuestion(prompt: string, route: string) {
  if (route === 'document') return ['reviewAttachedDocument'] as ToolName[];
  if (route !== 'consultation') return [];
  const question = normalizeVn(prompt);
  const requests: [ToolName, RegExp][] = [
    [
      'assessRepaymentCapacity',
      /\b(?:kha nang chi tra|kha nang tra no|co the vay|afford|repayment capacity)\b/u,
    ],
    [
      'searchLoanProducts',
      /\b(?:tim khoan vay|tra dieu kien|loan products?|search loans?|browse loans?)\b/u,
    ],
    [
      'matchLoanProducts',
      /\b(?:goi y|phu hop|xep hang|nen chon|so sanh khoan vay|recommend|match|suitable|best loan)\b/u,
    ],
    [
      'simulateLoan',
      /\b(?:tinh lich tra|mo phong tra|calculate (?:the |my )?repayment schedule)\b/u,
    ],
    ['compareLoanProducts', /\b(?:so sanh ky han|so sanh \d+|compare terms?|compare \d+)\b/u],
    [
      'analyzeFinancialStress',
      /\b(?:thu nhap giam|chi phi tang|income drops?|expenses increase)\b/u,
    ],
    ['getSavedSimulations', /\b(?:mo phong da luu|saved simulations?)\b/u],
    [
      'monitorRepayments',
      /\b(?:no den han|tra no sap toi|upcoming repayments?|upcoming payments|repayment shortfall)\b/u,
    ],
  ];
  const selected = requests.filter(([, pattern]) => pattern.test(question)).map(([name]) => name);
  if (wantsFinancialTwin(prompt, false)) selected.push('projectFinancialTwin');
  return selected;
}

async function classify(
  input: IntelligenceRequest,
  routing: IntelligenceRouting,
  route: 'consultation' | 'general',
  requiredTool: ToolName | undefined,
  requestSignal: AbortSignal,
  evaluate: () => Promise<{ blocks: IntelligenceBlock[]; paymentBudget?: PaymentBudget }>,
  dialogue?: ReturnType<typeof dialogueQuestion>,
) {
  const choice = routing.requestedProvider;
  if (!routing.consent || choice === 'mock') return null;
  const phase = providers[choice];
  if (!phase) {
    routing.fallbackReason = 'unconfigured';
    logger.warn(
      {
        requestId: input.requestId,
        requestedProvider: choice,
        answerSource: 'local_fallback',
        reason: 'unconfigured',
      },
      'intelligence provider unavailable',
    );
    return null;
  }
  const providerDeadline = AbortSignal.timeout(Math.max(1000, env.FINORA_AI_TIMEOUT_MS - 4000));
  const signal = AbortSignal.any([requestSignal, providerDeadline]);
  const start = Date.now();
  const selected = new Set<ToolName>();
  let toolResults = 0;
  let evaluated: Awaited<ReturnType<typeof evaluate>> | undefined;
  if (route === 'consultation') {
    evaluated = await evaluate();
    // Ranked matches are explained from the deterministic result only; an external
    // narrative would be discarded, so do not spend a provider call on it.
    if (evaluated.blocks.some(({ kind }) => kind === 'matches')) {
      routing.consent = false;
      return null;
    }
  }
  const prompt =
    (route === 'general' ? publicDialogueQuestion(dialogue) : undefined) ??
    providerContext(route, input.prompt, evaluated?.blocks ?? [], evaluated?.paymentBudget);
  if (prompt === null) return null;
  const facts = evidenceFromAnalysis(
    evaluated?.blocks ?? [],
    input.locale,
    evaluated?.paymentBudget,
  );
  const messages: IntelligenceProviderMessage[] = [
    {
      role: 'user',
      content:
        'Request type: ' +
        route +
        '\n' +
        prompt +
        (facts.length
          ? '\nIf quoting a number, copy a complete fact below verbatim on its own line. Explain the implications without inventing figures. Null means unknown.\n' +
            facts.map(({ text }) => text).join('\n')
          : ''),
    },
  ];
  const allowed = toolsForQuestion(input.prompt, route);
  const offeredTools = declarations.filter(({ name }) => allowed.some((tool) => tool === name));
  try {
    for (let i = 0; i <= env.FINORA_AI_MAX_ROUNDS; i++) {
      signal.throwIfAborted();
      const response = await phase.complete({
        instructions:
          assistantInstructions(input.locale) +
          (route === 'general'
            ? ' Explain only the stated topic. Use no numerical examples, lender offers, links, or assertions about the user.'
            : ''),
        messages,
        tools: offeredTools,
        requiredTool: i === 0 ? requiredTool : undefined,
        noToolCalls: i > 0,
        signal,
      });
      if (response.kind === 'text') {
        if (i === 0 && requiredTool) throw new IntelligenceProviderError('invalid_response');
        evaluated ??= await evaluate();
        const evidence = evidenceFromAnalysis(
          evaluated.blocks,
          input.locale,
          evaluated.paymentBudget,
        );
        const mode = route === 'general' ? 'education' : 'analysis';
        let narrative = validateNarrative(response.text, evidence, mode);
        // One bounded, grounded regeneration: the model may restate figures only by
        // copying a verified fact line. Other rejection reasons are never retried.
        let regenerated = false;
        if (!narrative.text && narrative.reason === 'unverified_amount') {
          regenerated = true;
          const retry = await phase.complete({
            instructions: assistantInstructions(input.locale),
            messages: [
              ...messages,
              { role: 'assistant', content: response.text },
              {
                role: 'user',
                content:
                  'Rewrite your previous answer with the same meaning. Write no digits, amounts or percentages yourself.' +
                  (evidence.length
                    ? ' To mention a figure, copy one complete fact line from the list verbatim on its own line.'
                    : ' Finora shows the figures separately.'),
              },
            ],
            tools: offeredTools,
            noToolCalls: offeredTools.length ? true : undefined,
            signal,
          });
          if (retry.kind === 'text') narrative = validateNarrative(retry.text, evidence, mode);
        }
        if (!narrative.text) {
          routing.fallbackReason = 'invalid_response';
          logger.warn(
            {
              requestId: input.requestId,
              attemptedProvider: phase.id,
              model: routing.model,
              answerSource: 'local_fallback',
              reason: narrative.reason,
              ms: Date.now() - start,
              toolSelections: selected.size,
              toolResults,
              regenerated,
            },
            'intelligence provider response rejected',
          );
          return null;
        }
        routing.effectiveProvider = phase.id;
        logger.info(
          {
            requestId: input.requestId,
            provider: phase.id,
            model: routing.model,
            answerSource: phase.id,
            ms: Date.now() - start,
            toolSelections: selected.size,
            toolResults,
            regenerated,
          },
          'intelligence provider',
        );
        return narrative.text;
      }
      if (i > 0 || i === env.FINORA_AI_MAX_ROUNDS)
        throw new IntelligenceProviderError('incomplete');
      if (i === 0 && requiredTool && !response.calls.some(({ name }) => name === requiredTool))
        throw new IntelligenceProviderError('invalid_response');
      for (const call of response.calls) {
        const spec = toolRegistry.find(({ name }) => name === call.name);
        if (
          !spec ||
          !offeredTools.some(({ name }) => name === spec.name) ||
          selected.has(spec.name) ||
          !spec.schema.safeParse(call.arguments).success
        )
          throw new IntelligenceProviderError('invalid_response');
        selected.add(spec.name);
      }
      evaluated ??= await evaluate();
      messages.push({
        role: 'assistant',
        calls: response.calls,
        anthropicContent: response.anthropicContent,
      });
      for (const call of response.calls) {
        const kind = toolResultKinds[call.name as ToolName];
        const count = evaluated.blocks.filter((block) => block.kind === kind).length;
        const produced = call.name === 'compareLoanProducts' ? count >= 2 : count > 0;
        if (produced) toolResults++;
        messages.push({
          role: 'tool',
          callId: call.id,
          content: produced
            ? 'The verified result is shown in Finora.'
            : 'No result was produced for this selection.',
        });
      }
    }
    throw new IntelligenceProviderError('incomplete');
  } catch (error) {
    requestSignal.throwIfAborted();
    const category = error instanceof IntelligenceProviderError ? error.code : 'provider';
    routing.fallbackReason =
      providerDeadline.aborted || category === 'timeout'
        ? 'timeout'
        : category === 'invalid_response' || category === 'incomplete' || category === 'refused'
          ? 'invalid_response'
          : 'provider_error';
    logger.warn(
      {
        requestId: input.requestId,
        provider: phase.id,
        model: routing.model,
        answerSource: 'local_fallback',
        ms: Date.now() - start,
        category,
        httpStatus: error instanceof IntelligenceProviderError ? error.status : undefined,
        toolSelections: selected.size,
        toolResults,
      },
      'intelligence provider fallback',
    );
    return null;
  }
}
function rateLabel(p: PublicLoanProduct, locale: IntelligenceRequest['locale']) {
  const r = p.rate;
  if (!r) return null;
  const bounds =
    r.min !== null && r.max !== null
      ? num(r.min, locale) + '–' + num(r.max, locale)
      : r.advertised !== null
        ? num(r.advertised, locale)
        : r.min !== null
          ? (locale === 'vi-VN' ? 'từ ' : 'from ') + num(r.min, locale)
          : (locale === 'vi-VN' ? 'đến ' : 'up to ') + num(r.max ?? 0, locale);
  return (
    bounds + '% / ' + (locale === 'vi-VN' ? (r.period === 'month' ? 'tháng' : 'năm') : r.period)
  );
}
function offers(intent: Intent, locale: IntelligenceRequest['locale']): IntelligenceBlock {
  const category =
    intent.purpose === 'vehicle'
      ? intent.vehicleRepair
        ? 'personal'
        : 'auto'
      : intent.purpose === 'home' || intent.purpose === 'education' || intent.purpose === 'personal'
        ? intent.purpose
        : undefined;
  const filters: PublicLoanSearch = {
    ...(category ? { category } : {}),
    ...(intent.principal ? { amount: intent.principal } : {}),
    ...(intent.months ? { months: intent.months } : {}),
    limit: 5,
  };
  return {
    kind: 'offers',
    items: searchPublicLoans(filters).map((p) => ({
      id: p.id,
      institution: p.institution,
      name: locale === 'vi-VN' ? p.name : p.nameEn,
      amountMin: p.amountMin,
      amountMax: p.amountMax,
      monthsMin: p.monthsMin,
      monthsMax: p.monthsMax,
      rateLabel: rateLabel(p, locale),
      sourceUrl: p.sources[0]?.url ?? null,
    })),
  };
}
async function resultFor(
  input: IntelligenceRequest,
  userId: string,
  owned: { id: string; input: unknown } | null,
  document: { id: string; mode: string; extraction: unknown } | null,
  signal: AbortSignal,
  progress: (stage: 'provider' | 'profile' | 'catalog' | 'calculation') => void,
) {
  const scope = { userId, conversationId: input.conversationId ?? null };
  const orderBy = [{ createdAt: 'desc' as const }, { id: 'desc' as const }];
  progress('profile');
  const [rawProfile, rows] = await Promise.all([
    db.financialProfile.findUnique({ where: { userId } }),
    db.intelligenceTurn.findMany({
      where: { ...scope, simulationId: input.simulationId ?? null },
      orderBy,
      take: 50,
      select: { blocks: true, prompt: true, answer: true, simulationId: true },
    }),
  ]);
  const history = rows.map((row) => ({ ...row, ...storedTurnMemory(row.blocks) }));
  const requestedProvider = providerForRequest(input);
  const routing: IntelligenceRouting = {
    requestedProvider,
    effectiveProvider: 'mock',
    model: models[requestedProvider],
    consent: requestedProvider !== 'mock',
    fallbackReason: null,
  };
  const knownProfile = rawProfile
    ? {
        income: Number(rawProfile.income),
        expenses: Number(rawProfile.expenses),
        debt: Number(rawProfile.debt),
      }
    : null;
  const previous = latestContext(history, input.simulationId);
  const reply = document ? undefined : resolvePendingReply(input.prompt, history[0]);
  const localInput = reply?.kind === 'resolved' ? { ...input, prompt: reply.prompt } : input;
  const current = interpret(localInput.prompt);
  if (!document && isGreeting(input.prompt))
    return {
      provider: 'mock' as const,
      routing: { ...routing, consent: false },
      answer: dialogueAnswer({ kind: 'greeting' }, {}, input.locale),
      blocks: [] as IntelligenceBlock[],
      context: previous,
      answerSource: 'local' as const,
    };
  if (current.blocked)
    return {
      provider: 'mock' as const,
      routing: { ...routing, consent: false },
      answer:
        input.locale === 'vi-VN'
          ? 'Mình có thể giúp bạn ước tính và hiểu điều kiện vay. Finora chỉ dùng dữ liệu của tài khoản được cấp quyền và không cam kết kết quả xét duyệt.'
          : 'I can help estimate and explain loan terms. Finora only uses authorized account data and cannot guarantee approval.',
      blocks: [
        {
          kind: 'notice' as const,
          message:
            input.locale === 'vi-VN'
              ? 'Dữ liệu được giới hạn trong tài khoản của bạn. Các thay đổi cần bạn xác nhận.'
              : 'Data access is limited to your account. Changes require your confirmation.',
        },
      ],
      context: previous,
      answerSource: 'local' as const,
    };
  const savedExplanation = document
    ? undefined
    : explainAttachedSimulation(owned, input.prompt, input.locale);
  if (savedExplanation) {
    progress('calculation');
    return {
      ...savedExplanation,
      provider: 'mock' as const,
      routing: { ...routing, consent: false },
      context: previous,
      answerSource: 'local' as const,
    };
  }
  if (reply?.kind === 'ambiguous') {
    const vi = input.locale === 'vi-VN';
    const choices = reply.fields.map((field) => conversationFieldLabels[field][vi ? 0 : 1]);
    const answer = vi
      ? 'Số tiền này là ' + choices.join(' hay ') + '?'
      : 'Does this amount refer to ' + choices.join(' or ') + '?';
    return {
      provider: 'mock' as const,
      routing: { ...routing, consent: false },
      answer,
      blocks: [{ kind: 'missing' as const, fields: reply.fields, message: answer }],
      context: previous,
      answerSource: 'local' as const,
    };
  }
  const summary = !document && asksForSummary(input.prompt);
  const question = document || summary ? undefined : dialogueQuestion(input.prompt, history);
  const recall =
    document || summary || (question && (question.kind !== 'education' || question.concept))
      ? undefined
      : recallQuestion(input.prompt);
  const dialogue = recall ? undefined : question;
  const snapshot = owned ? loanSchema.safeParse(owned.input) : undefined;
  const attached = snapshot?.success ? snapshot.data : undefined;
  const continued = continueIntent(
    current,
    localInput.prompt,
    history,
    attached,
    input.simulationId,
  );
  const spendingQuestion = dialogue?.kind === 'education' && dialogue.concept === 'spending';
  const statedMonthlySpending =
    current.expenses !== undefined &&
    /\b(?:moi thang|hang thang|monthly|per month)\b|\/thang\b/u.test(normalizeVn(input.prompt));
  const dialogueContext =
    spendingQuestion && statedMonthlySpending && !current.inputIssues?.length
      ? (captureContext(continued.intent) ?? previous)
      : previous;
  const route = recall
    ? 'recall'
    : summary
      ? 'summary'
      : document
        ? 'document'
        : dialogue
          ? dialogue.kind === 'education'
            ? 'general'
            : 'dialogue'
          : reply?.kind === 'resolved' ||
              owned ||
              current.isBorrowing ||
              continued.scoped ||
              needsExternalTools(current, input.prompt)
            ? 'consultation'
            : 'general';
  const requiresSchedule =
    route === 'consultation' &&
    /\b(?:tinh lich tra|calculate (?:the |my )?repayment schedule)\b/u.test(
      normalizeVn(input.prompt),
    ) &&
    scenarioInput(continued.intent, undefined, continued.firstDue ?? nextMonth()).success;

  // A recall reads the previous state. Its wording may quote a correction, so
  // never parse it back into the profile or run an affordability workflow.
  const evaluate = () =>
    recall
      ? Promise.resolve({
          answer: recallAnswer(
            recall,
            previous ?? attached ?? {},
            knownProfile,
            history,
            input.locale,
          ),
          blocks: [] as IntelligenceBlock[],
          context: previous,
        })
      : route === 'dialogue' || route === 'general'
        ? Promise.resolve({
            answer: dialogue
              ? dialogueAnswer(dialogue, previous ?? attached ?? {}, input.locale)
              : localGeneralFallback(input.prompt, input.locale),
            blocks: [] as IntelligenceBlock[],
            context: dialogueContext,
          })
        : renderAnalysis(
            localInput,
            userId,
            owned,
            document,
            current,
            continued,
            attached,
            knownProfile,
            history,
            summary,
            progress,
          );
  let pending: ReturnType<typeof evaluate> | undefined;
  const evaluateOnce = () => (pending ??= evaluate());
  const mayCallProvider = routing.consent && (route === 'consultation' || route === 'general');
  routing.consent = mayCallProvider;
  if (mayCallProvider) progress('provider');
  const narrative = mayCallProvider
    ? await classify(
        input,
        routing,
        route,
        requiresSchedule ? 'simulateLoan' : undefined,
        signal,
        evaluateOnce,
        dialogue,
      )
    : null;
  const result = await evaluateOnce();
  const spending =
    spendingQuestion && (current.expenses === undefined || statedMonthlySpending)
      ? dialogueContext?.expenses
      : undefined;
  const estimated = dialogueContext?.amountStatus?.expenses === 'approximate';
  const spendingContext =
    spending === undefined
      ? ''
      : input.locale === 'vi-VN'
        ? 'Về mức chi ' +
          (estimated ? 'khoảng ' : '') +
          num(spending, input.locale) +
          ' ₫/tháng bạn nêu: '
        : 'For the monthly spending you mentioned (' +
          (estimated ? 'about ' : '') +
          num(spending, input.locale) +
          ' VND): ';
  const supplementsAnalysis =
    route === 'consultation' && !result.blocks.some(({ kind }) => kind === 'matches');
  const usesNarrative = Boolean(narrative && (route === 'general' || supplementsAnalysis));
  // The label describes the text actually shown, never only the attempted provider.
  if (!usesNarrative) routing.effectiveProvider = 'mock';
  return {
    ...result,
    routing,
    provider: routing.fallbackReason ? ('fallback' as const) : routing.effectiveProvider,
    answerSource: usesNarrative
      ? routing.effectiveProvider
      : routing.fallbackReason
        ? ('local_fallback' as const)
        : ('local' as const),
    // Deterministic acknowledgment and figures first, then Claude's explanation.
    answer:
      route === 'general'
        ? spendingContext + (narrative ?? result.answer)
        : narrative && supplementsAnalysis
          ? result.answer + '\n\n' + narrative
          : result.answer,
    context: carryConversationBudget(result.context, previous),
    memory: {
      ...(dialogue?.kind === 'education' && dialogue.concept ? { topic: dialogue.concept } : {}),
      ...(reply?.kind === 'resolved' ? { interpretedReply: reply.prompt } : {}),
    },
  };
}

/** Explains a deterministic match result without inventing products or terms. */
export function matchingAnswer(
  result: LoanMatchResult,
  prompt: string,
  budget: number | undefined,
  say: (vi: string, en: string) => string,
  money: (value: number) => string,
) {
  const requested = Number(
    /\b([1-9])\s*(?:khoan vay|goi vay|san pham|loans?|products?|options?)\b/u.exec(
      normalizeVn(prompt),
    )?.[1] ?? 0,
  );
  const suitable = result.ranked.filter((entry) => entry.suitability === 'suitable');
  const budgetText =
    budget === undefined
      ? ''
      : say(
          ` Mức trả mỗi tháng được giới hạn ở ${money(budget)}.`,
          ` Monthly payments are capped at ${money(budget)}.`,
        );
  if (!suitable.length) {
    const count = (reason: string) =>
      result.ranked.filter((entry) => entry.reasons.some((r) => r === reason)).length;
    const total = result.ranked.length;
    const causes = [
      count('rate_unknown')
        ? say(
            `${count('rate_unknown')}/${total} sản phẩm chưa công bố một mức lãi cố định để tính kỳ trả`,
            `${count('rate_unknown')}/${total} products publish no single fixed rate to calculate payments`,
          )
        : null,
      count('purpose_outside')
        ? say(
            `${count('purpose_outside')} sản phẩm không dành cho mục đích này`,
            `${count('purpose_outside')} products do not cover this purpose`,
          )
        : null,
      count('budget_exceeded')
        ? say(
            `${count('budget_exceeded')} sản phẩm có kỳ trả vượt ngân sách`,
            `${count('budget_exceeded')} products exceed the payment budget`,
          )
        : null,
      count('fees_unknown') || count('insurance_unknown')
        ? say('phí hoặc bảo hiểm chưa được công bố', 'fees or insurance are undisclosed')
        : null,
    ].filter(Boolean);
    return (
      say(
        'Chưa có khoản vay nào đủ dữ liệu và điều kiện để mình xác nhận là phù hợp',
        'No loan has enough verified terms and conditions for me to confirm it as suitable',
      ) +
      (causes.length ? ': ' + causes.join('; ') + '.' : '.') +
      budgetText +
      say(
        ' Mình không tự điền lãi suất hay phí để đủ số lượng bạn yêu cầu. Bảng bên dưới nêu thông tin còn thiếu của từng ứng viên; hãy hỏi bên cho vay các điều khoản đó.',
        ' I do not fill in rates or fees to reach the number you asked for. The table lists what is missing for each candidate; ask lenders for those terms.',
      )
    );
  }
  const shown = requested ? suitable.slice(0, requested) : suitable;
  const shortfall =
    requested > suitable.length
      ? say(
          ` Bạn hỏi ${requested} khoản vay nhưng chỉ ${suitable.length} sản phẩm đáp ứng các ràng buộc, nên mình chỉ đưa ra ${suitable.length}.`,
          ` You asked for ${requested}, but only ${suitable.length} meet the constraints, so I list ${suitable.length}.`,
        )
      : '';
  return (
    say(
      `Mình xếp hạng ${shown.length} khoản vay phù hợp theo ngân sách, tổng chi phí, sức chịu đựng tài chính, kỳ hạn và mức đầy đủ thông tin.`,
      `I ranked ${shown.length} suitable loans by affordability, total cost, resilience, term and information quality.`,
    ) +
    budgetText +
    shortfall +
    say(' Đây không phải kết quả xét duyệt.', ' This is not a lending decision.')
  );
}

async function renderAnalysis(
  input: IntelligenceRequest,
  userId: string,
  owned: { id: string; input: unknown } | null,
  document: { id: string; mode: string; extraction: unknown } | null,
  current: Intent,
  { intent, continues, scoped, firstDue }: ReturnType<typeof continueIntent>,
  attached: z.infer<typeof loanSchema> | undefined,
  knownProfile: z.infer<typeof profileSchema> | null,
  history: PreviousTurn[],
  isSummaryRequest: boolean,
  progress: (stage: 'provider' | 'profile' | 'catalog' | 'calculation') => void,
) {
  const vi = input.locale === 'vi-VN';
  const say = (viText: string, en: string) => (vi ? viText : en);
  const wantsProfileUpdate =
    /\b(?:cap nhat|luu)\s+(?:ho so|ngan sach)|\b(?:update|save)\s+(?:my |the )?(?:financial )?profile\b/u.test(
      normalizeVn(input.prompt),
    );
  const invalid = current.inputIssues ?? [];
  const out: IntelligenceBlock[] = [];
  const question = normalizeVn(input.prompt);
  const correctingBudget =
    current.principal === undefined &&
    (current.income !== undefined ||
      current.expenses !== undefined ||
      current.debt !== undefined) &&
    /\b(?:doi|sua|cap nhat|change|correct|update|changed to)\b/u.test(question);
  const notice = (message: string) => out.push({ kind: 'notice', message });
  let stressAnswer: string | undefined;
  if (document) {
    const fields =
      document.extraction &&
      typeof document.extraction === 'object' &&
      'fields' in document.extraction &&
      document.extraction.fields &&
      typeof document.extraction.fields === 'object'
        ? (document.extraction.fields as Record<string, unknown>)
        : {};
    const foundCount = documentFieldNames.filter((key) => {
      const field = fields[key];
      return field && typeof field === 'object' && 'state' in field && field.state === 'found';
    }).length;
    const riskKinds =
      document.extraction &&
      typeof document.extraction === 'object' &&
      'risks' in document.extraction &&
      Array.isArray(document.extraction.risks)
        ? [
            ...new Set(
              document.extraction.risks.flatMap((risk) =>
                risk && typeof risk === 'object' && 'kind' in risk && typeof risk.kind === 'string'
                  ? [risk.kind]
                  : [],
              ),
            ),
          ].slice(0, 25)
        : [];
    out.push({
      kind: 'document_review',
      documentId: document.id,
      mode: z.enum(['pdf-text', 'pdf-ocr', 'local-ocr', 'manual']).parse(document.mode),
      foundCount,
      unresolvedCount: documentFieldNames.length - foundCount,
      riskKinds: z
        .array(
          z.enum([
            'mandatory_fee',
            'insurance_deduction',
            'nominal_effective_gap',
            'ambiguous_interest',
            'early_repayment_penalty',
            'late_payment_obligation',
            'missing_term',
            'conflicting_term',
            'non_monthly_frequency',
          ]),
        )
        .parse(riskKinds),
    });
    notice(
      say(
        'Mở bản rà soát để đối chiếu điều khoản với tài liệu gốc. Fin chỉ dùng thông tin bạn xác nhận để tính lịch trả nợ.',
        'Open the review to check the terms against the original. Fin uses only the terms you confirm to calculate the repayment schedule.',
      ),
    );
  }
  if (current.aprOnly)
    notice(
      say(
        'APR không mặc định là lãi danh nghĩa để lập lịch. Hãy nhập lãi danh nghĩa năm (hoặc tháng) được công bố riêng.',
        'APR is not automatically the nominal rate used for an installment schedule. Provide the separately stated nominal annual or monthly rate.',
      ),
    );
  if (wantsProfileUpdate) {
    const candidate = profileSchema.safeParse({
      income: current.income ?? knownProfile?.income,
      expenses: current.expenses ?? knownProfile?.expenses,
      debt: current.debt ?? knownProfile?.debt,
    });
    if (candidate.success) {
      out.push({ kind: 'profile_update', ...candidate.data });
      notice(
        say(
          'Hồ sơ tài chính chưa thay đổi. Hãy kiểm tra các giá trị bên dưới rồi xác nhận cập nhật.',
          'Your financial profile has not changed. Review the values below and confirm the update.',
        ),
      );
    } else {
      const missing = (['income', 'expenses', 'debt'] as const).filter(
        (key) => current[key] === undefined && knownProfile?.[key] === undefined,
      );
      if (missing.length)
        out.push({
          kind: 'missing',
          fields: missing,
          message:
            say('Để cập nhật hồ sơ, mình còn cần: ', 'To update your profile, I still need: ') +
            missing.join(', ') +
            '.',
        });
    }
  }
  const profile = buildProfile(intent, knownProfile);
  if (intent.income === 0)
    notice(
      say(
        'Bạn đã nêu thu nhập bằng 0. Mình giữ đúng giá trị này; hiện không thể tính tỷ lệ nợ trên thu nhập hoặc mức trả nợ vừa sức.',
        'You reported zero income. I kept that value; a debt-to-income ratio or affordable payment cannot be calculated from it.',
      ),
    );
  const shouldAssess =
    intent.isBorrowing ||
    !!owned ||
    scoped ||
    intent.income !== undefined ||
    intent.debt !== undefined ||
    intent.expenses !== undefined ||
    intent.incomeCut !== undefined ||
    intent.extraExpense !== undefined ||
    intent.expenseRisePercent !== undefined ||
    invalid.length > 0 ||
    isSummaryRequest ||
    /\b(?:kha nang chi tra|kha nang tra no|affordability|afford|repayment capacity)\b/u.test(
      normalizeVn(input.prompt),
    );
  if (shouldAssess && profile.profile)
    out.push(
      toAffordability(profile.profile, profile.basis, intent.savings, intent.preferredPayment),
    );
  let paymentBudget: PaymentBudget | undefined;
  if (!invalid.length && profile.profile && intent.knownPayment !== undefined) {
    const p = profile.profile;
    const before = p.income - p.expenses - p.debt;
    const stress = stressBudget(p, intent);
    paymentBudget = {
      monthlyPayment: intent.knownPayment,
      remainingCash: before - intent.knownPayment,
      stressRemainingCash: stress ? stress.cashFlow - intent.knownPayment : null,
      incomeReductionPercent: intent.incomeCut ?? null,
    };
    const after = num(
      paymentBudget.stressRemainingCash ?? paymentBudget.remainingCash,
      input.locale,
    );
    const assumed = profileSchema.safeParse({
      ...p,
      debt: p.debt + intent.knownPayment,
    });
    const assumedDti = assumed.success
      ? financialTools.analyzeFinancialProfile(assumed.data).debtToIncome
      : null;
    notice(
      say(
        'Dòng tiền trước khoản trả mới là ' +
          num(before, input.locale) +
          ' ₫. Sau khoản trả mới và các thay đổi đã nêu, còn ' +
          after +
          ' ₫/tháng.' +
          (assumedDti === null
            ? ''
            : ` Nếu kỳ trả giả định thực sự là ${num(intent.knownPayment, input.locale)} ₫/tháng, tỷ lệ nợ trên thu nhập sẽ là ${num(assumedDti, input.locale)}%.`),
        'Cash flow before the new payment is ' +
          num(before, input.locale) +
          ' VND. After the new payment and stated changes, ' +
          after +
          ' VND per month remains.' +
          (assumedDti === null
            ? ''
            : ` If the assumed payment is actually ${num(intent.knownPayment, input.locale)} VND per month, debt to income would be ${num(assumedDti, input.locale)}%.`),
      ),
    );
  }
  const requestedCatalog =
    /\b(?:tim khoan vay|tra dieu kien|xem san pham vay|loan products?|search loans?|browse loans?)\b/u.test(
      normalizeVn(input.prompt),
    );
  if (
    !wantsProfileUpdate &&
    (requestedCatalog || (!continues && current.principal !== undefined && profile.profile))
  ) {
    progress('catalog');
    out.push(offers(intent, input.locale));
    notice(
      say(
        'Khoản vay công bố chỉ để tham khảo. Lãi quảng cáo không phải báo giá cá nhân, thông tin thiếu chưa được xác minh và không dùng để xếp hạng tổng chi phí.',
        'Public terms are reference only. Advertised rates are not personalized quotes, and unknowns cannot be used to rank total cost.',
      ),
    );
  }
  const wantsMatching =
    /\b(?:goi y|phu hop|xep hang|nen chon|so sanh khoan vay|recommend|match|suitable|best loan)\b/u.test(
      normalizeVn(input.prompt),
    );
  if (
    !wantsProfileUpdate &&
    wantsMatching &&
    intent.principal !== undefined &&
    intent.months !== undefined &&
    profile.profile !== null
  ) {
    // A repair is consumer spending, not a vehicle purchase financed by an auto loan.
    const category =
      intent.purpose === 'vehicle'
        ? intent.vehicleRepair
          ? 'personal'
          : 'auto'
        : intent.purpose === 'personal' ||
            intent.purpose === 'home' ||
            intent.purpose === 'education'
          ? intent.purpose
          : undefined;
    const matchRequest = loanMatchRequestSchema.safeParse({
      amount: intent.principal,
      months: intent.months,
      category,
      savings: intent.savings,
      reserveMonths: intent.reserveMonths,
      maxMonthlyPayment: intent.preferredPayment,
      incomeStressPercent:
        intent.incomeCut !== undefined && intent.incomeCut <= 80 ? intent.incomeCut : undefined,
    });
    if (matchRequest.success) {
      progress('catalog');
      const matches = matchPublicLoans(matchRequest.data, profile.profile);
      out.push({ kind: 'matches', result: matches });
      if (matches.outcome === 'no_suitable_loan')
        notice(
          say(
            'Chưa có sản phẩm đủ dữ liệu và điều kiện để xác nhận phù hợp. Hãy xem các lý do và hỏi tổ chức cho vay về điều khoản còn thiếu.',
            'No product has enough verified terms and conditions to confirm suitability. Review the reasons and ask lenders about missing terms.',
          ),
        );
    }
  }
  if (
    /ky (thanh toan|tra no) sap toi|no den han|khoan (thanh toan|tra no) sap toi|upcoming repayments|upcoming payments|chuan bi.*tra no|thieu tien.*tra|prepare.*payment|repayment shortfall/i.test(
      normalizeVn(input.prompt),
    )
  ) {
    const tracked = await getUpcomingRepayments(userId);
    const focus = tracked.overdue[0] ?? tracked.upcoming[0];
    let savedPlan: SavedPreparationSummary | null = null;
    if (focus) {
      const row = await db.trackedRepayment.findFirst({
        where: { id: focus.loanId, userId },
        select: { preparation: true },
      });
      const stored = row?.preparation as {
        period?: number;
        summary?: { additionalNeeded?: number; firstShortfall?: string | null };
        updatedAt?: string;
      } | null;
      if (
        stored?.period === focus.period &&
        Number.isSafeInteger(stored.summary?.additionalNeeded) &&
        typeof stored.updatedAt === 'string'
      )
        savedPlan = {
          loanId: focus.loanId,
          period: focus.period,
          additionalNeeded: stored.summary!.additionalNeeded!,
          firstShortfall: stored.summary?.firstShortfall ?? null,
          asOf: stored.updatedAt.slice(0, 10),
        };
    }
    out.push({ kind: 'repayment_monitor', ...repaymentMonitor(tracked, savedPlan) });
    notice(
      tracked.upcoming.length
        ? say(
            `Đến ${tracked.through}: ${tracked.upcoming.length} kỳ bạn tự theo dõi, tổng ${num(tracked.upcomingTotal, input.locale)} ₫. Finora không xác nhận thanh toán thay bạn.`,
            `Through ${tracked.through}: ${tracked.upcoming.length} manually tracked payments totaling ${num(tracked.upcomingTotal, input.locale)} VND. Finora does not confirm payments for you.`,
          )
        : say(
            'Chưa có kỳ đến hạn trong 30 ngày tới ở sổ theo dõi cá nhân.',
            'There are no manually tracked payments due in the next 30 days.',
          ),
    );
  }
  const next = nextMonth();
  const first = invalid.length ? undefined : scenarioInput(intent, undefined, firstDue ?? next);
  const wantsTwin = wantsFinancialTwin(input.prompt, false);
  if (wantsTwin && !wantsProfileUpdate && !invalid.length) {
    const twin = financialTwinFromIntent({
      prompt: input.prompt,
      intent,
      profile: profile.profile,
      loan: first?.success ? first.data : attached,
      simulationId: owned?.id ?? null,
      history,
    });
    if (twin.block) {
      progress('calculation');
      out.push(twin.block);
      if (twin.block.stressed.firstCashShortfall !== null)
        notice(
          say(
            `Kịch bản này bắt đầu âm dòng tiền ở kỳ ${twin.block.stressed.firstCashShortfall}; đây không phải dự báo chắc chắn hay kết quả xét duyệt.`,
            `This scenario first has negative cash flow in month ${twin.block.stressed.firstCashShortfall}; it is not a guaranteed forecast or lending decision.`,
          ),
        );
      if (twin.block.stressed.hypotheticalEarlyRepayment)
        notice(
          say(
            'Trả trước hạn và lịch tính lại chỉ là giả định; phí và chính sách bên cho vay chưa được xác minh.',
            'Early repayment and the revised schedule are hypothetical; lender fees and policy are unverified.',
          ),
        );
      if (twin.notes.length)
        notice(
          say(
            'Vì chưa nêu thời lượng, mức giảm thu nhập được giả định kéo dài đến hết kỳ hạn.',
            'No duration was given, so the income reduction is assumed through the remaining term.',
          ),
        );
    } else if (twin.missing.length)
      out.push({
        kind: 'missing',
        fields: twin.missing.slice(0, 9),
        message: say(
          `Để dự phóng theo tháng, mình còn cần: ${twin.missing.join(', ')}. Hãy nhập 0 nếu giá trị thật sự bằng 0.`,
          `For a monthly projection, I still need: ${twin.missing.join(', ')}. Enter 0 only when it is truly zero.`,
        ),
      });
  }
  const scenarioBlocks: Extract<IntelligenceBlock, { kind: 'scenario' }>[] = [];
  if (first?.success && !intent.early) {
    progress('calculation');
    if (intent.monthlyQuoted)
      notice(
        say(
          'Lãi suất tháng bạn nhập được nhân 12 thành lãi danh nghĩa năm. Đây không phải APR thực tế đã gồm phí.',
          'Your monthly input was multiplied by 12 as a nominal annual rate, not an all-in APR.',
        ),
      );
    const same =
      attached &&
      (['principal', 'annualRate', 'months', 'method', 'fee', 'firstDue'] as const).every(
        (key) => first.data[key] === attached[key],
      );
    const firstResult = financialTools.simulateRepaymentScenario(first.data);
    const preferenceGap = repaymentPreferenceGap(firstResult, intent.preferredPayment);
    if (preferenceGap !== null && preferenceGap > 0)
      notice(
        say(
          `Kỳ trả cao nhất vượt mức bạn muốn trả mỗi tháng ${num(preferenceGap, input.locale)} ₫. Đây là phép so sánh với lịch tính, không phải hạn mức được duyệt.`,
          `The highest installment exceeds your preferred monthly payment by ${num(preferenceGap, input.locale)} VND. This compares the calculated schedule, not loan eligibility.`,
        ),
      );
    scenarioBlocks.push(
      toScenario(first.data, firstResult, intent, profile.profile, same ? owned?.id : undefined),
    );
    if (!firstDue)
      notice(
        say(
          'Ngày kỳ đầu giả định là đầu tháng sau. Lịch minh họa không thay thế điều khoản của bên cho vay.',
          'First payment is assumed on the first day of next month. The illustration is not a lender’s contract.',
        ),
      );
    if (intent.secondMonths && intent.secondMonths !== first.data.months) {
      const alt = { ...first.data, months: intent.secondMonths };
      const cmp = financialTools.compareLoanOptions(first.data, alt);
      scenarioBlocks.push(toScenario(alt, cmp.right, intent, profile.profile));
      const [left, right] = scenarioBlocks;
      const burdenDifference = left.peakPayment - right.peakPayment;
      if (burdenDifference !== 0) {
        const easier = burdenDifference < 0 ? left.months : right.months;
        const difference = num(Math.abs(burdenDifference), input.locale);
        notice(
          say(
            `Kỳ trả cao nhất của phương án ${easier} tháng thấp hơn ${difference} ₫. Kỳ trả thấp hơn không đồng nghĩa tổng chi phí thấp hơn.`,
            `The ${easier}-month plan’s highest installment is ${difference} VND lower. A lower installment does not imply a lower total cost.`,
          ),
        );
      }
      if (cmp.totalDifference !== null && cmp.totalDifference !== 0) {
        const lowerTerm = cmp.totalDifference < 0 ? first.data.months : alt.months;
        const difference = num(Math.abs(cmp.totalDifference), input.locale);
        notice(
          say(
            `Theo đúng giả định này, phương án ${lowerTerm} tháng thấp hơn ${difference} ₫ về tổng tiền gồm phí.`,
            `Under these same assumptions, the ${lowerTerm}-month scenario costs ${difference} VND less including fees.`,
          ),
        );
      }

      notice(
        say(
          'Hai phương án giữ cùng số tiền, lãi, cách tính và phí giả định. Kỳ hạn khác nhau; nếu phí chưa biết, không xếp hạng tổng gồm phí.',
          'The scenarios use the same amount, rate, method and assumed fees. Terms differ; unknown fees prevent a full-cost ranking.',
        ),
      );
    }
    out.push(...scenarioBlocks);
    if (
      scenarioBlocks.some(
        ({ peakPayment, planningCapacity }) =>
          planningCapacity !== undefined && peakPayment > planningCapacity,
      )
    )
      notice(
        say(
          'Có kỳ vượt khả năng trả thêm ước tính. Hãy thử giảm số tiền vay hoặc kiểm tra lại ngân sách trước khi quyết định.',
          'At least one payment exceeds estimated capacity. Try a smaller amount or reassess the budget before borrowing.',
        ),
      );
    if (scenarioBlocks.some((block) => (block.stressRemainingCash ?? 0) < 0))
      notice(
        say(
          'Trong kịch bản thay đổi này có phương án bị âm dòng tiền. Dòng tiền còn lại được tính sau kỳ trả cao nhất; kết quả không phải mức duyệt vay.',
          'At least one scenario has negative cash flow under the stated changes. The remaining cash uses the highest payment and is not an approval limit.',
        ),
      );
  }
  if (
    !scenarioBlocks.length &&
    !invalid.length &&
    profile.profile &&
    intent.knownPayment === undefined &&
    (intent.incomeCut !== undefined ||
      intent.extraExpense !== undefined ||
      intent.expenseRisePercent !== undefined)
  ) {
    const { income, expenses, debt } = profile.profile;
    const before = income - expenses - debt;
    const stress = stressBudget(profile.profile, intent);
    const left = stress?.cashFlow ?? before;
    const n = (value: number) => num(value, input.locale);
    const changes = [
      intent.incomeCut !== undefined
        ? say(
            `thu nhập giảm ${n(intent.incomeCut)}% (còn ${n(income - (stress?.basis.monthlyIncomeLoss ?? 0))} ₫/tháng)`,
            `income falls ${n(intent.incomeCut)}% (to ${n(income - (stress?.basis.monthlyIncomeLoss ?? 0))} VND/month)`,
          )
        : null,
      stress?.basis.monthlyExpenseIncrease
        ? say(
            `chi phí tăng ${n(stress.basis.monthlyExpenseIncrease)} ₫/tháng`,
            `expenses rise by ${n(stress.basis.monthlyExpenseIncrease)} VND/month`,
          )
        : null,
    ].filter(Boolean);
    const withBudget =
      intent.preferredPayment !== undefined
        ? left - intent.preferredPayment < 0
          ? say(
              ` Nếu trả thêm ${n(intent.preferredPayment)} ₫/tháng (mức tối đa bạn đặt), mỗi tháng thiếu ${n(intent.preferredPayment - left)} ₫.`,
              ` Paying ${n(intent.preferredPayment)} VND/month (your maximum) would leave a monthly shortfall of ${n(intent.preferredPayment - left)} VND.`,
            )
          : say(
              ` Nếu trả thêm ${n(intent.preferredPayment)} ₫/tháng (mức tối đa bạn đặt), còn ${n(left - intent.preferredPayment)} ₫/tháng.`,
              ` Paying ${n(intent.preferredPayment)} VND/month (your maximum) would leave ${n(left - intent.preferredPayment)} VND/month.`,
            )
        : '';
    stressAnswer =
      say('Giả định ', 'Assuming ') +
      changes.join(say(' và ', ' and ')) +
      say(
        `: dòng tiền trước khoản vay mới giảm từ ${n(before)} ₫ xuống ${n(left)} ₫/tháng.`,
        `: cash flow before a new loan moves from ${n(before)} VND to ${n(left)} VND per month.`,
      ) +
      withBudget +
      say(
        ` Đây chỉ là kịch bản giả định; thu nhập thực tế bạn đã cung cấp vẫn là ${n(income)} ₫/tháng.`,
        ` This is a hypothetical scenario; the actual income you provided remains ${n(income)} VND per month.`,
      );
  }
  if (intent.early && !invalid.length) {
    const period = intent.payoffAfter;
    const percent = intent.payoffFeeRate;
    if (first?.success && period && period < first.data.months && percent !== undefined) {
      const schedule = financialTools.simulateRepaymentScenario(first.data).schedule;
      const balance = schedule[period - 1].balance;
      const fee = Math.round((balance * percent) / 100);
      const futureInterest = schedule.slice(period).reduce((total, row) => total + row.interest, 0);
      const difference = num(futureInterest - fee, input.locale);
      notice(
        say(
          'Giả định tất toán ngay sau kỳ ' +
            period +
            ': gốc còn ' +
            num(balance, input.locale) +
            ' ₫, phí bạn nhập ' +
            num(fee, input.locale) +
            ' ₫. Chênh lệch lãi còn lại trừ phí: ' +
            difference +
            ' ₫. Chưa gồm lãi phát sinh giữa kỳ hoặc phí khác; cần đối chiếu hợp đồng.',
          'Assuming payoff right after installment ' +
            period +
            ': remaining principal ' +
            num(balance, input.locale) +
            ' VND; entered penalty ' +
            num(fee, input.locale) +
            ' VND. Remaining interest minus penalty: ' +
            difference +
            ' VND. Excludes interim accrual and other fees; verify the contract.',
        ),
      );
    } else {
      notice(
        say(
          'Chưa tính được tiết kiệm khi trả trước hạn nếu chưa biết quy định, phí và thời điểm tất toán. Bạn có thể kiểm tra điều khoản trong hồ sơ vay.',
          'Early payoff savings require the applicable fee, terms and payoff date. Check these in the loan agreement.',
        ),
      );
    }
  }
  const fixes: Record<InputIssue, [string, string]> = {
    annualRate: [
      'một mức lãi danh nghĩa năm từ 0–100%',
      'one nominal annual rate between 0 and 100%',
    ],
    months: ['kỳ hạn từ 1–360 tháng, không có phần lẻ', 'a whole term between 1 and 360 months'],
    method: ['một cách tính lãi cho mỗi lần mô phỏng', 'one interest method per simulation'],
    incomeCut: ['mức giảm thu nhập từ 0–100%', 'an income reduction between 0 and 100%'],
    extraExpense: [
      'mức tăng chi phí bằng một số tiền hoặc một tỷ lệ',
      'an expense increase as a single amount or percentage',
    ],
  };
  if (invalid.length)
    out.push({
      kind: 'missing',
      fields: invalid,
      message:
        say(
          'Mình chưa tính theo thay đổi này. Hãy xác nhận: ',
          'I did not apply this change. Please confirm: ',
        ) +
        invalid.map((key) => fixes[key][vi ? 0 : 1]).join('; ') +
        '.',
    });
  const wantsSchedule =
    /\b(?:tinh lich|tinh ky tra|mo phong tra|lich tra no|ky dau|ky cuoi|so sanh ky han|so sanh \d+ (?:va|voi|hay) \d+ thang|calculate|repayment schedule|compare terms?)\b/u.test(
      normalizeVn(input.prompt),
    ) ||
    (current.secondMonths !== undefined && current.principal !== undefined);
  // Ask for optional preferences only while the user is still supplying facts.
  // Analysis turns (what-if, matching, summary) ask only for inputs they need.
  const suppliedFacts = (
    [
      'principal',
      'income',
      'expenses',
      'debt',
      'months',
      'preferredPayment',
      'currentSavings',
      'minimumReserve',
      'savings',
      'reserveMonths',
      'incomeStability',
      'purpose',
    ] as const
  ).some((key) => current[key] !== undefined);
  const analysisTurn = Boolean(
    stressAnswer || out.some((block) => block.kind === 'matches' || block.kind === 'digital_twin'),
  );
  const fields: ConversationField[] =
    shouldAssess &&
    !wantsProfileUpdate &&
    !isSummaryRequest &&
    !correctingBudget &&
    !invalid.length &&
    (profile.missing.length > 0 || wantsSchedule || (suppliedFacts && !analysisTurn))
      ? nextConversationFields(intent, profile.missing, wantsSchedule)
      : [];
  if (fields.length)
    out.push({
      kind: 'missing',
      fields,
      message:
        say('Bạn cho mình biết ', 'Could you share ') +
        fields.map((key) => conversationFieldLabels[key][vi ? 0 : 1]).join(vi ? ' và ' : ' and ') +
        say(' được không?', '?'),
    });
  const matchingBlock = out.find((block) => block.kind === 'matches');
  const twinBlock = out.find((block) => block.kind === 'digital_twin');
  const stated: string[] = [];
  if (current.principal !== undefined)
    stated.push(
      say(
        `khoản vay ${num(current.principal, input.locale)} ₫`,
        `a ${num(current.principal, input.locale)} VND loan`,
      ),
    );
  if (current.income !== undefined)
    stated.push(
      say(
        `thu nhập ${num(current.income, input.locale)} ₫/tháng`,
        `monthly income of ${num(current.income, input.locale)} VND`,
      ),
    );
  if (current.expenses !== undefined)
    stated.push(
      say(
        `chi phí ${num(current.expenses, input.locale)} ₫/tháng`,
        `monthly expenses of ${num(current.expenses, input.locale)} VND`,
      ),
    );
  if (current.debt !== undefined)
    stated.push(
      say(
        `khoản trả nợ hiện tại ${num(current.debt, input.locale)} ₫/tháng`,
        `existing debt payments of ${num(current.debt, input.locale)} VND per month`,
      ),
    );
  if (current.months !== undefined && current.secondMonths === undefined)
    stated.push(say(`kỳ hạn ${current.months} tháng`, `a ${current.months}-month term`));
  if (current.preferredPayment !== undefined)
    stated.push(
      say(
        `mức trả mong muốn tối đa ${num(current.preferredPayment, input.locale)} ₫/tháng`,
        `a preferred payment of at most ${num(current.preferredPayment, input.locale)} VND per month`,
      ),
    );
  if (current.currentSavings !== undefined)
    stated.push(
      say(
        `tiết kiệm hiện có ${num(current.currentSavings, input.locale)} ₫`,
        `current savings of ${num(current.currentSavings, input.locale)} VND`,
      ),
    );
  if (current.minimumReserve !== undefined)
    stated.push(
      say(
        `quỹ dự phòng muốn giữ ${num(current.minimumReserve, input.locale)} ₫`,
        `a minimum reserve of ${num(current.minimumReserve, input.locale)} VND`,
      ),
    );
  const acknowledgment = stated.length
    ? say('Mình ghi nhận ', 'I noted ') + stated.slice(0, 3).join(', ') + '.'
    : null;
  const summaryFacts: string[] = [];
  const summaryIncome = intent.income ?? knownProfile?.income;
  const summaryExpenses = intent.expenses ?? knownProfile?.expenses;
  const summaryDebt = intent.debt ?? knownProfile?.debt;
  if (summaryIncome !== undefined)
    summaryFacts.push(
      say(
        `thu nhập ${num(summaryIncome, input.locale)} ₫/tháng`,
        `income ${num(summaryIncome, input.locale)} VND/month`,
      ),
    );
  if (summaryExpenses !== undefined)
    summaryFacts.push(
      say(
        `chi phí ${intent.amountStatus?.expenses === 'approximate' ? 'khoảng ' : ''}${num(summaryExpenses, input.locale)} ₫/tháng`,
        `expenses ${intent.amountStatus?.expenses === 'approximate' ? 'about ' : ''}${num(summaryExpenses, input.locale)} VND/month`,
      ),
    );
  if (summaryDebt !== undefined)
    summaryFacts.push(
      say(
        `nợ đang trả ${num(summaryDebt, input.locale)} ₫/tháng`,
        `existing payments ${num(summaryDebt, input.locale)} VND/month`,
      ),
    );
  if (intent.currentSavings !== undefined)
    summaryFacts.push(
      say(
        `tiết kiệm hiện có ${num(intent.currentSavings, input.locale)} ₫`,
        `current savings ${num(intent.currentSavings, input.locale)} VND`,
      ),
    );
  if (intent.minimumReserve !== undefined)
    summaryFacts.push(
      say(
        `muốn giữ quỹ dự phòng ${num(intent.minimumReserve, input.locale)} ₫`,
        `minimum reserve ${num(intent.minimumReserve, input.locale)} VND`,
      ),
    );
  if (intent.principal !== undefined)
    summaryFacts.push(
      say(
        `đang cân nhắc vay ${num(intent.principal, input.locale)} ₫`,
        `considering a ${num(intent.principal, input.locale)} VND loan`,
      ),
    );
  if (intent.purpose && intent.vehicleRepair)
    summaryFacts.push(say('mục đích sửa xe', 'vehicle repair'));
  if (intent.months !== undefined)
    summaryFacts.push(say(`kỳ hạn ${intent.months} tháng`, `term ${intent.months} months`));
  if (intent.preferredPayment !== undefined)
    summaryFacts.push(
      say(
        `muốn trả tối đa ${num(intent.preferredPayment, input.locale)} ₫/tháng`,
        `preferred payment at most ${num(intent.preferredPayment, input.locale)} VND/month`,
      ),
    );
  // A direct, figure-based statement of the current budget, grounded in the
  // same deterministic calculation as the affordability card.
  const effective = profile.profile
    ? effectiveRepaymentBudget(profile.profile, intent.preferredPayment)
    : undefined;
  const money = (value: number) => num(value, input.locale) + say(' ₫', ' VND');
  const budgetLine =
    effective && shouldAssess
      ? intent.preferredPayment !== undefined
        ? say(
            `Ngân sách cho khoản vay mới là ${money(effective.budget)}/tháng, lấy mức thấp hơn giữa mức trả tối đa bạn đặt (${money(intent.preferredPayment)}) và khả năng theo ngưỡng nợ/thu nhập lập kế hoạch (${money(effective.capacity)}). Nếu trả đúng mức này, dòng tiền còn ${money(effective.remaining)}/tháng` +
              (effective.projectedDebtRatio === null
                ? '.'
                : ` và tỷ lệ nợ/thu nhập khoảng ${num(effective.projectedDebtRatio, input.locale)}%.`),
            `Your budget for a new loan is ${money(effective.budget)}/month, the lower of your maximum payment (${money(intent.preferredPayment)}) and the planning debt-to-income capacity (${money(effective.capacity)}). Paying exactly this leaves ${money(effective.remaining)}/month` +
              (effective.projectedDebtRatio === null
                ? '.'
                : ` and a debt-to-income ratio of about ${num(effective.projectedDebtRatio, input.locale)}%.`),
          )
        : say(
            `Dòng tiền trước khoản vay mới là ${money(effective.cashFlow)}/tháng; khả năng trả thêm theo ngưỡng nợ/thu nhập lập kế hoạch là ${money(effective.capacity)}/tháng.`,
            `Cash flow before a new loan is ${money(effective.cashFlow)}/month; the planning debt-to-income capacity is ${money(effective.capacity)}/month.`,
          )
      : null;
  const profileLine = profile.profile
    ? say(
        `Mình đang dùng hồ sơ hiện tại: thu nhập ${money(profile.profile.income)}/tháng, chi phí ${money(profile.profile.expenses)}/tháng, trả nợ ${money(profile.profile.debt)}/tháng.`,
        `I am using your current figures: income ${money(profile.profile.income)}/month, expenses ${money(profile.profile.expenses)}/month, debt payments ${money(profile.profile.debt)}/month.`,
      )
    : null;
  const summaryAnswer = summaryFacts.length
    ? say('Bạn đã nêu: ', 'You shared: ') +
      summaryFacts.join('; ') +
      '. ' +
      (budgetLine ??
        say(
          'Phần ngân sách bên dưới chỉ dựa trên các số này và chưa gồm kỳ trả vay mới.',
          'The budget below uses only these figures and excludes a new loan payment.',
        ))
    : say(
        'Mình chưa có đủ số liệu ngân sách để tổng hợp.',
        'I do not yet have enough budget information to summarize.',
      );
  const localAnswer = isSummaryRequest
    ? summaryAnswer
    : twinBlock
      ? say(
          'Mình đã tính dòng tiền từng tháng theo lịch vay và các giả định bạn nêu. Xem phần so sánh bên dưới, đặc biệt kỳ âm tiền và khoản phí chưa biết.',
          'I calculated monthly cash flow from the loan schedule and your stated assumptions. Review the comparison, especially shortfalls and unknown fees.',
        )
      : matchingBlock
        ? matchingAnswer(matchingBlock.result, input.prompt, effective?.budget, say, money)
        : wantsProfileUpdate
          ? say(
              'Mình đã chuẩn bị thông tin hồ sơ để bạn kiểm tra. Chỉ cập nhật sau khi bạn xác nhận.',
              'I prepared the profile values for your review. They change only after you confirm.',
            )
          : first?.success && !intent.early
            ? scenarioBlocks.length > 1
              ? say(
                  'Mình đã đối chiếu hai kỳ hạn theo cùng số tiền, lãi và cách tính. Hãy nhìn mức trả mỗi kỳ cùng tổng chi phí, rồi xem dòng tiền khi điều kiện thay đổi.',
                  'I compared both terms using the same amount, rate and method. Review the installment and total cost together, then check how cash flow changes.',
                )
              : say(
                  'Mình đã tính lịch theo dữ liệu và giả định bên dưới. Hãy xem riêng kỳ cao nhất, tổng gốc và lãi, phí còn thiếu và tiền còn lại mỗi tháng.',
                  'I calculated a schedule using the inputs below. Review the highest installment, principal and interest, unknown fees and monthly cash remaining separately.',
                )
            : stressAnswer
              ? stressAnswer
              : shouldAssess
                ? [acknowledgment, budgetLine ?? (acknowledgment ? null : profileLine)]
                    .filter(Boolean)
                    .join(' ') ||
                  say(
                    'Mình chưa có đủ số liệu để trả lời câu này. Bạn cho mình biết thông tin còn thiếu ở bên dưới nhé.',
                    'I do not have enough figures to answer this yet. Please share the missing details below.',
                  )
                : localGeneralFallback(input.prompt, input.locale);
  // The transport caps payloads. Prioritize typed calculations and missing
  // inputs if someone asks about many things in a single message.
  const coreCount = out.filter(({ kind }) => kind !== 'notice').length;
  let remainingNotices = Math.max(0, 12 - coreCount);
  const bounded = out.filter(({ kind }) => kind !== 'notice' || remainingNotices-- > 0);
  if (env.NODE_ENV === 'development')
    logger.info({ resultKinds: bounded.map(({ kind }) => kind) }, 'intelligence tool trace');
  return {
    paymentBudget,
    answer: localAnswer,
    blocks: intelligenceBlocksSchema.parse(bounded),
    // Do not overwrite the last usable context with an invalid, rejected edit.
    context: invalid.length
      ? undefined
      : captureContext(intent, first?.success ? first.data : undefined),
  };
}
export const userScenarioSource = 'FINORA_USER_SCENARIO';

@Controller('api/intelligence')
@UseGuards(SessionGuard)
export class IntelligenceController {
  @Get('status') status() {
    return {
      provider: primary?.id ?? 'mock',
      available: Object.values(providers).flatMap((provider) => (provider ? [provider.id] : [])),
    };
  }
  @Get('health') async health() {
    return primary ? primary.health() : { healthy: true, model: 'local' };
  }
  @Get('history') async history(
    @Req() req: OwnedRequest,
    @Query('conversationId', new Validate(z.uuid().optional())) conversationId?: string,
  ) {
    const rows = await db.intelligenceTurn.findMany({
      where: { userId: req.userId, conversationId: conversationId ?? null },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 50,
      select: selectTurn,
    });
    return rows.reverse().map(fromRow);
  }
  @Delete('history') async clear(
    @Req() req: OwnedRequest,
    @Query('conversationId', new Validate(z.uuid().optional())) conversationId?: string,
  ) {
    if (active.has(req.userId + ':' + (conversationId ?? 'default')))
      throw new ConflictException('Analysis already in progress');
    return {
      removed: (
        await db.intelligenceTurn.deleteMany({
          where: { userId: req.userId, conversationId: conversationId ?? null },
        })
      ).count,
    };
  }
  @Post('scenarios/save') async save(
    @Req() req: OwnedRequest,
    @Body(new Validate(saveIntelligenceScenarioSchema))
    input: z.infer<typeof saveIntelligenceScenarioSchema>,
  ) {
    const turn = await db.intelligenceTurn.findFirst({
      where: { userId: req.userId, id: input.turnId },
    });
    if (!turn) throw new NotFoundException();
    const scenario = analysisBlocks(turn.blocks)[input.blockIndex];
    if (!scenario || scenario.kind !== 'scenario')
      throw new BadRequestException('Scenario is not available for saving');
    const stress = savedStressAnalysisSchema.safeParse({
      ...scenario.stressBasis,
      remainingCash: scenario.remainingCash,
      stressRemainingCash: scenario.stressRemainingCash,
    });
    // Baseline saved simulations are not duplicated unless saving a distinct stress result.
    if (scenario.source !== 'user_assumptions' && !stress.success)
      throw new BadRequestException('Scenario is not available for saving');
    const snapshot = loanSchema.parse(snapshotOf(scenario, scenario.firstDue));
    const result = financialTools.simulateRepaymentScenario(snapshot);
    const product: Product = {
      id: 'personal-scenario',
      institution: 'Finora',
      name: 'Phương án của bạn',
      nameEn: 'Your scenario',
      category: 'personal',
      rateMin: scenario.annualRate,
      rateMax: scenario.annualRate,
      amountMin: scenario.principal,
      amountMax: scenario.principal,
      monthsMin: scenario.months,
      monthsMax: scenario.months,
      method: scenario.method,
      fee: scenario.fee,
      source: userScenarioSource,
    };
    const row = await db.loanSimulation.upsert({
      where: { userId_requestId: { userId: req.userId, requestId: input.requestId } },
      create: {
        userId: req.userId,
        requestId: input.requestId,
        productId: null,
        input: { ...snapshot },
        result: JSON.parse(
          JSON.stringify({ ...result, ...(stress.success ? { stressAnalysis: stress.data } : {}) }),
        ),
        productSnapshot: { ...product },
      },
      update: {},
      select: { id: true },
    });
    return row;
  }
  @Post('stream') async stream(
    @Req() req: OwnedRequest,
    @Body(new Validate(intelligenceRequestSchema)) input: IntelligenceRequest,
    @Res() res: Response,
  ) {
    const userId = req.userId;
    const prior = await db.intelligenceTurn.findUnique({
      where: { userId_requestId: { userId, requestId: input.requestId } },
      select: selectTurn,
    });
    const priorRouting = storedRouting(prior?.blocks);
    if (
      prior &&
      (prior.prompt !== input.prompt ||
        prior.conversationId !== (input.conversationId ?? null) ||
        (priorRouting?.consent && input.externalConsent === false) ||
        prior.simulationId !== (input.simulationId ?? null) ||
        (analysisBlocks(prior.blocks).find((block) => block.kind === 'document_review')
          ?.documentId ?? null) !== (input.documentId ?? null))
    )
      throw new ConflictException('Request key is already in use');
    const sim = input.simulationId
      ? await db.loanSimulation.findFirst({
          where: { id: input.simulationId, userId },
          select: { id: true, input: true },
        })
      : null;
    if (input.simulationId && !sim) throw new NotFoundException();
    const document = input.documentId
      ? await db.documentAnalysis.findFirst({
          where: { id: input.documentId, userId },
          select: { id: true, mode: true, extraction: true },
        })
      : null;
    if (input.documentId && !document) throw new NotFoundException();
    const activeKey = userId + ':' + (input.conversationId ?? 'default');
    if (!prior && active.has(activeKey))
      throw new ConflictException('Analysis already in progress');
    if (!prior) {
      take(userId);
      active.add(activeKey);
    }
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), env.FINORA_AI_TIMEOUT_MS);
    res.once('close', () => abort.abort());
    const send = (data: unknown) => {
      if (!res.destroyed && !res.writableEnded) res.write('data: ' + JSON.stringify(data) + '\n\n');
    };
    try {
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      const result = prior
        ? { ...fromRow(prior), context: undefined }
        : await resultFor(input, userId, sim, document, abort.signal, (stage) =>
            send({ type: 'progress', stage }),
          );
      abort.signal.throwIfAborted();
      if (!prior && env.NODE_ENV === 'development')
        logger.info(result.routing, 'intelligence routing');
      send({ type: 'meta', provider: result.provider, routing: result.routing });
      for (const part of result.answer.match(/(?:\S+\s*){1,5}/gu) ?? []) {
        abort.signal.throwIfAborted();
        send({ type: 'delta', text: part });
        if (!prior) await delay(12, undefined, { signal: abort.signal });
      }
      const turnId =
        prior?.id ??
        (
          await db.intelligenceTurn.create({
            data: {
              userId,
              prompt: input.prompt,
              requestId: input.requestId,
              locale: input.locale,
              simulationId: input.simulationId,
              conversationId: input.conversationId,
              answer: result.answer,
              provider: result.provider,
              blocks: JSON.parse(
                JSON.stringify(
                  persistedAnalysis(
                    result.blocks,
                    result.context,
                    result.routing,
                    'memory' in result ? result.memory : undefined,
                  ),
                ),
              ),
            },
            select: { id: true },
          })
        ).id;
      logger.info(
        {
          requestId: input.requestId,
          turnId,
          provider: result.provider,
          answerSource: 'answerSource' in result ? result.answerSource : 'replay',
          requestedProvider: result.routing?.requestedProvider,
          effectiveProvider: result.routing?.effectiveProvider,
          consent: result.routing?.consent,
          model: result.routing?.model,
          fallbackReason: result.routing?.fallbackReason,
        },
        'intelligence turn completed',
      );
      send({ type: 'structured', blocks: result.blocks });
      send({ type: 'done', turnId });
    } catch {
      if (!res.destroyed) send({ type: 'error' });
    } finally {
      clearTimeout(timeout);
      if (!prior) active.delete(activeKey);
      res.end();
    }
  }
}
