import type { Request, Response, NextFunction } from 'express';
import { randomUUID } from 'node:crypto';
import type { ApiErrorBody, ApiFailure, ApiSuccess, ResponseMeta } from '@bda/shared';

interface RequestContext {
  requestId: string;
  startedAt: number;
}

export function requestContext(_req: Request, res: Response, next: NextFunction): void {
  const ctx: RequestContext = { requestId: randomUUID(), startedAt: performance.now() };
  res.locals.ctx = ctx;
  res.setHeader('X-Request-Id', ctx.requestId);
  next();
}

function meta(res: Response): ResponseMeta {
  const ctx = res.locals.ctx as RequestContext | undefined;
  return {
    requestId: ctx?.requestId ?? 'unknown',
    durationMs: ctx ? Math.round(performance.now() - ctx.startedAt) : 0,
  };
}

export function sendSuccess<T>(res: Response, data: T, status = 200): void {
  const body: ApiSuccess<T> = { success: true, data, meta: meta(res) };
  res.status(status).json(body);
}

export function sendFailure(res: Response, status: number, error: ApiErrorBody): void {
  const body: ApiFailure = { success: false, error, meta: meta(res) };
  res.status(status).json(body);
}

export function requestIdOf(res: Response): string {
  return (res.locals.ctx as RequestContext | undefined)?.requestId ?? 'unknown';
}
