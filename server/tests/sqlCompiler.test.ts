import { describe, expect, it } from 'vitest';
import { validatePlan } from '../src/query/planValidator';
import { compileQuery } from '../src/query/sqlCompiler';

describe('compileQuery', () => {
  it('builds a grouped, parameterised query with the required join', () => {
    const plan = validatePlan(
      {
        dataset: 'onboarding',
        metrics: ['rejection_rate'],
        dimensions: ['branch'],
        filters: [{ field: 'segment', op: 'in', value: ['RETAIL', 'SME'] }],
        sort: { field: 'rejection_rate', direction: 'desc' },
        limit: 5,
      },
      500,
    );
    const { sql, params } = compileQuery(plan);

    expect(sql).toContain('JOIN branches b ON b.id = a.branch_id');
    expect(sql).toContain('WHERE a.segment IN (?, ?)');
    expect(sql).toContain('GROUP BY b.name');
    expect(sql).toContain('ORDER BY "rejection_rate" DESC');
    expect(sql.trim().endsWith('LIMIT ?')).toBe(true);
    expect(params).toEqual(['RETAIL', 'SME', 5]);
  });

  it('never interpolates filter values into the SQL text', () => {
    const plan = validatePlan(
      { dataset: 'transactions', metrics: ['total_value'], filters: [{ field: 'date', op: 'gte', value: '2026-01-01' }] },
      500,
    );
    const { sql, params } = compileQuery(plan);
    expect(sql).not.toContain('2026-01-01');
    expect(params).toContain('2026-01-01');
  });

  it('pulls in dependent joins in order (branch requires customer for transactions)', () => {
    const plan = validatePlan({ dataset: 'transactions', metrics: ['total_value'], dimensions: ['region'] }, 500);
    const { sql } = compileQuery(plan);
    const customerJoin = sql.indexOf('JOIN customers c');
    const branchJoin = sql.indexOf('JOIN branches b');
    expect(customerJoin).toBeGreaterThan(-1);
    expect(branchJoin).toBeGreaterThan(customerJoin);
  });

  it('orders time series chronologically by default', () => {
    const plan = validatePlan({ dataset: 'onboarding', metrics: ['application_count'], dimensions: ['month', 'segment'] }, 500);
    expect(compileQuery(plan).sql).toContain('ORDER BY "month" ASC');
  });
});
