export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNSUPPORTED_QUESTION',
  'INVALID_PLAN',
  'QUERY_FAILED',
  'AI_PROVIDER_ERROR',
  'RATE_LIMITED',
  'NOT_FOUND',
  'PAYLOAD_TOO_LARGE',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ResponseMeta {
  requestId: string;
  durationMs: number;
}

export interface ApiErrorBody {
  code: ErrorCode;
  message: string;
  suggestions?: string[];
  details?: string[];
}

export interface ApiSuccess<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
}

export interface ApiFailure {
  success: false;
  error: ApiErrorBody;
  meta: ResponseMeta;
}

export type ApiResponse<T> = ApiSuccess<T> | ApiFailure;
