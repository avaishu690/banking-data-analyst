import type { Database } from 'better-sqlite3';
import type { DataRow } from '@bda/shared';
import { Errors } from '../errors/AppError';
import type { CompiledQuery } from './sqlCompiler';

/** Executes a compiled query, refusing anything that is not a read-only statement. */
export function executeQuery(db: Database, query: CompiledQuery): DataRow[] {
  let statement;
  try {
    statement = db.prepare(query.sql);
  } catch (error) {
    throw Errors.queryFailed(error);
  }

  if (!statement.reader || !/^SELECT\s/i.test(query.sql)) {
    throw Errors.queryFailed(new Error('Refused to execute a non read-only statement'));
  }

  try {
    return statement.all(...query.params) as DataRow[];
  } catch (error) {
    throw Errors.queryFailed(error);
  }
}
