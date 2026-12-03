import { LlmPlannerError } from './llmPlanner';
import type { PlannerOutcome, QueryPlanner } from './QueryPlanner';

function describeFailure(error: unknown): string {
  if (error instanceof LlmPlannerError) {
    switch (error.kind) {
      case 'rate_limited':
        return 'The AI model is busy right now (provider rate limit)';
      case 'timeout':
        return 'The AI model took too long to respond';
      case 'bad_output':
        return 'The AI model returned an answer that failed validation';
      case 'unavailable':
        return 'The AI model is currently unavailable';
    }
  }
  return 'The AI model could not produce a valid query plan';
}

/**
 * Tries the primary planner (LLM) and, if it is unavailable or produces unusable output,
 * falls back to the deterministic planner so the app degrades instead of failing.
 * The fallback is reported to the caller so the UI can tell the user.
 */
export function createFallbackPlanner(primary: QueryPlanner, fallback: QueryPlanner): QueryPlanner {
  return {
    name: `${primary.name} (fallback: ${fallback.name})`,
    async plan(question: string): Promise<PlannerOutcome> {
      try {
        return { ...(await primary.plan(question)), plannedBy: primary.name };
      } catch (error) {
        console.warn(`[planner] ${primary.name} failed, using ${fallback.name}:`, (error as Error).message);
        return { ...(await fallback.plan(question)), plannedBy: fallback.name, fallbackReason: describeFailure(error) };
      }
    },
  };
}
