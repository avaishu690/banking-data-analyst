import { CATALOG, type DatasetId } from '../catalog/semanticCatalog';
import type { QueryPlan } from '../query/planSchema';
import type { PlannerOutcome, QueryPlanner } from './QueryPlanner';

/**
 * Deterministic, rule-based stand-in for an LLM planner. It maps keywords in the
 * question to catalog ids and emits the same JSON shape an LLM would be asked to produce.
 */

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
};
const SEGMENT_WORDS: Record<string, string> = { retail: 'RETAIL', sme: 'SME', smes: 'SME', corporate: 'CORPORATE' };
const WRITE_INTENT = /\b(delete|drop|update|insert|truncate|alter|remove|modify|create|grant|replace)\b/;

type Matcher = (pattern: RegExp) => boolean;

function detectDataset(has: Matcher): DatasetId | null {
  const onboarding = has(/\b(onboard\w*|applications?|applicants?|rejections?|rejected|approvals?|approved|pending)\b/);
  const transactions = has(/\b(transactions?|txns?|spend\w*|payments?|transfers?|debits?|credits?|upi|atm|transaction value|amount)\b/);
  const customers = has(/\b(customers?|clients?)\b/);

  if (transactions && !onboarding) return 'transactions';
  if (onboarding) return 'onboarding';
  if (customers && has(/\b(top|largest|biggest|value|revenue)\b/)) return 'transactions';
  if (customers) return 'customers';
  if (has(/\b(branch(es)?)\b/) && has(/\b(how many|number of|count|list)\b/)) return 'branches';
  return null;
}

function detectMetric(dataset: DatasetId, has: Matcher): string {
  switch (dataset) {
    case 'onboarding':
      if (has(/\b(rejection|reject\w*) rates?\b/) || (has(/\brates?\b/) && has(/\breject/))) return 'rejection_rate';
      if (has(/\b(approval|approv\w*) rates?\b/) || (has(/\brates?\b/) && has(/\bapprov/))) return 'approval_rate';
      if (has(/\b(rejected|rejections)\b/)) return 'rejected_count';
      if (has(/\b(approved|approvals)\b/)) return 'approved_count';
      return 'application_count';
    case 'transactions':
      if (has(/\b(average|avg|mean)\b/)) return 'avg_value';
      if (has(/\b(how many|number of|count)\b/)) return 'transaction_count';
      return 'total_value';
    case 'customers':
      return 'customer_count';
    case 'branches':
      return 'branch_count';
  }
}

function detectDimensions(dataset: DatasetId, has: Matcher, segmentsMentioned: string[]): string[] {
  const available = CATALOG[dataset].dimensions;
  const candidates: [string, boolean][] = [
    ['month', has(/\b(monthly|by month|per month|each month|month on month|trend\w*|over time)\b/)],
    ['customer', has(/\b(customers?|clients?)\b/) && has(/\b(top|bottom|which|by customer|per customer|largest|biggest)\b/)],
    ['branch', has(/\bbranch(es)?\b/)],
    ['segment', has(/\bsegments?\b/) || segmentsMentioned.length > 1],
    ['region', has(/\bregion(s|al)?\b/)],
    ['product', has(/\bproducts?\b/)],
    ['channel', has(/\bchannels?\b/)],
    ['status', has(/\b(by status|statuses|status)\b/)],
    ['rejection_reason', has(/\breasons?\b/)],
    ['type', has(/\b(by type|credit vs debit|debit vs credit)\b/)],
    ['city', has(/\b(city|cities)\b/)],
  ];
  return candidates
    .filter(([id, matched]) => matched && available[id]?.groupable)
    .map(([id]) => id)
    .slice(0, 2);
}

function detectLimit(text: string): { limit: number; direction: 'asc' | 'desc' } | null {
  const match = /\b(top|bottom|first|last)\s+(\d{1,3}|one|two|three|four|five|six|seven|eight|nine|ten)\b/.exec(text);
  if (!match) return null;
  const raw = match[2]!;
  const limit = NUMBER_WORDS[raw] ?? Number.parseInt(raw, 10);
  return { limit, direction: match[1] === 'bottom' ? 'asc' : 'desc' };
}

export function buildMockPlan(question: string): PlannerOutcome {
  const text = ` ${question.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ')} `;
  const has: Matcher = (pattern) => pattern.test(text);

  if (has(WRITE_INTENT)) {
    return { kind: 'unsupported', reason: 'This assistant is read-only and can only answer analytical questions.' };
  }

  const dataset = detectDataset(has);
  if (!dataset) {
    return {
      kind: 'unsupported',
      reason: "I couldn't match that question to the available banking data (onboarding applications, transactions, customers, branches).",
    };
  }

  const metric = detectMetric(dataset, has);
  const segmentsMentioned = [
    ...new Set(Object.entries(SEGMENT_WORDS).filter(([w]) => has(new RegExp(`\\b${w}\\b`))).map(([, v]) => v)),
  ];
  const dimensions = detectDimensions(dataset, has, segmentsMentioned);
  const filters: QueryPlan['filters'] = [];

  if (segmentsMentioned.length > 0 && CATALOG[dataset].dimensions.segment) {
    filters.push(
      segmentsMentioned.length === 1
        ? { field: 'segment', op: 'eq', value: segmentsMentioned[0]! }
        : { field: 'segment', op: 'in', value: segmentsMentioned },
    );
  }

  const year = /\b(20\d{2})\b/.exec(text)?.[1];
  if (year && CATALOG[dataset].dimensions.date) {
    filters.push({ field: 'date', op: 'gte', value: `${year}-01-01` }, { field: 'date', op: 'lte', value: `${year}-12-31` });
  }

  if (dataset === 'onboarding' && metric === 'application_count' && !dimensions.includes('status') && has(/\bpending\b/)) {
    filters.push({ field: 'status', op: 'eq', value: 'PENDING' });
  }
  if (dimensions.includes('rejection_reason')) {
    filters.push({ field: 'status', op: 'eq', value: 'REJECTED' });
  }

  const plan: QueryPlan = { dataset, metrics: [metric], dimensions, filters };

  const top = detectLimit(text);
  if (top && dimensions.length > 0) {
    plan.limit = top.limit;
    plan.sort = { field: metric, direction: top.direction };
  } else if (dimensions.length > 0 && !dimensions.includes('month')) {
    if (has(/\b(highest|most|largest|biggest|best|maximum|max)\b/)) plan.sort = { field: metric, direction: 'desc' };
    else if (has(/\b(lowest|least|smallest|fewest|worst|minimum|min)\b/)) plan.sort = { field: metric, direction: 'asc' };
  }

  if (has(/\b(table|list|tabular)\b/)) plan.visualization = 'table';
  else if (has(/\b(line chart|line graph|trend\w*)\b/)) plan.visualization = 'line';
  else if (has(/\b(bar chart|bar graph|compare|comparison|versus|vs)\b/)) plan.visualization = 'bar';

  return { kind: 'plan', plan };
}

export const mockPlanner: QueryPlanner = {
  name: 'mock',
  plan: async (question) => buildMockPlan(question),
};
