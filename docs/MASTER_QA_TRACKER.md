# FINORA — Master QA Tracker

Living tracker for the master repair and QA programme. Update this file before ending any session.

- Branch: `codex/phase6-readiness` (local, not pushed). Base: merge of `origin/main` at `8a2e6e5`, commit `6335e25`.
- Session 1 date: 2026-11-30. Platform actually exercised: **Windows host, Node 22.20, PostgreSQL 17 (Compose), NestJS API via HTTP**. No browser, iOS or Android run in this session.
- Raw local evidence (synthetic accounts only, git-ignored): `.qa/`.

## 1. Executive summary

| Area                             | Status                  | Note                                                                                                                                                |
| -------------------------------- | ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stage 0 audit + baseline         | VERIFIED PASS           | Baseline lint/typecheck/test all exit 0 before changes.                                                                                             |
| Phase 1 AI core (Local)          | VERIFIED PASS (API)     | 16/16 mandatory turns match expectations over HTTP.                                                                                                 |
| Phase 1 AI core (Claude live)    | PARTIAL                 | State and figures correct; live Claude text used in 4/9 eligible turns; rest are labeled fallbacks (gateway latency, validator).                    |
| Native tool calling (live)       | VERIFIED PASS (adapter) | Real `tool_use` → `tool_result` → text loop against the gateway. Not yet exercised end-to-end through chat with a tool-selecting prompt.            |
| Phase 2 matching                 | PARTIAL                 | User payment ceiling is now a hard constraint; fixtures pass. Real catalog has no fixed rates, so no product can be confirmed (correct, disclosed). |
| Phase 3 calculations             | PARTIAL                 | Ground truth for flat/equal principal/annuity passes; flat-rate rounding defect fixed. Digital Twin API flow NOT TESTED this session.               |
| Phase 4 documents                | NOT TESTED              |                                                                                                                                                     |
| Phase 5 repayments/notifications | NOT TESTED              |                                                                                                                                                     |
| Phase 6 evaluation/security/perf | PARTIAL                 | Cross-account isolation probe passes; 100-case eval set, P50/P95, E2E NOT TESTED.                                                                   |
| Browser E2E / visual QA          | NOT TESTED              | UI changed (provider label, budget card). Needs real screen check before push.                                                                      |

**Release decision: NOT DEMO READY yet.** Phase 1 defects that broke the demo journey are fixed at API level, but browser E2E, visual QA and Phases 3–5 verification have not run.

## 2. Actual architecture (chat path)

`workspace.tsx` → `transport.ts` (SSE `POST /api/intelligence/stream`) → `SessionGuard` (Better Auth user ID) → `IntelligenceController` → `resultFor()` in `apps/api/src/modules/intelligence.ts`:

1. Loads `FinancialProfile` and the last 50 `IntelligenceTurn` rows scoped by `userId + conversationId + simulationId`.
2. Canonical conversation state = latest `IntelligenceTurn.blocks.context` (versioned envelope, `intelligence-context.ts`). No separate state table.
3. Regex extraction `interpret()` (`intelligence-rules.ts`) → merge `continueIntent()`.
4. Route: greeting / blocked / recall / summary / document / dialogue / general / consultation.
5. Deterministic engine `renderAnalysis()` builds typed blocks via `@finora/financial-engine`.
6. Provider (`classify()`): only `consultation` and `general` routes may call Claude. Tools take no arguments; Finora computes results locally and Claude only narrates. Recall/summary/dialogue never leave the server.
7. `validateNarrative()` grounding check → answer = deterministic text + optional validated Claude narrative.

Server provider is fixed by `AI_PROVIDER`; the client cannot choose it (`providerForRequest`).

## 3. Defect matrix

| ID        | Sev | Status                 | Confirmed root cause                                                                                                                                                                                                                                                                                                                                                                                                                | Fix                                                                                                                                                                                                                       | Regression test                                                                     |
| --------- | --- | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| BUG-01    | P0  | FIXED (partial live)   | (a) Gateway emits `thinking` blocks even with `thinking: disabled`; they count toward `max_tokens=1024`, so answers ended with `stop_reason=max_tokens` → adapter `incomplete` → local fallback (8/10 turns in baseline run). (b) UI ignored per-turn `routing` and showed the session provider, so local answers looked like Claude. (c) `effectiveProvider` stayed `anthropic` when the narrative was discarded (matching turns). | Default `ANTHROPIC_MAX_OUTPUT_TOKENS` 2048; concise-answer instruction; per-turn source label in UI; `effectiveProvider` reflects text actually shown; skip provider call for matching turns.                             | `.qa/p1-claude-4.json`; adapter probe `apps/api/scripts/probe-anthropic-adapter.ts` |
| BUG-02    | P0  | FIXED                  | Correction regex accepted "đổi thu nhập thành" but not "đổi **lại** thu nhập thành"; connector list lacked "thành/còn/về/giờ/hiện tại".                                                                                                                                                                                                                                                                                             | Extended connectors in `moneyAfterDetail`; correction verbs accept "lại".                                                                                                                                                 | `intelligence-phase1-regression.test.ts` (extraction cases)                         |
| BUG-03/04 | P0  | FIXED                  | `continueIntent()` merged prior facts only when a keyword heuristic decided the turn was a "continuation". Turns like "Tìm cho tôi 3 khoản vay phù hợp nhất" dropped income, expenses and the loan plan → missing-info cards.                                                                                                                                                                                                       | Budget facts always carry within the conversation; the loan plan carries unless a different amount/purpose starts a new loan; hypothetical stress carries only on explicit what-if follow-ups.                            | `Phase 1 mandatory conversation state` suite                                        |
| BUG-05    | P1  | FIXED                  | Same context loss; plus "sửa xe" mapped to `auto` (car-purchase loans), so consumer loans were rejected as `purpose_outside`; user ceiling not passed to matching.                                                                                                                                                                                                                                                                  | Repair → `personal`; `maxMonthlyPayment` in `loanMatchRequestSchema` and engine; grounded no-match explanation (`matchingAnswer`).                                                                                        | engine `matching.test.ts` ceiling suite                                             |
| BUG-06    | P1  | FIXED                  | No concept for "undisclosed fee"; question contains "vay" so it routed to consultation/profile intake.                                                                                                                                                                                                                                                                                                                              | `unknownFee` education concept and routing before consultation.                                                                                                                                                           | regression test `unknownFee`                                                        |
| BUG-07    | P1  | FIXED                  | Default branch "Mình đang giữ các thông tin bạn đã nêu." when no new fact was extracted.                                                                                                                                                                                                                                                                                                                                            | Figure-based answers: effective budget line, profile line, stress answer.                                                                                                                                                 | API run `.qa/p1-mock-after1.json`                                                   |
| BUG-08    | P0  | FIXED                  | Affordability card showed DTI capacity (3.7M/4.4M) as the headline and ignored the 2M ceiling.                                                                                                                                                                                                                                                                                                                                      | `effectiveRepaymentBudget()`; affordability block adds optional `preferredPayment`, `effectiveBudget`, `remainingAfterBudget`, `projectedDebtRatio` (old snapshots still parse); card headline uses the effective budget. | `effective repayment budget` tests; engine ground truth                             |
| BUG-09    | P1  | PARTIAL                | Intent routing is regex-based across several modules; fixed the observed misroutes only.                                                                                                                                                                                                                                                                                                                                            | —                                                                                                                                                                                                                         | Paraphrase eval set still NOT TESTED                                                |
| BUG-10    | P1  | FIXED (observed cases) | Optional-preference prompts (`incomeStability`) were appended to every analysis turn.                                                                                                                                                                                                                                                                                                                                               | Preference prompts only on fact-supplying turns; analysis turns ask only for inputs they need.                                                                                                                            | API run turns 12/15                                                                 |
| BUG-11    | P1  | VERIFIED (adapter)     | —                                                                                                                                                                                                                                                                                                                                                                                                                                   | Live loop evidence below.                                                                                                                                                                                                 | probe script                                                                        |
| BUG-12    | P1  | PARTIAL                | Education validator rejected any digit, including "không bằng 0". Analysis validator rejects inline figures not copied verbatim.                                                                                                                                                                                                                                                                                                    | Bare `0` allowed in education mode; one bounded grounded regeneration on `unverified_amount`. Still 2/9 live rejections.                                                                                                  | `.qa/p1-claude-4` log                                                               |
| BUG-13    | P1  | OPEN                   | Cross-phase integration not verified.                                                                                                                                                                                                                                                                                                                                                                                               | —                                                                                                                                                                                                                         | Stage 7 NOT TESTED                                                                  |
| NEW-01    | P0  | FIXED                  | Flat-rate interest rounded per period lost VND: 20M × 8% × 12 months totalled 1,599,996 instead of 1,600,000.                                                                                                                                                                                                                                                                                                                       | Final installment settles rounding so total flat interest = P × r × n. Saved simulations keep their stored results.                                                                                                       | `ground-truth.test.ts`                                                              |
| NEW-02    | P2  | OPEN                   | Matching evaluates only the user's requested term; it does not compare products at their own terms (spec fixtures B 18m / C 9m cannot both be candidates for a 12-month request).                                                                                                                                                                                                                                                   | Documented; fixtures rewritten as internally consistent 12-month cases.                                                                                                                                                   | —                                                                                   |
| NEW-03    | P2  | OPEN (external)        | Gateway latency 5.4–18.5 s per call; 3/9 live turns hit the 20 s provider deadline (`FINORA_AI_TIMEOUT_MS=24000` − 4 s).                                                                                                                                                                                                                                                                                                            | Not changed: user `.env` setting. Option: raise `FINORA_AI_TIMEOUT_MS`, at the cost of slower fallback.                                                                                                                   | —                                                                                   |

## 4. Commands and results

| Command                                           | Exit | Result                      | When        |
| ------------------------------------------------- | ---- | --------------------------- | ----------- |
| `pnpm typecheck`                                  | 0    | 18 s                        | baseline    |
| `pnpm test`                                       | 0    | 54 s                        | baseline    |
| `pnpm lint`                                       | 0    | 12 s                        | baseline    |
| `pnpm typecheck`                                  | 0    | 16/16 tasks                 | after fixes |
| `pnpm lint`                                       | 0    | 13 s                        | after fixes |
| `pnpm test`                                       | 0    | 85 s                        | after fixes |
| `jest` (apps/api)                                 | 0    | 168 passed, 4 skipped (172) | after fixes |
| `vitest` (financial-engine)                       | 0    | 68 passed                   | after fixes |
| `node scripts/qa/phase1-regression.mjs mock`      | —    | 16/16 expected              | after fixes |
| `node scripts/qa/phase1-regression.mjs anthropic` | —    | see §5                      | after fixes |
| `pnpm test:e2e`                                   | —    | NOT RUN                     |             |

## 5. Phase 1 mandatory regression (HTTP, fresh synthetic account per run)

Local provider (`.qa/p1-mock-after1.json`) — all VERIFIED PASS:

| Turn  | Result                                                                                                                 |
| ----- | ---------------------------------------------------------------------------------------------------------------------- |
| 1–5   | Facts recorded; budget card 4.5M cash flow, 3.7M DTI capacity, effective budget 2.0M, 2.5M left, projected DTI 20.83%. |
| 6     | "Bạn muốn vay 20.000.000 ₫ để sửa xe."                                                                                 |
| 7 / 9 | 12.000.000 ₫ / 14.000.000 ₫                                                                                            |
| 8     | Income 14M; capacity 4.4M, effective 2.0M, 4.5M left.                                                                  |
| 10    | Income back to 12M (baseline: ignored).                                                                                |
| 11    | Summary uses 12M and the 2M ceiling (baseline: 14M).                                                                   |
| 12    | 30% cut: 8.4M income, cash flow 900,000, shortfall 1.1M at the 2M ceiling; states actual income remains 12M.           |
| 13    | 12.000.000 ₫ (baseline: 14M).                                                                                          |
| 14    | Undisclosed fee is unknown, not zero; no profile cards (baseline: missing-info card).                                  |
| 15    | Matching runs on latest profile; honest no-match: 6/6 products lack a fixed published rate; no products invented.      |
| 16    | "Trước khi bạn đổi thành 12.000.000 ₫, … là 14.000.000 ₫." (baseline: 12M).                                            |

Final canonical state (unit + HTTP): principal 20M, vehicle repair, income 12M, expenses 7M, debt 500k, 12 months, max payment 2M, savings 10M, reserve 5M.

Claude provider (`.qa/p1-claude-4.json`): deterministic text and cards identical to Local for all 16 turns. Provider attempted on 9 eligible turns: 4 live Claude, 3 timeout, 2 validator rejection; each fallback labeled. Recall/summary/dialogue turns are local by design (no private data sent).

| Run                        | Live Claude used | Fallbacks                                                      |
| -------------------------- | ---------------- | -------------------------------------------------------------- |
| Baseline (before fixes)    | 0/10             | 8 `incomplete` (max_tokens), 1 `unverified_amount`, 1 deadline |
| After token + prompt fixes | 4/9              | 3 deadline, 2 `unverified_amount`                              |

Not yet run: Claude → Local → Claude switch, page reload, conversation reopen in UI, backend restart mid-conversation, rapid consecutive messages, paraphrase set.

## 6. Live Claude / native tool calling evidence

`npx tsx scripts/probe-anthropic-adapter.ts` against `https://zplay.io.vn`, model `claude-sonnet-5`:

| Case          | Result                                                    |
| ------------- | --------------------------------------------------------- |
| Text          | 200, `end_turn`, blocks `thinking,text`                   |
| Tools auto    | 200, `tool_use` → `assessRepaymentCapacity`               |
| Tool required | 200, `tool_use`                                           |
| Full loop     | 200 `tool_use` → `tool_result` sent → 200 `end_turn` text |

Auth: both `x-api-key` and `Authorization: Bearer` return 200. Thinking blocks arrive without signatures although thinking is disabled. Streaming is not used (`stream:false`); answers are validated before display. Streaming: NOT TESTED.

## 7. Security findings (this session)

- Cross-account probe (`.qa/isolation-probe.mjs`): account B with account A's `conversationId` gets no A data in chat or history. VERIFIED PASS.
- External payloads: consultation sends computed budget primitives only; recall/summary/document never call the provider. Effective-budget fields were added to that projection.
- Credentials stayed in `apps/api/.env`; probe scripts never print tokens.

## 8. Remaining limitations / known gaps

- Consent: the client sends `externalConsent=true` whenever the server has a provider configured; there is no explicit per-request user consent toggle. Needs maintainer decision (policy, not changed).
- Intent routing remains regex-based; paraphrase coverage is unmeasured.
- Real catalog lacks fixed rates, so live matching cannot confirm any product.

## 9. Modified files

API: `config/env.ts`, `.env.example`, `modules/intelligence.ts`, `intelligence-anthropic.ts`, `intelligence-context.ts`, `intelligence-dialogue.ts`, `intelligence-grounding.ts`, `intelligence-narrative.ts`, `intelligence-recall.ts`, `intelligence-response-policy.ts`, `intelligence-rules.ts`. New: `test/intelligence-phase1-regression.test.ts`, `scripts/probe-anthropic-adapter.ts`.
Packages: `contracts/src/intelligence.ts`, `contracts/src/loan-matching.ts`, `financial-engine/src/index.ts`, `financial-engine/src/matching.ts`, `financial-engine/test/matching.test.ts`, new `financial-engine/test/ground-truth.test.ts`, `i18n/src/index.ts`.
App: `features/intelligence/blocks.tsx` (effective budget card), `features/intelligence/workspace.tsx` (per-turn source label).
QA: `scripts/qa/phase1-regression.mjs`.

## 10. Exact next tasks

1. Visual QA on web at 1440 and 390 widths: affordability card with effective budget, source label wrapping, Vietnamese lines, dark mode. Then update/run `tests/e2e/intelligence-*.spec.ts` (`pnpm test:e2e`), since label and card text changed.
2. Phase 1 remaining scenarios: provider switch, reload/reopen, backend restart, rapid messages, paraphrase set.
3. Phase 3 Digital Twin ground truth through the API (baseline 2.7M, −20% → 300k, −30% → −900k, unemployment → −9.3M, one-off −2.3M, combined −2.9M).
4. Phase 4 synthetic contract (expected 23.2M total obligation, late penalty unknown).
5. Phase 5 repayment preparation (600k remaining, 66.67%, 85,714.29/day) and scheduler dedup with a fake clock.
6. Phase 6 evaluation set (≥100 cases, dev/holdout), P50/P95 latency.
