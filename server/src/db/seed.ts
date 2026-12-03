import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Database } from 'better-sqlite3';

const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));

/** Deterministic PRNG (mulberry32) so every seed produces identical data. */
function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (min: number, max: number): number => Math.floor(next() * (max - min + 1)) + min;
  const pick = <T>(items: readonly T[]): T => items[Math.floor(next() * items.length)] as T;
  const weighted = <T>(items: readonly (readonly [T, number])[]): T => {
    const total = items.reduce((sum, [, w]) => sum + w, 0);
    let roll = next() * total;
    for (const [item, weight] of items) {
      roll -= weight;
      if (roll <= 0) return item;
    }
    return items[items.length - 1]![0];
  };
  return { next, int, pick, weighted };
}

type Segment = 'RETAIL' | 'SME' | 'CORPORATE';

interface BranchSeed {
  name: string;
  city: string;
  region: 'NORTH' | 'SOUTH' | 'EAST' | 'WEST';
  /** Base probability that an application at this branch is rejected. */
  rejectionBias: number;
}

const BRANCHES: readonly BranchSeed[] = [
  { name: 'Mumbai Fort', city: 'Mumbai', region: 'WEST', rejectionBias: 0.12 },
  { name: 'Pune Camp', city: 'Pune', region: 'WEST', rejectionBias: 0.18 },
  { name: 'Delhi Connaught Place', city: 'New Delhi', region: 'NORTH', rejectionBias: 0.15 },
  { name: 'Jaipur MI Road', city: 'Jaipur', region: 'NORTH', rejectionBias: 0.31 },
  { name: 'Bengaluru MG Road', city: 'Bengaluru', region: 'SOUTH', rejectionBias: 0.1 },
  { name: 'Chennai T Nagar', city: 'Chennai', region: 'SOUTH', rejectionBias: 0.22 },
  { name: 'Kolkata Park Street', city: 'Kolkata', region: 'EAST', rejectionBias: 0.27 },
  { name: 'Bhubaneswar Saheed Nagar', city: 'Bhubaneswar', region: 'EAST', rejectionBias: 0.2 },
];

const FIRST_NAMES = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Ananya', 'Vikram', 'Isha', 'Arjun', 'Kavya', 'Nikhil', 'Priya', 'Siddharth', 'Tara', 'Yash', 'Zoya'] as const;
const LAST_NAMES = ['Sharma', 'Iyer', 'Patel', 'Reddy', 'Banerjee', 'Gupta', 'Nair', 'Khan', 'Mehta', 'Das', 'Rao', 'Singh'] as const;
const COMPANY_PREFIXES = ['Apex', 'Lotus', 'Saffron', 'Indus', 'Nimbus', 'Vertex', 'Coral', 'Monsoon', 'Granite', 'Peacock'] as const;
const COMPANY_SUFFIXES = ['Traders', 'Logistics', 'Textiles', 'Foods', 'Technologies', 'Pharma', 'Exports', 'Motors'] as const;
const REJECTION_REASONS = ['KYC_MISMATCH', 'LOW_CREDIT_SCORE', 'INCOMPLETE_DOCUMENTS', 'SANCTIONS_HIT', 'POLICY_DECLINE'] as const;

/** Data window: Dec 2025 to Nov 2026 inclusive (12 months). */
const WINDOW_START = Date.UTC(2025, 11, 1);
const WINDOW_END = Date.UTC(2026, 10, 30);

export const SEED_COUNTS = { branches: BRANCHES.length, customers: 240, applications: 1500, transactions: 4000 } as const;

function isoDate(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function seedDatabase(db: Database, seed = 42): void {
  const rnd = createRandom(seed);
  const randomDate = () => isoDate(WINDOW_START + rnd.next() * (WINDOW_END - WINDOW_START));

  db.exec(readFileSync(SCHEMA_PATH, 'utf8'));

  const insertBranch = db.prepare('INSERT INTO branches (id, name, city, region, opened_on) VALUES (?, ?, ?, ?, ?)');
  const insertCustomer = db.prepare('INSERT INTO customers (id, name, segment, branch_id, created_at) VALUES (?, ?, ?, ?, ?)');
  const insertApplication = db.prepare(
    `INSERT INTO onboarding_applications
       (id, customer_id, branch_id, segment, product, channel, status, rejection_reason, submitted_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertTransaction = db.prepare(
    'INSERT INTO transactions (id, customer_id, amount, currency, type, channel, txn_date) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );

  const run = db.transaction(() => {
    BRANCHES.forEach((b, i) => insertBranch.run(i + 1, b.name, b.city, b.region, `20${10 + i}-04-01`));

    const customers: { id: number; segment: Segment; branchId: number }[] = [];
    for (let id = 1; id <= SEED_COUNTS.customers; id++) {
      const segment = rnd.weighted<Segment>([['RETAIL', 65], ['SME', 25], ['CORPORATE', 10]]);
      const name =
        segment === 'RETAIL'
          ? `${rnd.pick(FIRST_NAMES)} ${rnd.pick(LAST_NAMES)}`
          : `${rnd.pick(COMPANY_PREFIXES)} ${rnd.pick(COMPANY_SUFFIXES)} ${segment === 'CORPORATE' ? 'Ltd' : 'Pvt Ltd'}`;
      const branchId = rnd.int(1, BRANCHES.length);
      insertCustomer.run(id, `${name} #${id}`, segment, branchId, randomDate());
      customers.push({ id, segment, branchId });
    }

    for (let id = 1; id <= SEED_COUNTS.applications; id++) {
      const customer = rnd.pick(customers);
      const branch = BRANCHES[customer.branchId - 1]!;
      const segmentPenalty = customer.segment === 'SME' ? 0.06 : customer.segment === 'CORPORATE' ? -0.04 : 0;
      const roll = rnd.next();
      const rejectP = branch.rejectionBias + segmentPenalty;
      const status = roll < rejectP ? 'REJECTED' : roll < rejectP + 0.08 ? 'PENDING' : 'APPROVED';
      const product =
        customer.segment === 'RETAIL'
          ? rnd.weighted([['SAVINGS', 45], ['CARD', 30], ['LOAN', 20], ['CURRENT', 5]] as const)
          : rnd.weighted([['CURRENT', 55], ['LOAN', 35], ['CARD', 10]] as const);
      insertApplication.run(
        id,
        customer.id,
        customer.branchId,
        customer.segment,
        product,
        rnd.weighted([['ONLINE', 55], ['BRANCH', 35], ['PARTNER', 10]] as const),
        status,
        status === 'REJECTED' ? rnd.pick(REJECTION_REASONS) : null,
        randomDate(),
      );
    }

    const amountRange: Record<Segment, [number, number]> = {
      RETAIL: [200, 75_000],
      SME: [5_000, 600_000],
      CORPORATE: [50_000, 5_000_000],
    };
    for (let id = 1; id <= SEED_COUNTS.transactions; id++) {
      const customer = rnd.pick(customers);
      const [min, max] = amountRange[customer.segment];
      const amount = Math.round((min + rnd.next() ** 2 * (max - min)) * 100) / 100;
      insertTransaction.run(
        id,
        customer.id,
        amount,
        'INR',
        rnd.weighted([['DEBIT', 60], ['CREDIT', 40]] as const),
        customer.segment === 'RETAIL'
          ? rnd.weighted([['UPI', 45], ['ONLINE', 25], ['ATM', 20], ['BRANCH', 10]] as const)
          : rnd.weighted([['ONLINE', 70], ['BRANCH', 25], ['UPI', 5]] as const),
        randomDate(),
      );
    }
  });

  run();
}
