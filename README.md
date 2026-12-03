# Conversational Data Analyst

Ask business questions in plain English over synthetic banking data and get back a textual answer, a KPI card, a table, or a bar/line chart. Every result can be copied as text, CSV, JSON or a PNG image.

> "Which branches have the highest rejection rate?" → *Kolkata Park Street ranks highest for rejection rate at 34.97%, followed by Jaipur MI Road (33.33%)…* plus a bar chart, a table, and the exact SQL that ran.

## Quick start

Requirements: Node.js 20+ (tested on 22) and npm 10+.

```bash
npm install            # installs all workspaces
cp .env.example .env   # optional; defaults work out of the box
npm run db:seed        # creates server/data/bank.db with synthetic data
npm run dev            # API on :4000, web app on :5173
```

Open http://localhost:5173 (Vite picks the next free port if 5173 is taken).

### Using a real LLM

The app works offline with the mock planner. To use a real model, set these in `.env` and restart `npm run dev`:

```bash
LLM_BASE_URL=https://api.bazaarlink.ai/v1   # any OpenAI-compatible /chat/completions endpoint
LLM_API_KEY=<your key>
LLM_MODEL=qwen/qwen3.7-flash
```

With `AI_PROVIDER=auto` (the default), the LLM is used whenever a key and model are present. The header badge shows the active planner (for example `AI: llm:qwen/qwen3.7-flash (fallback: mock)`), and "Show generated query" shows which planner produced each answer.

| Script | Purpose |
|---|---|
| `npm run dev` | Run API (tsx watch) and client (Vite) together |
| `npm run db:seed` | Recreate the SQLite database from `schema.sql` + deterministic seed |
| `npm test` | Server tests (Vitest + Supertest) and client tests |
| `npm run typecheck` | Strict `tsc` across shared, server and client |
| `npm run build` | Production build of the client |

## Architecture

```
banking-data-analyst/
├── shared/   @bda/shared – API contract types + value formatting used by both sides
├── server/   Express + better-sqlite3 API
│   └── src/
│       ├── ai/          QueryPlanner interface, LLM planner (OpenAI-compatible), mock planner, fallback
│       ├── catalog/     Semantic catalog: the allowlist of datasets, metrics, dimensions, joins
│       ├── query/       planSchema (Zod) → planValidator → sqlCompiler → executor
│       ├── services/    chatService (orchestration) + resultFormatter (answer text, chart data)
│       ├── routes/      POST /api/chat, GET /api/datasets, GET /api/health
│       ├── http/        Response envelope, request ids, central error handler
│       ├── db/          schema.sql, seed.ts, seedCli.ts
│       └── config/      Zod-validated environment
└── client/   React 19 + Vite + Recharts
    └── src/
        ├── api/         Typed fetch wrapper
        ├── hooks/       useChat (message state, abort handling)
        ├── components/  chat/ (window, input, bubbles) and results/ (KPI, table, chart, copy menu)
        └── utils/       CSV/JSON export, clipboard (text + PNG)
```

### Request flow

```
question ─► Zod request validation ─► QueryPlanner (mock / LLM) ─► candidate QueryPlan (untrusted JSON)
        ─► planValidator (catalog allowlist) ─► sqlCompiler (parameterised SELECT)
        ─► executor (read-only connection, reader-statement check) ─► resultFormatter ─► ApiResponse<ChatResult>
```

**Key design decision: the AI never writes SQL.** The planner only produces a small JSON plan (`dataset`, `metrics`, `dimensions`, `filters`, `sort`, `limit`, `visualization`) that references catalog identifiers. The server validates the plan against the semantic catalog and builds the SQL itself from fixed fragments. All values go in as bound parameters. Swapping the mock for a real LLM changes only the planner; the safety guarantees stay the same.

### LLM planner

- `server/src/ai/catalogPrompt.ts` generates the system prompt **from the semantic catalog**, so the model only sees identifiers the validator accepts, plus output rules and few-shot examples.
- `server/src/ai/llmPlanner.ts` calls `POST {LLM_BASE_URL}/chat/completions` with `temperature: 0` and a timeout. It strips `<think>` tags and markdown fences, then parses the JSON response (`{"kind":"plan",...}` or `{"kind":"unsupported","reason":...}`).
- **Self-repair:** if the plan fails validation, the validator's error messages are sent back to the model once so it can correct itself.
- **Graceful degradation:** `fallbackPlanner.ts` switches to the mock planner if the LLM times out, returns an HTTP error or produces unusable output, so the user still gets an answer.
- The chat service **re-validates every plan**, whichever planner produced it. A prompt-injected or hallucinated plan cannot reach the database.
- The answer text is generated from the actual query results, not by the model, so the numbers can't be hallucinated.

Defence in depth for database access:
1. Strict Zod schema (unknown keys rejected, identifiers restricted to `[a-z0-9_]`).
2. Catalog validation (dataset/metric/dimension must exist; enum and date-format checks on filter values; row limit ≤ `MAX_ROWS`).
3. SQL compiled only from catalog fragments; values are `?` parameters.
4. The executor refuses anything that is not a read-only `SELECT` (`statement.reader`).
5. The API opens SQLite with `readonly: true`, so writes are impossible at the driver level.

### API

All responses use one envelope:

```ts
{ success: true,  data: T, meta: { requestId, durationMs } }
{ success: false, error: { code, message, suggestions?, details? }, meta: { requestId, durationMs } }
```

`POST /api/chat` with `{ "question": string (3–500 chars) }` returns a `ChatResult` (`answer`, `visualization`, `columns`, `rows`, optional `kpis` and `chart`, the executed `query`, and `truncated`). Error codes: `VALIDATION_ERROR` (400), `UNSUPPORTED_QUESTION` (422, with suggested questions), `INVALID_PLAN` (422), `QUERY_FAILED` (500), `AI_PROVIDER_ERROR` (502), `RATE_LIMITED` (429), `PAYLOAD_TOO_LARGE` (413), `NOT_FOUND`, `INTERNAL_ERROR`.

### Data model (synthetic)

`server/src/db/schema.sql` and `server/src/db/seed.ts` define four tables covering three logically distinct datasets:

| Table | Rows | Notes |
|---|---|---|
| `branches` | 8 | Indian cities, region; each has a different underlying rejection bias |
| `customers` | 240 | RETAIL / SME / CORPORATE segments, home branch |
| `onboarding_applications` | 1,500 | product, channel, status, rejection reason; Dec 2025 – Nov 2026 |
| `transactions` | 4,000 | INR amounts scaled by segment, type, channel |

The seed uses a fixed-seed PRNG, so data and test expectations are reproducible.

### Questions you can ask (mock planner)

- Show monthly onboarding applications by customer segment *(line chart)*
- Which branches have the highest rejection rate? *(bar chart)*
- Compare retail and SME onboarding volumes *(bar chart)*
- Show the top five customers by transaction value *(ranked bar + table)*
- What is the total transaction value? *(KPI)*
- Transaction value by channel / Average transaction value by region / Approval rate by product / Rejected applications by reason / Customers by city / Onboarding applications in 2026 as a table

## Assumptions

- All data is synthetic; currency is INR; dates are stored as ISO strings.
- English-language questions; one question per request (no conversational memory or follow-ups like "and for SME?").
- A real LLM (any OpenAI-compatible endpoint) is used when configured; the mock planner keeps the app runnable and deterministic without API keys and serves as the fallback.
- Single-user/demo deployment: no authentication.

## Completed functionality

- Chat UI with suggested questions, loading state, clear conversation and an "API unreachable" banner.
- Natural language → dataset selection → validated plan → parameterised SQL → execution.
- Real LLM planner (OpenAI-compatible, e.g. BazaarLink + Qwen) with a catalog-generated prompt, a self-repair retry, and automatic fallback to the mock planner.
- Text answers, KPI cards, tables, bar charts and line charts (including multi-series pivots), with a view switcher.
- Copy answer, copy data as CSV (with formula-injection protection) or JSON, and copy the visual as PNG (falls back to download).
- Generated SQL and parameters shown for transparency.
- Graceful handling of empty, oversized, malformed, off-topic and write-intent questions, planner failures and query failures.
- Helmet headers, restricted CORS, rate limiting, 10 KB body limit, request ids, no stack traces in responses.
- 32 automated tests, including an integration test where a compromised planner attempts SQL injection, and LLM planner tests against a stubbed HTTP endpoint (no key needed).

## Known limitations

- The mock planner is keyword-based: unusual phrasing, synonyms, relative dates ("last quarter") and multi-step questions are not understood. The LLM planner handles these much better, but its quality depends on the chosen model, and it adds latency (one or two API calls per question).
- There's no automated evaluation suite measuring LLM plan accuracy yet.
- Only aggregates defined in the catalog can be answered (no ad-hoc calculations or row-level drill-downs).
- No conversation context, auth, persistence of chat history, or user-level data permissions.
- The server runs TypeScript via `tsx` rather than a compiled build.
- SQLite has no per-query timeout; large datasets would need a server database with statement timeouts.

## Productionising

- **LLM planner:** use provider-native structured output (a JSON schema generated from `queryPlanSchema`) where supported; add an evaluation suite of question → expected-plan pairs run in CI; and add token and cost monitoring, response caching, and a circuit breaker around the provider.
- **Data:** PostgreSQL / SQL Server read replica, a dedicated read-only DB role, statement timeouts, row-level security per user/branch, and a curated reporting schema or views behind the catalog.
- **Security:** SSO/OAuth with role-based dataset access, secrets in a vault, a WAF, PII masking in results and logs, and prompt-injection screening on questions.
- **Operations:** structured logging (pino) with request ids, an audit trail of question → plan → SQL → row count, metrics and tracing (OpenTelemetry), result caching, Docker images, CI running typecheck + tests + lint, and IaC-based deployment.
- **Product:** conversational follow-ups, saved/shared analyses, dashboard pinning, and user feedback on answers to improve the planner.

## AI tools used and personal decisions

- **Tools:** Cursor (AI agent mode) was used to scaffold and generate most of the code, tests and this README. All output was reviewed, run and tested locally.
- **Decisions I made:**
  - Chose this assignment (Conversational Data Analyst) and the stack: React + Vite, Express, SQLite, Recharts, npm workspaces with a shared types package.
  - Reviewed the AI-proposed architecture before any code was written and approved the **structured query plan + semantic catalog** approach instead of letting the AI generate raw SQL, as the control the brief asks for.
  - Chose a deterministic **mock AI** behind a `QueryPlanner` interface so the solution runs without keys, then added a **real LLM** (BazaarLink, Qwen) behind the same interface, with fallback to the mock.
  - Defined the safety layers (read-only connection, allowlist, parameterisation, row cap) and the error/response contract.
  - Verified behaviour manually in the browser and through the automated tests, including the SQL-injection scenario.
