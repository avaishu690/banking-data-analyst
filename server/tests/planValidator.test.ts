import { describe, expect, it } from 'vitest';
import { AppError } from '../src/errors/AppError';
import { validatePlan } from '../src/query/planValidator';

const MAX_ROWS = 500;

function rejectionDetails(raw: unknown): string[] {
  try {
    validatePlan(raw, MAX_ROWS);
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('INVALID_PLAN');
    return (error as AppError).details ?? [];
  }
  throw new Error('Expected plan to be rejected');
}

describe('validatePlan', () => {
  it('accepts a well-formed plan and applies the default row cap', () => {
    const plan = validatePlan({ dataset: 'onboarding', metrics: ['rejection_rate'], dimensions: ['branch'] }, MAX_ROWS);
    expect(plan.limit).toBe(MAX_ROWS);
    expect(plan.explicitLimit).toBe(false);
    expect(plan.filters).toEqual([]);
  });

  it('normalises enum filter values to the catalog casing', () => {
    const plan = validatePlan(
      { dataset: 'onboarding', metrics: ['application_count'], filters: [{ field: 'segment', op: 'in', value: ['retail', 'sme'] }] },
      MAX_ROWS,
    );
    expect(plan.filters[0]?.value).toEqual(['RETAIL', 'SME']);
  });

  it('rejects tables and fields that are not in the semantic catalog', () => {
    expect(rejectionDetails({ dataset: 'sqlite_master', metrics: ['application_count'] }).join()).toMatch(/dataset/);
    expect(rejectionDetails({ dataset: 'onboarding', metrics: ['total_value'] }).join()).toMatch(/not available/);
    expect(rejectionDetails({ dataset: 'onboarding', metrics: ['application_count'], dimensions: ['customer'] }).join()).toMatch(/not available/);
  });

  it('rejects SQL fragments smuggled into identifiers', () => {
    const details = rejectionDetails({
      dataset: 'onboarding',
      metrics: ['COUNT(*); DROP TABLE customers; --'],
      dimensions: ['branch'],
    });
    expect(details.join()).toMatch(/catalog identifier/);
  });

  it('rejects unknown properties such as a raw sql field', () => {
    const details = rejectionDetails({ dataset: 'onboarding', metrics: ['application_count'], sql: 'DELETE FROM customers' });
    expect(details.join()).toMatch(/unrecognized/i);
  });

  it('rejects values outside allowed enums, bad date formats, and mismatched operators', () => {
    const details = rejectionDetails({
      dataset: 'onboarding',
      metrics: ['application_count'],
      filters: [
        { field: 'segment', op: 'eq', value: 'VIP' },
        { field: 'date', op: 'gte', value: "2026-01-01' OR 1=1" },
        { field: 'segment', op: 'in', value: 'RETAIL' },
      ],
    });
    expect(details).toHaveLength(3);
  });

  it('rejects filters that make a rate metric meaningless', () => {
    const details = rejectionDetails({
      dataset: 'onboarding',
      metrics: ['rejection_rate'],
      dimensions: ['branch'],
      filters: [{ field: 'status', op: 'eq', value: 'REJECTED' }],
    });
    expect(details.join()).toMatch(/cannot filter on status/);
  });

  it('rejects limits above the configured maximum and sorting by unselected fields', () => {
    const details = rejectionDetails({
      dataset: 'transactions',
      metrics: ['total_value'],
      dimensions: ['customer'],
      sort: { field: 'avg_value', direction: 'desc' },
      limit: 10_000,
    });
    expect(details.some((d) => d.startsWith('limit'))).toBe(true);
    expect(details.some((d) => d.startsWith('sort'))).toBe(true);
  });
});
