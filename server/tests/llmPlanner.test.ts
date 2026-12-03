import { describe, expect, it, vi } from 'vitest';
import { createFallbackPlanner } from '../src/ai/fallbackPlanner';
import { createLlmPlanner, extractJsonObject } from '../src/ai/llmPlanner';
import { mockPlanner } from '../src/ai/mockPlanner';

const config = { baseUrl: 'https://llm.test/v1', apiKey: 'test-key', model: 'test-model', timeoutMs: 5000, maxRows: 500 };

function completion(content: string, status = 200): Response {
  return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const VALID_PLAN = { kind: 'plan', plan: { dataset: 'onboarding', metrics: ['rejection_rate'], dimensions: ['branch'] } };

describe('extractJsonObject', () => {
  it('strips reasoning tags and markdown fences', () => {
    const raw = '<think>pick onboarding</think>\n```json\n{"kind":"unsupported","reason":"x"}\n```';
    expect(extractJsonObject(raw)).toEqual({ kind: 'unsupported', reason: 'x' });
  });
});

describe('LLM planner', () => {
  it('calls the OpenAI-compatible endpoint with the key and returns the plan', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(completion(JSON.stringify(VALID_PLAN)));
    const planner = createLlmPlanner({ ...config, fetchImpl });

    const outcome = await planner.plan('Which branches have the highest rejection rate?');

    expect(outcome).toEqual(VALID_PLAN);
    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://llm.test/v1/chat/completions');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer test-key');
    const body = JSON.parse(init.body as string);
    expect(body.model).toBe('test-model');
    expect(body.messages[0].content).toContain('NEVER write SQL');
  });

  it('feeds validation errors back to the model and accepts the corrected plan', async () => {
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(completion('{"kind":"plan","plan":{"dataset":"onboarding","metrics":["DROP TABLE x"]}}'))
      .mockResolvedValueOnce(completion(JSON.stringify(VALID_PLAN)));
    const planner = createLlmPlanner({ ...config, fetchImpl });

    expect(await planner.plan('rejection rate by branch')).toEqual(VALID_PLAN);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    const retryMessages = JSON.parse(fetchImpl.mock.calls[1]![1].body as string).messages;
    expect(retryMessages.at(-1).content).toMatch(/rejected/);
  });

  it('throws on non-retryable HTTP errors without retrying', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('unauthorised', { status: 401 }));
    await expect(createLlmPlanner({ ...config, fetchImpl }).plan('anything')).rejects.toThrow(/HTTP 401/);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('retries when the provider is rate limited, then succeeds', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response('capacity full', { status: 429 }))
      .mockResolvedValueOnce(completion(JSON.stringify(VALID_PLAN)));
    const planner = createLlmPlanner({ ...config, fetchImpl, retryDelaysMs: [0] });

    expect(await planner.plan('rejection rate by branch')).toEqual(VALID_PLAN);
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it('falls back to the mock planner with a user-facing reason when rate limits persist', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchImpl = vi.fn().mockImplementation(async () => new Response('capacity full', { status: 429 }));
    const planner = createFallbackPlanner(createLlmPlanner({ ...config, fetchImpl, retryDelaysMs: [0, 0] }), mockPlanner);

    const outcome = await planner.plan('Which branches have the highest rejection rate?');

    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(outcome.kind).toBe('plan');
    expect(outcome.plannedBy).toBe('mock');
    expect(outcome.fallbackReason).toMatch(/rate limit/);
  });
});
