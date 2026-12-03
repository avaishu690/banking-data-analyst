import { existsSync } from 'node:fs';
import Database from 'better-sqlite3';
import { createPlanner } from './ai';
import { createApp } from './app';
import { loadConfig } from './config/env';

const config = loadConfig();

if (!existsSync(config.dbPath)) {
  console.error(`Database not found at ${config.dbPath}. Run "npm run db:seed" first.`);
  process.exit(1);
}

// The API only ever reads; opening read-only makes writes impossible at the driver level.
const db = new Database(config.dbPath, { readonly: true, fileMustExist: true });
const planner = createPlanner(config.aiProvider);
const app = createApp({ db, planner, config });

const server = app.listen(config.port, () => {
  console.log(`API listening on http://localhost:${config.port} (planner: ${planner.name})`);
});

const shutdown = () => {
  server.close(() => {
    db.close();
    process.exit(0);
  });
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
