import type { Database } from 'better-sqlite3';
import type { ChatResult } from '@bda/shared';
import type { PlannerOutcome, QueryPlanner } from '../ai';
import { EXAMPLE_QUESTIONS } from '../catalog/semanticCatalog';
import { AppError, Errors } from '../errors/AppError';
import { executeQuery } from '../query/executor';
import { validatePlan } from '../query/planValidator';
import { compileQuery } from '../query/sqlCompiler';
import { formatResult } from './resultFormatter';

export interface ChatServiceDeps {
  db: Database;
  planner: QueryPlanner;
  maxRows: number;
}

/** Orchestrates: question -> candidate plan -> validated plan -> SQL -> rows -> presentation. */
export function createChatService({ db, planner, maxRows }: ChatServiceDeps) {
  return {
    async ask(question: string): Promise<ChatResult> {
      let outcome: PlannerOutcome;
      try {
        outcome = await planner.plan(question);
      } catch (error) {
        throw error instanceof AppError ? error : Errors.aiProvider(error);
      }

      if (outcome.kind === 'unsupported') {
        throw Errors.unsupportedQuestion(outcome.reason, [...EXAMPLE_QUESTIONS]);
      }

      const plan = validatePlan(outcome.plan, maxRows);
      const query = compileQuery(plan);
      const rows = executeQuery(db, query);
      return formatResult(question, plan, query, rows, outcome.plannedBy ?? planner.name);
    },
  };
}

export type ChatService = ReturnType<typeof createChatService>;
