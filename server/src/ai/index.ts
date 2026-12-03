import type { AppConfig } from '../config/env';
import { mockPlanner } from './mockPlanner';
import type { QueryPlanner } from './QueryPlanner';

export function createPlanner(provider: AppConfig['aiProvider']): QueryPlanner {
  switch (provider) {
    case 'mock':
      return mockPlanner;
  }
}

export type { QueryPlanner, PlannerOutcome } from './QueryPlanner';
