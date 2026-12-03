import express, { type Express } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import type { Database } from 'better-sqlite3';
import type { QueryPlanner } from './ai';
import type { AppConfig } from './config/env';
import { errorHandler, notFoundHandler } from './http/errorHandler';
import { requestContext, sendFailure } from './http/respond';
import { chatRoutes } from './routes/chatRoutes';
import { metaRoutes } from './routes/metaRoutes';
import { createChatService } from './services/chatService';

export interface AppDeps {
  db: Database;
  planner: QueryPlanner;
  config: Pick<AppConfig, 'clientOrigin' | 'maxRows' | 'rateLimitPerMin'>;
}

export function createApp({ db, planner, config }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestContext);
  app.use(helmet());
  app.use(cors({ origin: config.clientOrigin, methods: ['GET', 'POST'] }));
  app.use(express.json({ limit: '10kb' }));
  app.use(
    '/api',
    rateLimit({
      windowMs: 60_000,
      limit: config.rateLimitPerMin,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: (_req, res) =>
        sendFailure(res, 429, { code: 'RATE_LIMITED', message: 'Too many requests. Please wait a moment and try again.' }),
    }),
  );

  const chatService = createChatService({ db, planner, maxRows: config.maxRows });
  app.use('/api', metaRoutes(db, planner.name));
  app.use('/api', chatRoutes(chatService));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
