import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { loadConfig } from '../config/env';
import { SEED_COUNTS, seedDatabase } from './seed';

const config = loadConfig();
mkdirSync(dirname(config.dbPath), { recursive: true });

const db = new Database(config.dbPath);
db.pragma('journal_mode = WAL');
seedDatabase(db);
db.close();

console.log(`Seeded ${config.dbPath}:`, SEED_COUNTS);
