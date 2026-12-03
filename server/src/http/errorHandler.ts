import type { ErrorRequestHandler, RequestHandler } from 'express';
import { AppError } from '../errors/AppError';
import { requestIdOf, sendFailure } from './respond';

interface BodyParserError extends Error {
  type?: string;
  status?: number;
}

export const notFoundHandler: RequestHandler = (req, res) => {
  sendFailure(res, 404, { code: 'NOT_FOUND', message: `Route ${req.method} ${req.path} does not exist.` });
};

/** Converts every error into the standard envelope. Internal details are logged, never returned. */
export const errorHandler: ErrorRequestHandler = (err: unknown, _req, res, _next) => {
  const requestId = requestIdOf(res);

  if (err instanceof AppError) {
    if (err.status >= 500) console.error(`[${requestId}] ${err.code}`, err.cause ?? err);
    sendFailure(res, err.status, {
      code: err.code,
      message: err.message,
      ...(err.suggestions && { suggestions: err.suggestions }),
      ...(err.details && { details: err.details }),
    });
    return;
  }

  const parserError = err as BodyParserError;
  if (parserError?.type === 'entity.parse.failed') {
    sendFailure(res, 400, { code: 'VALIDATION_ERROR', message: 'Request body must be valid JSON.' });
    return;
  }
  if (parserError?.type === 'entity.too.large') {
    sendFailure(res, 413, { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.' });
    return;
  }

  console.error(`[${requestId}] Unhandled error`, err);
  sendFailure(res, 500, { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' });
};
