import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const SERVER_ROOT = fileURLToPath(new URL('../../', import.meta.url));
const REPO_ENV = resolve(SERVER_ROOT, '../.env');

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  DB_PATH: z.string().min(1).default('./data/bank.db'),
  AI_PROVIDER: z.enum(['mock']).default('mock'),
  MAX_ROWS: z.coerce.number().int().min(1).max(5000).default(500),
  RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(30),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
});

export interface AppConfig {
  port: number;
  clientOrigin: string;
  dbPath: string;
  aiProvider: 'mock';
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
  return {
    port: env.PORT,
    clientOrigin: env.CLIENT_ORIGIN,
    dbPath: resolve(SERVER_ROOT, env.DB_PATH),
    aiProvider: env.AI_PROVIDER,
    maxRows: env.MAX_ROWS,
    rateLimitPerMin: env.RATE_LIMIT_PER_MIN,
    isProduction: env.NODE_ENV === 'production',
  };
}
