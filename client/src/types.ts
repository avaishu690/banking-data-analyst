import type { ApiErrorBody, ChatResult } from '@bda/shared';

export type ChatMessage =
  | { id: string; role: 'user'; text: string }
  | { id: string; role: 'assistant'; status: 'loading' }
  | { id: string; role: 'assistant'; status: 'success'; result: ChatResult }
  | { id: string; role: 'assistant'; status: 'error'; error: ApiErrorBody };
