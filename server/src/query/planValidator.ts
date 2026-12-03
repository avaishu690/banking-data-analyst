import { CATALOG, type DatasetDef } from '../catalog/semanticCatalog';
import { Errors } from '../errors/AppError';
import { queryPlanSchema, type PlanFilter, type ValidatedPlan } from './planSchema';

/**
 * Gatekeeper between the (untrusted) planner output and the SQL compiler.
 * Every identifier must exist in the semantic catalog and every value must be well-formed.
 */
export function validatePlan(raw: unknown, maxRows: number): ValidatedPlan {
  const parsed = queryPlanSchema.safeParse(raw);
  if (!parsed.success) {
    throw Errors.invalidPlan(parsed.error.issues.map((i) => `${i.path.join('.') || 'plan'}: ${i.message}`));
  }

  const plan = parsed.data;
  const dataset = CATALOG[plan.dataset];
  const problems: string[] = [];

  if (new Set(plan.metrics).size !== plan.metrics.length) problems.push('metrics: duplicate entries');
  if (new Set(plan.dimensions).size !== plan.dimensions.length) problems.push('dimensions: duplicate entries');

  for (const metric of plan.metrics) {
    const def = dataset.metrics[metric];
    if (!def) {
      problems.push(`metrics: "${metric}" is not available on ${dataset.id}`);
      continue;
    }
    for (const filter of plan.filters) {
      if (def.disallowFiltersOn?.includes(filter.field)) {
        problems.push(`filters.${filter.field}: cannot filter on ${filter.field} when using ${metric} (the rate is already computed across all statuses)`);
      }
    }
  }
  for (const dim of plan.dimensions) {
    const def = dataset.dimensions[dim];
    if (!def) problems.push(`dimensions: "${dim}" is not available on ${dataset.id}`);
    else if (!def.groupable) problems.push(`dimensions: "${dim}" cannot be grouped by`);
  }

  const filters = plan.filters.map((f) => normaliseFilter(f, dataset, problems));

  if (plan.sort && !plan.metrics.includes(plan.sort.field) && !plan.dimensions.includes(plan.sort.field)) {
    problems.push(`sort: "${plan.sort.field}" must be one of the selected metrics or dimensions`);
  }

  if (plan.limit !== undefined && plan.limit > maxRows) {
    problems.push(`limit: must not exceed ${maxRows}`);
  }

  if (problems.length > 0) throw Errors.invalidPlan(problems);

  return {
    ...plan,
    filters,
    limit: plan.limit ?? maxRows,
    explicitLimit: plan.limit !== undefined,
  };
}

function normaliseFilter(filter: PlanFilter, dataset: DatasetDef, problems: string[]): PlanFilter {
  const def = dataset.dimensions[filter.field];
  const where = `filters.${filter.field}`;
  if (!def) {
    problems.push(`${where}: unknown field on ${dataset.id}`);
    return filter;
  }

  const isList = Array.isArray(filter.value);
  if (filter.op === 'in' && !isList) problems.push(`${where}: "in" requires a list of values`);
  if (filter.op !== 'in' && isList) problems.push(`${where}: "${filter.op}" requires a single value`);
  if ((filter.op === 'gte' || filter.op === 'lte') && !def.orderable) {
    problems.push(`${where}: range comparison is not supported`);
  }

  const values = (isList ? filter.value : [filter.value]) as (string | number)[];
  const normalised = values.map((v) => {
    const value = def.allowedValues && typeof v === 'string' ? v.toUpperCase() : v;
    if (def.allowedValues && !def.allowedValues.includes(String(value))) {
      problems.push(`${where}: "${v}" is not one of ${def.allowedValues.join(', ')}`);
    }
    if (def.valuePattern && !def.valuePattern.test(String(value))) {
      problems.push(`${where}: "${v}" has an invalid format`);
    }
    return value;
  });

  return { ...filter, value: isList ? normalised : normalised[0]! };
}
