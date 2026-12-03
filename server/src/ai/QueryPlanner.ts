/**
 * A planner turns a natural-language question into a *candidate* query plan.
 * Output is deliberately typed as `unknown`: whatever a planner (mock or LLM) returns
 * is untrusted and must pass `validatePlan` before it can reach the database.
 */
export type PlannerOutcome =
  | { kind: 'plan'; plan: unknown }
  | { kind: 'unsupported'; reason: string };

export interface QueryPlanner {
  readonly name: string;
  plan(question: string): Promise<PlannerOutcome>;
}
