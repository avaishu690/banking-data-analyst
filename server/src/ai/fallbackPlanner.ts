import type { PlannerOutcome, QueryPlanner } from './QueryPlanner';

/**
 * Tries the primary planner (LLM) and, if it is unavailable or produces unusable output,
 * falls back to the deterministic planner so the app degrades instead of failing.
 */
export function createFallbackPlanner(primary: QueryPlanner, fallback: QueryPlanner): QueryPlanner {
  return {
    name: `${primary.name} (fallback: ${fallback.name})`,
    async plan(question: string): Promise<PlannerOutcome> {
      try {
        return { ...(await primary.plan(question)), plannedBy: primary.name };
      } catch (error) {
        console.warn(`[planner] ${primary.name} failed, using ${fallback.name}:`, (error as Error).message);
        return { ...(await fallback.plan(question)), plannedBy: fallback.name };
      }
    },
  };
}
