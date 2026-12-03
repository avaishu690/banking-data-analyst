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

export class LlmPlannerError extends Error {
  override readonly name = 'LlmPlannerError';
}

/** Extracts the JSON object from model output that may include reasoning tags or markdown fences. */
export function extractJsonObject(content: string): unknown {
  const cleaned = content
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/```(?:json)?/gi, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) throw new LlmPlannerError('Model response did not contain a JSON object');
  try {
    return JSON.parse(cleaned.slice(start, end + 1));
  } catch (error) {
    throw new LlmPlannerError(`Model response was not valid JSON: ${(error as Error).message}`);
  }
}

interface LlmPlannerOptions extends LlmConfig {
  maxRows: number;
  /** Number of extra attempts after the model returns an unusable plan. */
  repairAttempts?: number;
  fetchImpl?: typeof fetch;
}

/**
 * Planner backed by any OpenAI-compatible chat completions API (OpenAI, Azure, BazaarLink, OpenRouter, ...).
 * The model only produces a candidate plan; the chat service still runs the full validator before execution.
 * If the plan fails validation, the errors are fed back to the model once so it can self-correct.
 */
export function createLlmPlanner(options: LlmPlannerOptions): QueryPlanner {
  const { baseUrl, apiKey, model, timeoutMs, maxRows, repairAttempts = 1, fetchImpl = fetch } = options;
  const systemPrompt = buildPlannerSystemPrompt();

  async function complete(messages: ChatMessage[]): Promise<string> {
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({ model, messages, temperature: 0, max_tokens: 800 }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const reason = error instanceof Error && error.name === 'TimeoutError' ? `timed out after ${timeoutMs}ms` : 'network error';
      throw new LlmPlannerError(`LLM request failed: ${reason}`, { cause: error });
    }

    if (!response.ok) {
      const body = (await response.text().catch(() => '')).slice(0, 300);
      throw new LlmPlannerError(`LLM request failed with HTTP ${response.status}: ${body}`);
    }

    const parsed = completionSchema.safeParse(await response.json().catch(() => null));
    const content = parsed.success ? parsed.data.choices[0]!.message.content : null;
    if (!content) throw new LlmPlannerError('LLM response had no message content');
    return content;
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
            throw new LlmPlannerError(`Unusable model output: ${problem}`);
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
