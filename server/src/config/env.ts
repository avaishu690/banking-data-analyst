import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const SERVER_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const REPO_ENV = resolve(SERVER_ROOT, '../.env');

const optionalString = z
  .string()
  .optional()
  .transform((v) => v?.trim() || undefined);

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  DB_PATH: z.string().min(1).default('./data/bank.db'),
  AI_PROVIDER: z.enum(['auto', 'mock', 'llm']).default('auto'),
  LLM_BASE_URL: z.url().default('https://api.openai.com/v1'),
  LLM_API_KEY: optionalString,
  LLM_MODEL: optionalString,
  LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(20_000),
  MAX_ROWS: z.coerce.number().int().min(1).max(5000).default(500),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(30),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export interface LlmConfig {
  baseUrl: string;
  apiKey: string;
  model: string;
  timeoutMs: number;
}

export interface AppConfig {
  port: number;
  clientOrigin: string;
  dbPath: string;
  /** Resolved provider: "auto" becomes "llm" when an API key and model are configured, otherwise "mock". */
  aiProvider: 'mock' | 'llm';
  llm?: LlmConfig;
  maxRows: number;
  rateLimitPerMin: number;
  isProduction: boolean;
}

export function loadConfig(): AppConfig {
  if (existsSync(REPO_ENV)) dotenv.config({ path: REPO_ENV, quiet: true });

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration:\n${z.prettifyError(parsed.error)}`);
  }
  const env = parsed.data;

  const llm: LlmConfig | undefined =
    env.LLM_API_KEY && env.LLM_MODEL
      ? { baseUrl: env.LLM_BASE_URL.replace(/\/+$/, ''), apiKey: env.LLM_API_KEY, model: env.LLM_MODEL, timeoutMs: env.LLM_TIMEOUT_MS }
      : undefined;

  if (env.AI_PROVIDER === 'llm' && !llm) {
    throw new Error('AI_PROVIDER=llm requires LLM_API_KEY and LLM_MODEL to be set.');
  }

  return {
    port: env.PORT,
    clientOrigin: env.CLIENT_ORIGIN,
    dbPath: resolve(SERVER_ROOT, env.DB_PATH),
    aiProvider: env.AI_PROVIDER === 'mock' || !llm ? 'mock' : 'llm',
    llm,
    maxRows: env.MAX_ROWS,
    rateLimitPerMin: env.RATE_LIMIT_PER_MIN,
    isProduction: env.NODE_ENV === 'production',
  };
}
