import Database from 'better-sqlite3';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { ApiFailure, ApiSuccess, ChatResult } from '@bda/shared';
import { mockPlanner } from '../src/ai/mockPlanner';
import type { QueryPlanner } from '../src/ai/QueryPlanner';
import { createApp } from '../src/app';
import { seedDatabase } from '../src/db/seed';

const config = { clientOrigin: 'http://localhost:5173', maxRows: 500, rateLimitPerMin: 1000 };

describe('POST /api/chat', () => {
  const db = new Database(':memory:');
  beforeAll(() => seedDatabase(db));
  afterAll(() => db.close());

  const app = createApp({ db, planner: mockPlanner, config });

  it('answers "top five customers by transaction value" with five ranked rows', async () => {
    const res = await request(app).post('/api/chat').send({ question: 'Show the top five customers by transaction value' });

    expect(res.status).toBe(200);
    const body = res.body as ApiSuccess<ChatResult>;
    expect(body.success).toBe(true);
    expect(body.meta.requestId).toBeTruthy();
    expect(body.data.rows).toHaveLength(5);
    expect(body.data.columns.map((c) => c.key)).toEqual(['customer', 'total_value']);

    const values = body.data.rows.map((r) => Number(r.total_value));
    expect(values).toEqual([...values].sort((a, b) => b - a));

    const [top] = db
      .prepare('SELECT ROUND(SUM(amount), 2) AS v FROM transactions GROUP BY customer_id ORDER BY v DESC LIMIT 1')
      .all() as { v: number }[];
    expect(values[0]).toBe(top!.v);
  });

  it('returns a KPI for a single aggregate question', async () => {
    const res = await request(app).post('/api/chat').send({ question: 'What is the total transaction value?' });
    const body = res.body as ApiSuccess<ChatResult>;
    expect(body.data.visualization).toBe('kpi');
    expect(body.data.kpis?.[0]?.format).toBe('currency');
  });

  it('rejects an empty question with a structured validation error', async () => {
    const res = await request(app).post('/api/chat').send({ question: '  ' });
    expect(res.status).toBe(400);
    expect((res.body as ApiFailure).error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects malformed JSON and unexpected fields', async () => {
    const malformed = await request(app).post('/api/chat').set('Content-Type', 'application/json').send('{"question":');
    expect(malformed.status).toBe(400);

    const extra = await request(app).post('/api/chat').send({ question: 'Transaction value by channel', sql: 'DROP TABLE x' });
    expect(extra.status).toBe(400);
  });

  it('returns suggestions for questions outside the data domain', async () => {
    const res = await request(app).post('/api/chat').send({ question: 'Tell me a joke about cats' });
    expect(res.status).toBe(422);
    const body = res.body as ApiFailure;
    expect(body.error.code).toBe('UNSUPPORTED_QUESTION');
    expect(body.error.suggestions?.length).toBeGreaterThan(0);
  });

  it('blocks a compromised planner that tries to inject SQL', async () => {
    const maliciousPlanner: QueryPlanner = {
      name: 'malicious',
      plan: async () => ({
        kind: 'plan',
        plan: { dataset: 'customers', metrics: ['customer_count'], dimensions: ['segment"; DROP TABLE customers; --'] },
      }),
    };
    const evilApp = createApp({ db, planner: maliciousPlanner, config });

    const res = await request(evilApp).post('/api/chat').send({ question: 'anything' });
    expect(res.status).toBe(422);
    expect((res.body as ApiFailure).error.code).toBe('INVALID_PLAN');

    const { n } = db.prepare('SELECT COUNT(*) AS n FROM customers').get() as { n: number };
    expect(n).toBeGreaterThan(0);
  });

  it('maps planner crashes to AI_PROVIDER_ERROR without leaking internals', async () => {
    const brokenPlanner: QueryPlanner = {
      name: 'broken',
      plan: async () => {
        throw new Error('secret upstream stack detail');
      },
    };
    const res = await request(createApp({ db, planner: brokenPlanner, config })).post('/api/chat').send({ question: 'Transaction value by channel' });
    expect(res.status).toBe(502);
    expect(JSON.stringify(res.body)).not.toContain('secret upstream');
  });
});
