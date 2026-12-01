// Sanitized live probe for the Anthropic adapter. Prints status codes, stop reasons,
// content block types and adapter error codes. Never prints the token or full bodies.
// Run: pnpm --filter @finora/api exec tsx scripts/probe-anthropic-adapter.ts
import { env } from '../src/config/env.js';
import { AnthropicIntelligenceProvider } from '../src/modules/intelligence-anthropic.js';
import { IntelligenceProviderError } from '../src/modules/intelligence-provider.js';

if (!env.ANTHROPIC_AUTH_TOKEN) throw new Error('ANTHROPIC_AUTH_TOKEN is not configured');
const trace: string[] = [];
const fetcher: typeof fetch = async (url, init) => {
  const started = Date.now();
  const response = await fetch(url, init);
  const text = await response.clone().text();
  let shape = '';
  try {
    const body = JSON.parse(text) as {
      stop_reason?: string;
      model?: string;
      type?: string;
      content?: { type: string; signature?: unknown }[];
      error?: { type?: string };
    };
    shape = JSON.stringify({
      type: body.type,
      model: body.model,
      stop: body.stop_reason,
      blocks: body.content?.map((b) => b.type + (b.signature === undefined ? '' : '+sig')),
      error: body.error?.type,
    });
  } catch {
    shape = 'non-json ' + text.length + 'B';
  }
  trace.push(`${response.status} ${Date.now() - started}ms ${shape}`);
  return response;
};
const provider = new AnthropicIntelligenceProvider(
  {
    authToken: env.ANTHROPIC_AUTH_TOKEN,
    model: env.ANTHROPIC_MODEL,
    baseUrl: env.ANTHROPIC_BASE_URL,
    timeoutMs: env.ANTHROPIC_TIMEOUT_MS,
    maxOutputTokens: env.ANTHROPIC_MAX_OUTPUT_TOKENS,
    retryCount: 0,
  },
  fetcher,
);
const tool = {
  name: 'assessRepaymentCapacity',
  description: 'Assess the signed-in account budget. Send no arguments.',
  parameters: { type: 'object', properties: {}, additionalProperties: false },
};
async function run(label: string, fn: () => Promise<unknown>) {
  trace.length = 0;
  try {
    const result = (await fn()) as { kind: string; calls?: { name: string }[]; text?: string };
    console.log(
      label,
      'OK',
      result.kind,
      result.calls?.map((c) => c.name) ?? result.text?.length + ' chars',
    );
  } catch (error) {
    console.log(
      label,
      'ERR',
      error instanceof IntelligenceProviderError
        ? error.code + ' ' + (error.status ?? '')
        : String(error),
    );
  }
  for (const line of trace) console.log('   ', line);
}
await run('1 text', () =>
  provider.complete({
    instructions: 'Reply briefly in Vietnamese.',
    messages: [{ role: 'user', content: 'Chào bạn' }],
  }),
);
await run('2 tools auto', () =>
  provider.complete({
    instructions: 'Use the tool when the user asks about affordability.',
    messages: [{ role: 'user', content: 'Can I afford a new loan? Use the tool.' }],
    tools: [tool],
  }),
);
await run('3 tool required', () =>
  provider.complete({
    messages: [{ role: 'user', content: 'Assess my repayment capacity.' }],
    tools: [tool],
    requiredTool: tool.name,
  }),
);
// Full native loop: tool_use → tool_result → final text.
await run('4 tool loop', async () => {
  const first = await provider.complete({
    messages: [
      {
        role: 'user',
        content: 'Assess my repayment capacity, then explain the result in one sentence.',
      },
    ],
    tools: [tool],
    requiredTool: tool.name,
  });
  if (first.kind !== 'calls') return first;
  return provider.complete({
    messages: [
      {
        role: 'user',
        content: 'Assess my repayment capacity, then explain the result in one sentence.',
      },
      { role: 'assistant', calls: first.calls, anthropicContent: first.anthropicContent },
      {
        role: 'tool',
        callId: first.calls[0]!.id,
        content: 'Budget for a new loan: 2,000,000 VND per month.',
      },
    ],
    tools: [tool],
    noToolCalls: true,
  });
});
