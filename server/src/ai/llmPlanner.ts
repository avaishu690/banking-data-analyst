import { z } from 'zod';
import type { LlmConfig } from '../config/env';
import { AppError } from '../errors/AppError';
import { validatePlan } from '../query/planValidator';
import { buildPlannerSystemPrompt } from './catalogPrompt';
import type { PlannerOutcome, QueryPlanner } from './QueryPlanner';

type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };

const completionSchema = z.object({
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
});

const outcomeSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('plan'), plan: z.unknown() }),
  z.object({ kind: z.literal('unsupported'), reason: z.string().min(1).max(300) }),
]);

export type LlmFailureKind = 'rate_limited' | 'timeout' | 'unavailable' | 'bad_output';

export class LlmPlannerError extends Error {
  override readonly name = 'LlmPlannerError';

  constructor(
    message: string,
    readonly kind: LlmFailureKind,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Extracts the JSON object from model output that may include reasoning tags or markdown fences. */
export function extractJsonObject(content: string): unknown {
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new LlmPlannerError('Model response did not contain a JSON object', 'bad_output');
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (error) {
    throw new LlmPlannerError(`Model response was not valid JSON: ${(error as Error).message}`, 'bad_output');
  }
}

interface LlmPlannerOptions extends LlmConfig {
  maxRows: number;
  /** Number of extra attempts after the model returns an unusable plan. */
  repairAttempts?: number;
  /** Back-off before each retry of a rate-limited / temporarily unavailable request. */
  retryDelaysMs?: number[];
  fetchImpl?: typeof fetch;
}

/**
 * Planner backed by any OpenAI-compatible chat completions API (OpenAI, Azure, BazaarLink, OpenRouter, ...).
 * The model only produces a candidate plan; the chat service still runs the full validator before execution.
 * If the plan fails validation, the errors are fed back to the model once so it can self-correct.
 */
export function createLlmPlanner(options: LlmPlannerOptions): QueryPlanner {
  const {
    baseUrl,
    apiKey,
    model,
    timeoutMs,
    maxRows,
    repairAttempts = 1,
    retryDelaysMs = [1500, 3000],
    fetchImpl = fetch,
  } = options;
  const systemPrompt = buildPlannerSystemPrompt();

  async function requestOnce(messages: ChatMessage[]): Promise<string> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: 0, max_tokens: 800 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const timedOut = error instanceof Error && error.name === 'TimeoutError';
      throw new LlmPlannerError(
        `LLM request failed: ${timedOut ? `timed out after ${timeoutMs}ms` : 'network error'}`,
        timedOut ? 'timeout' : 'unavailable',
        { cause: error },
      );
    }

    if (!response.ok) {
      const body = (await response.text().catch(() => '')).slice(0, 300);
      throw new LlmPlannerError(
        `LLM request failed with HTTP ${response.status}: ${body}`,
        response.status === 429 ? 'rate_limited' : 'unavailable',
        { cause: { status: response.status } },
      );
    }

    const parsed = completionSchema.safeParse(await response.json().catch(() => null));
    const content = parsed.success ? parsed.data.choices[0]!.message.content : null;
    if (!content) throw new LlmPlannerError('LLM response had no message content', 'bad_output');
    return content;
  }

  async function complete(messages: ChatMessage[]): Promise<string> {
    for (let attempt = 0; ; attempt++) {
      try {
        return await requestOnce(messages);
      } catch (error) {
        const status = ((error as LlmPlannerError).cause as { status?: number } | undefined)?.status;
        const retryable = status !== undefined && RETRYABLE_STATUS.has(status);
        const delay = retryDelaysMs[attempt];
        if (!retryable || delay === undefined) throw error;
        console.warn(`[planner] LLM returned HTTP ${status}, retrying in ${delay}ms`);
        await sleep(delay);
      }
    }
  }

  return {
    name: `llm:${model}`,
    async plan(question: string): Promise<PlannerOutcome> {
      const messages: ChatMessage[] = [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: question },
      ];

      for (let attempt = 0; ; attempt++) {
        const content = await complete(messages);
        let problem: string;
        try {
          const outcome = outcomeSchema.parse(extractJsonObject(content));
          if (outcome.kind === 'unsupported') return outcome;
          validatePlan(outcome.plan, maxRows);
          return outcome;
        } catch (error) {
          problem =
            error instanceof AppError
              ? (error.details ?? [error.message]).join('; ')
              : error instanceof z.ZodError
                ? 'Response must be {"kind":"plan","plan":{...}} or {"kind":"unsupported","reason":"..."}'
                : (error as Error).message;
          if (attempt >= repairAttempts) {
            if (error instanceof AppError) throw error;
            throw new LlmPlannerError(`Unusable model output: ${problem}`, 'bad_output');
          }
        }
        messages.push(
          { role: 'assistant', content },
          { role: 'user', content: `That output was rejected: ${problem}. Reply again with only the corrected JSON object.` },
        );
      }
    },
  };
}
