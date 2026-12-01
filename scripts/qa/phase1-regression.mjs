// Phase 1 mandatory regression harness. Runs the 16 sequential turns against the
// local API with a fresh synthetic account. Usage:
//   node scripts/qa/phase1-regression.mjs [mock|anthropic] [--json out.json]
// Never point this at production; it creates synthetic accounts only.
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const API = process.env.FINORA_QA_API ?? 'http://localhost:3000';
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/u.test(API))
  throw new Error('QA harness only runs against a local API');
const provider = process.argv[2] === 'anthropic' ? 'anthropic' : 'mock';
const outIndex = process.argv.indexOf('--json');
const out = outIndex > 0 ? process.argv[outIndex + 1] : undefined;

export const mandatoryTurns = [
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

export class Client {
  cookies = new Map();
  async request(path, init = {}) {
    const headers = {
      'Content-Type': 'application/json',
      Origin: 'http://localhost:8081',
      ...(init.headers ?? {}),
    };
    if (this.cookies.size)
      headers.Cookie = [...this.cookies].map(([k, v]) => k + '=' + v).join('; ');
    const response = await fetch(API + path, { ...init, headers });
    for (const line of response.headers.getSetCookie?.() ?? []) {
      const [pair] = line.split(';');
      const eq = pair.indexOf('=');
      this.cookies.set(pair.slice(0, eq), pair.slice(eq + 1));
    }
    return response;
  }
  async signUp(label = 'QA') {
    const email = 'qa-' + randomUUID() + '@example.test';
    const response = await this.request('/api/auth/sign-up/email', {
      method: 'POST',
      body: JSON.stringify({ name: 'Synthetic ' + label, email, password: randomUUID() }),
    });
    if (!response.ok) throw new Error('sign-up failed ' + response.status);
    return email;
  }
  async turn(prompt, options = {}) {
    const started = Date.now();
    const response = await this.request('/api/intelligence/stream', {
      method: 'POST',
      body: JSON.stringify({ requestId: randomUUID(), prompt, locale: 'vi-VN', ...options }),
    });
    const text = await response.text();
    if (!response.ok) return { status: response.status, error: text.slice(0, 300) };
    const events = text
      .split('\n')
      .filter((line) => line.startsWith('data: '))
      .map((line) => JSON.parse(line.slice(6)));
    const meta = events.find((e) => e.type === 'meta');
    const done = events.find((e) => e.type === 'done');
    return {
      status: response.status,
      ms: Date.now() - started,
      routing: meta?.routing,
      answerSource: meta?.answerSource ?? done?.answerSource ?? done?.turn?.answerSource,
      answer: events
        .filter((e) => e.type === 'delta')
        .map((e) => e.text)
        .join(''),
      blocks: events.find((e) => e.type === 'structured')?.blocks ?? [],
      events: events.map((e) => e.type),
    };
  }
}

export function summarizeBlocks(blocks) {
  return blocks.map((b) => {
    if (b.kind === 'affordability')
      return {
        kind: b.kind,
        ...Object.fromEntries(
          Object.entries(b).filter(([, v]) => typeof v === 'number' || v === null),
        ),
      };
    if (b.kind === 'matches')
      return {
        kind: b.kind,
        count: b.items?.length,
        items: b.items?.map((i) => i.id ?? i.productId),
      };
    if (b.kind === 'missing') return { kind: b.kind, fields: b.fields };
    return { kind: b.kind };
  });
}

if (import.meta.url === 'file:///' + process.argv[1].replace(/\\/gu, '/')) {
  const client = new Client();
  await client.signUp(provider);
  const conversationId = randomUUID();
  const options =
    provider === 'anthropic'
      ? { conversationId, requestedProvider: 'anthropic', externalConsent: true }
      : { conversationId, externalConsent: false };
  const results = [];
  // Respect the per-user limit (FINORA_AI_REQUESTS_PER_MINUTE) instead of disabling it.
  const pace = Number(process.env.FINORA_QA_PACE_MS ?? 5200);
  for (const [index, prompt] of mandatoryTurns.entries()) {
    if (index) await new Promise((resolve) => setTimeout(resolve, pace));
    const result = await client.turn(prompt, options);
    results.push({
      turn: index + 1,
      prompt,
      ...result,
      blocks: summarizeBlocks(result.blocks ?? []),
    });
    console.log('\n#' + (index + 1) + ' ' + prompt);
    console.log(
      '  routing:',
      JSON.stringify(result.routing),
      'source:',
      result.answerSource,
      result.ms + 'ms',
    );
    console.log(
      '  answer:',
      (result.answer ?? result.error ?? '').replace(/\s+/gu, ' ').slice(0, 420),
    );
    console.log('  blocks:', JSON.stringify(summarizeBlocks(result.blocks ?? [])));
  }
  if (out) writeFileSync(out, JSON.stringify(results, null, 2));
}
