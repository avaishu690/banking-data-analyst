import type { AppConfig } from '../config/env';
import { createFallbackPlanner } from './fallbackPlanner';
import { createLlmPlanner } from './llmPlanner';
import { mockPlanner } from './mockPlanner';
import type { QueryPlanner } from './QueryPlanner';

export function createPlanner(config: Pick<AppConfig, 'aiProvider' | 'llm' | 'maxRows'>): QueryPlanner {
  if (config.aiProvider === 'llm' && config.llm) {
    return createFallbackPlanner(createLlmPlanner({ ...config.llm, maxRows: config.maxRows }), mockPlanner);
  }
  return mockPlanner;
}

export type { QueryPlanner, PlannerOutcome } from './QueryPlanner';
