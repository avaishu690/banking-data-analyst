import { CATALOG, type JoinId } from '../catalog/semanticCatalog';
import type { FilterOp, ValidatedPlan } from './planSchema';

export interface CompiledQuery {
  sql: string;
  params: (string | number)[];
}

const COMPARATORS: Record<Exclude<FilterOp, 'in'>, string> = { eq: '=', neq: '<>', gte: '>=', lte: '<=' };

/**
 * Builds a single parameterised SELECT from a validated plan.
 * SQL text comes exclusively from the catalog; every user-derived value is a bound parameter.
 */
export function compileQuery(plan: ValidatedPlan): CompiledQuery {
  const dataset = CATALOG[plan.dataset];
  const params: (string | number)[] = [];
  const dimension = (id: string) => dataset.dimensions[id]!;

  const neededJoins = new Set<JoinId>();
  const addJoin = (id: JoinId) => {
    const join = dataset.joins[id];
    if (join?.requires) addJoin(join.requires);
    neededJoins.add(id);
  };
  [...plan.dimensions, ...plan.filters.map((f) => f.field)].forEach((id) => dimension(id).joins?.forEach(addJoin));

  const select = [
    ...plan.dimensions.map((id) => `${dimension(id).expr} AS "${id}"`),
    ...plan.metrics.map((id) => `${dataset.metrics[id]!.expr} AS "${id}"`),
  ];

  const joins = (Object.keys(dataset.joins) as JoinId[])
    .filter((id) => neededJoins.has(id))
    .map((id) => dataset.joins[id]!.sql);

  const where = plan.filters.map((filter) => {
    const expr = dimension(filter.field).expr;
    if (filter.op === 'in') {
      const values = filter.value as (string | number)[];
      params.push(...values);
      return `${expr} IN (${values.map(() => '?').join(', ')})`;
    }
    params.push(filter.value as string | number);
    return `${expr} ${COMPARATORS[filter.op]} ?`;
  });

  const timeDim = plan.dimensions.find((id) => dimension(id).isTime);
  const orderBy = plan.sort
    ? `"${plan.sort.field}" ${plan.sort.direction.toUpperCase()}`
    : timeDim
      ? `"${timeDim}" ASC`
      : plan.dimensions.length > 0
        ? `"${plan.metrics[0]}" DESC`
        : null;

  const lines = [`SELECT ${select.join(', ')}`, `FROM ${dataset.from}`, ...joins];
  if (where.length > 0) lines.push(`WHERE ${where.join(' AND ')}`);
  if (plan.dimensions.length > 0) lines.push(`GROUP BY ${plan.dimensions.map((id) => dimension(id).expr).join(', ')}`);
  if (orderBy) lines.push(`ORDER BY ${orderBy}`);
  lines.push('LIMIT ?');
  params.push(plan.limit);

  return { sql: lines.join('\n'), params };
}
