import { describe, expect, it } from 'vitest';
import { buildMockPlan } from '../src/ai/mockPlanner';

describe('mock planner', () => {
  it.each([
    ['Show monthly onboarding applications by customer segment', { dataset: 'onboarding', metrics: ['application_count'], dimensions: ['month', 'segment'] }],
    ['Which branches have the highest rejection rate?', { dataset: 'onboarding', metrics: ['rejection_rate'], dimensions: ['branch'], sort: { field: 'rejection_rate', direction: 'desc' } }],
    ['Compare retail and SME onboarding volumes', { dataset: 'onboarding', dimensions: ['segment'], filters: [{ field: 'segment', op: 'in', value: ['RETAIL', 'SME'] }] }],
    ['Show the top five customers by transaction value', { dataset: 'transactions', metrics: ['total_value'], dimensions: ['customer'], limit: 5 }],
  ])('plans "%s"', (question, expected) => {
    const outcome = buildMockPlan(question);
    expect(outcome.kind).toBe('plan');
    if (outcome.kind === 'plan') expect(outcome.plan).toMatchObject(expected);
  });

  it('refuses write intents and unrelated questions', () => {
    expect(buildMockPlan('Delete all rejected applications').kind).toBe('unsupported');
    expect(buildMockPlan('What is the capital of France?').kind).toBe('unsupported');
  });
});
