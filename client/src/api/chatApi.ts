import type { ApiFailure, ApiResponse, ChatRequest, ChatResult, DatasetsResponse } from '@bda/shared';

const clientFailure = (message: string): ApiFailure => ({
  success: false,
  error: { code: 'INTERNAL_ERROR', message },
  meta: { requestId: 'client', durationMs: 0 },
});

async function request<T>(path: string, init?: RequestInit): Promise<ApiResponse<T>> {
  let response: Response;
  try {
    response = await fetch(path, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } });
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') throw error;
    return clientFailure('Unable to reach the server. Check that the API is running.');
  }

  try {
    return (await response.json()) as ApiResponse<T>;
  } catch {
    return clientFailure(`Unexpected response from server (HTTP ${response.status}).`);
  }
}

export function askQuestion(question: string, signal?: AbortSignal): Promise<ApiResponse<ChatResult>> {
  const body: ChatRequest = { question };
  return request<ChatResult>('/api/chat', { method: 'POST', body: JSON.stringify(body), signal });
}

export function fetchDatasets(): Promise<ApiResponse<DatasetsResponse>> {
  return request<DatasetsResponse>('/api/datasets');
}
