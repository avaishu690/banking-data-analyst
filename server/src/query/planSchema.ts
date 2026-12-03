import { z } from 'zod';
import { DATASET_IDS } from '../catalog/semanticCatalog';

const identifier = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, 'must be a lowercase catalog identifier');
const scalar = z.union([z.string().trim().min(1).max(100), z.number().finite()]);

export const FILTER_OPS = ['eq', 'neq', 'in', 'gte', 'lte'] as const;
export type FilterOp = (typeof FILTER_OPS)[number];

export const filterSchema = z
  .object({
    field: identifier,
    op: z.enum(FILTER_OPS),
    value: z.union([scalar, z.array(scalar).min(1).max(20)]),
  })
  .strict();

/** Structural contract for anything a planner returns. Catalog-level checks happen in planValidator. */
export const queryPlanSchema = z
  .object({
    dataset: z.enum(DATASET_IDS),
    metrics: z.array(identifier).min(1).max(3),
    dimensions: z.array(identifier).max(2).default([]),
    filters: z.array(filterSchema).max(10).default([]),
    sort: z.object({ field: identifier, direction: z.enum(['asc', 'desc']) }).strict().optional(),
    limit: z.number().int().positive().optional(),
    visualization: z.enum(['text', 'table', 'kpi', 'bar', 'line']).optional(),
  })
  .strict();

export type QueryPlan = z.infer<typeof queryPlanSchema>;
export type PlanFilter = z.infer<typeof filterSchema>;

/** A plan that passed both structural and catalog validation. */
export interface ValidatedPlan extends QueryPlan {
  limit: number;
  /** True when the user explicitly asked for N rows (e.g. "top five"). */
  explicitLimit: boolean;
}
