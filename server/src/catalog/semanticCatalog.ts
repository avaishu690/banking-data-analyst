import type { ColumnType, DatasetInfo, ValueFormat } from '@bda/shared';

/**
 * Semantic layer: the only source of SQL fragments the compiler may use.
 * The planner (mock or LLM) can reference these ids but never supplies SQL itself.
 */

export const DATASET_IDS = ['onboarding', 'transactions', 'customers', 'branches'] as const;
export type DatasetId = (typeof DATASET_IDS)[number];

export type JoinId = 'customer' | 'branch';

export interface JoinDef {
  sql: string;
  requires?: JoinId;
}

export interface DimensionDef {
  label: string;
  expr: string;
  type: ColumnType;
  joins?: JoinId[];
  /** Can appear in GROUP BY. Non-groupable dimensions are filter-only (e.g. raw dates). */
  groupable: boolean;
  /** Supports gte / lte comparisons. */
  orderable?: boolean;
  allowedValues?: readonly string[];
  valuePattern?: RegExp;
  isTime?: boolean;
}

export interface MetricDef {
  label: string;
  expr: string;
  format: ValueFormat;
  /** Dimensions that must not be filtered when this metric is used (they would make it meaningless). */
  disallowFiltersOn?: string[];
}

export interface DatasetDef {
  id: DatasetId;
  label: string;
  description: string;
  from: string;
  /** Declaration order is the emission order, so dependencies must come first. */
  joins: Partial<Record<JoinId, JoinDef>>;
  dimensions: Record<string, DimensionDef>;
  metrics: Record<string, MetricDef>;
}

const SEGMENTS = ['RETAIL', 'SME', 'CORPORATE'] as const;
const REGIONS = ['NORTH', 'SOUTH', 'EAST', 'WEST'] as const;
const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;
const DATE_PATTERN = /^\d{4}-(0[1-9]|1[0-2])(-(0[1-9]|[12]\d|3[01]))?$/;

const rate = (alias: string, condition: string) =>
  `ROUND(100.0 * SUM(CASE WHEN ${alias}.${condition} THEN 1 ELSE 0 END) / COUNT(*), 2)`;

export const CATALOG: Record<DatasetId, DatasetDef> = {
  onboarding: {
    id: 'onboarding',
    label: 'Onboarding applications',
    description: 'Account and product onboarding applications with outcome, segment, product, channel and branch.',
    from: 'onboarding_applications a',
    joins: {
      branch: { sql: 'JOIN branches b ON b.id = a.branch_id' },
    },
    dimensions: {
      month: { label: 'Month', expr: "strftime('%Y-%m', a.submitted_at)", type: 'string', groupable: true, orderable: true, valuePattern: MONTH_PATTERN, isTime: true },
      date: { label: 'Submitted date', expr: 'a.submitted_at', type: 'string', groupable: false, orderable: true, valuePattern: DATE_PATTERN },
      segment: { label: 'Segment', expr: 'a.segment', type: 'string', groupable: true, allowedValues: SEGMENTS },
      product: { label: 'Product', expr: 'a.product', type: 'string', groupable: true, allowedValues: ['SAVINGS', 'CURRENT', 'LOAN', 'CARD'] },
      channel: { label: 'Channel', expr: 'a.channel', type: 'string', groupable: true, allowedValues: ['ONLINE', 'BRANCH', 'PARTNER'] },
      status: { label: 'Status', expr: 'a.status', type: 'string', groupable: true, allowedValues: ['APPROVED', 'REJECTED', 'PENDING'] },
      rejection_reason: { label: 'Rejection reason', expr: "COALESCE(a.rejection_reason, 'N/A')", type: 'string', groupable: true },
      branch: { label: 'Branch', expr: 'b.name', type: 'string', groupable: true, joins: ['branch'] },
      region: { label: 'Region', expr: 'b.region', type: 'string', groupable: true, joins: ['branch'], allowedValues: REGIONS },
    },
    metrics: {
      application_count: { label: 'Applications', expr: 'COUNT(*)', format: 'number' },
      approved_count: { label: 'Approved applications', expr: "SUM(CASE WHEN a.status = 'APPROVED' THEN 1 ELSE 0 END)", format: 'number' },
      rejected_count: { label: 'Rejected applications', expr: "SUM(CASE WHEN a.status = 'REJECTED' THEN 1 ELSE 0 END)", format: 'number' },
      rejection_rate: { label: 'Rejection rate', expr: rate('a', "status = 'REJECTED'"), format: 'percent', disallowFiltersOn: ['status', 'rejection_reason'] },
      approval_rate: { label: 'Approval rate', expr: rate('a', "status = 'APPROVED'"), format: 'percent', disallowFiltersOn: ['status', 'rejection_reason'] },
    },
  },

  transactions: {
    id: 'transactions',
    label: 'Transactions',
    description: 'Customer transactions (INR) with amount, type, channel and date, linked to customer and branch.',
    from: 'transactions t',
    joins: {
      customer: { sql: 'JOIN customers c ON c.id = t.customer_id' },
      branch: { sql: 'JOIN branches b ON b.id = c.branch_id', requires: 'customer' },
    },
    dimensions: {
      month: { label: 'Month', expr: "strftime('%Y-%m', t.txn_date)", type: 'string', groupable: true, orderable: true, valuePattern: MONTH_PATTERN, isTime: true },
      date: { label: 'Transaction date', expr: 't.txn_date', type: 'string', groupable: false, orderable: true, valuePattern: DATE_PATTERN },
      customer: { label: 'Customer', expr: 'c.name', type: 'string', groupable: true, joins: ['customer'] },
      segment: { label: 'Segment', expr: 'c.segment', type: 'string', groupable: true, joins: ['customer'], allowedValues: SEGMENTS },
      type: { label: 'Type', expr: 't.type', type: 'string', groupable: true, allowedValues: ['CREDIT', 'DEBIT'] },
      channel: { label: 'Channel', expr: 't.channel', type: 'string', groupable: true, allowedValues: ['ONLINE', 'BRANCH', 'ATM', 'UPI'] },
      branch: { label: 'Branch', expr: 'b.name', type: 'string', groupable: true, joins: ['branch'] },
      region: { label: 'Region', expr: 'b.region', type: 'string', groupable: true, joins: ['branch'], allowedValues: REGIONS },
    },
    metrics: {
      total_value: { label: 'Total transaction value', expr: 'ROUND(SUM(t.amount), 2)', format: 'currency' },
      transaction_count: { label: 'Transactions', expr: 'COUNT(*)', format: 'number' },
      avg_value: { label: 'Average transaction value', expr: 'ROUND(AVG(t.amount), 2)', format: 'currency' },
    },
  },

  customers: {
    id: 'customers',
    label: 'Customers',
    description: 'Customer master data with segment and home branch.',
    from: 'customers c',
    joins: {
      branch: { sql: 'JOIN branches b ON b.id = c.branch_id' },
    },
    dimensions: {
      month: { label: 'Month joined', expr: "strftime('%Y-%m', c.created_at)", type: 'string', groupable: true, orderable: true, valuePattern: MONTH_PATTERN, isTime: true },
      segment: { label: 'Segment', expr: 'c.segment', type: 'string', groupable: true, allowedValues: SEGMENTS },
      branch: { label: 'Branch', expr: 'b.name', type: 'string', groupable: true, joins: ['branch'] },
      region: { label: 'Region', expr: 'b.region', type: 'string', groupable: true, joins: ['branch'], allowedValues: REGIONS },
      city: { label: 'City', expr: 'b.city', type: 'string', groupable: true, joins: ['branch'] },
    },
    metrics: {
      customer_count: { label: 'Customers', expr: 'COUNT(*)', format: 'number' },
    },
  },

  branches: {
    id: 'branches',
    label: 'Branches',
    description: 'Branch network with city and region.',
    from: 'branches br',
    joins: {},
    dimensions: {
      region: { label: 'Region', expr: 'br.region', type: 'string', groupable: true, allowedValues: REGIONS },
      city: { label: 'City', expr: 'br.city', type: 'string', groupable: true },
    },
    metrics: {
      branch_count: { label: 'Branches', expr: 'COUNT(*)', format: 'number' },
    },
  },
};

export const EXAMPLE_QUESTIONS = [
  'Show monthly onboarding applications by customer segment',
  'Which branches have the highest rejection rate?',
  'Compare retail and SME onboarding volumes',
  'Show the top five customers by transaction value',
  'What is the total transaction value?',
  'Transaction value by channel',
] as const;

export function describeCatalog(): DatasetInfo[] {
  return Object.values(CATALOG).map((d) => ({
    id: d.id,
    label: d.label,
    description: d.description,
    metrics: Object.keys(d.metrics),
    dimensions: Object.keys(d.dimensions),
  }));
}
