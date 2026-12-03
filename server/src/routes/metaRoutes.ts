import { Router } from 'express';
import type { Database } from 'better-sqlite3';
import type { DatasetsResponse } from '@bda/shared';
import { describeCatalog, EXAMPLE_QUESTIONS } from '../catalog/semanticCatalog';
import { sendFailure, sendSuccess } from '../http/respond';

export function metaRoutes(db: Database, plannerName: string): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    try {
      db.prepare('SELECT 1').get();
      sendSuccess(res, { status: 'ok' });
    } catch {
      sendFailure(res, 503, { code: 'INTERNAL_ERROR', message: 'Database unavailable.' });
    }
  });

  router.get('/datasets', (_req, res) => {
    const body: DatasetsResponse = {
      datasets: describeCatalog(),
      exampleQuestions: [...EXAMPLE_QUESTIONS],
      planner: plannerName,
    };
    sendSuccess(res, body);
  });

  return router;
}
