import type { ErrorCode } from '@bda/shared';

interface AppErrorOptions {
  suggestions?: string[];
  details?: string[];
  cause?: unknown;
}

/** Expected, client-safe error. Anything else is treated as an internal error. */
export class AppError extends Error {
  readonly suggestions?: string[];
  readonly details?: string[];

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly status: number,
    options: AppErrorOptions = {},
  ) {
    super(message, { cause: options.cause });
    this.name = 'AppError';
    this.suggestions = options.suggestions;
    this.details = options.details;
  }
}

export const Errors = {
  validation: (message: string, details?: string[]) => new AppError('VALIDATION_ERROR', message, 400, { details }),
  unsupportedQuestion: (message: string, suggestions: string[]) =>
    new AppError('UNSUPPORTED_QUESTION', message, 422, { suggestions }),
  invalidPlan: (details: string[]) =>
    new AppError('INVALID_PLAN', 'The generated query plan was rejected by the safety validator.', 422, { details }),
  queryFailed: (cause: unknown) =>
    new AppError('QUERY_FAILED', 'The query could not be executed. Please try rephrasing your question.', 500, { cause }),
  aiUnavailable: (message: string, suggestions: string[]) =>
    new AppError('AI_PROVIDER_ERROR', message, 503, { suggestions }),
  aiProvider: (cause: unknown) =>
    new AppError('AI_PROVIDER_ERROR', 'The AI planner is currently unavailable. Please try again shortly.', 502, { cause }),
};
