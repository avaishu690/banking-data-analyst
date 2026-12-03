import { useCallback, useRef, useState } from 'react';
import { QUESTION_MAX_LENGTH, QUESTION_MIN_LENGTH } from '@bda/shared';
import { askQuestion } from '../api/chatApi';
import type { ChatMessage } from '../types';

let counter = 0;
const nextId = () => `m${++counter}`;

export function useChat() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pending, setPending] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const send = useCallback(async (raw: string) => {
    const question = raw.trim();
    if (question.length < QUESTION_MIN_LENGTH || question.length > QUESTION_MAX_LENGTH) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const assistantId = nextId();
    setMessages((prev) => [
      ...prev,
      { id: nextId(), role: 'user', text: question },
      { id: assistantId, role: 'assistant', status: 'loading' },
    ]);
    setPending(true);

    try {
      const response = await askQuestion(question, controller.signal);
      const reply: ChatMessage = response.success
        ? { id: assistantId, role: 'assistant', status: 'success', result: response.data }
        : { id: assistantId, role: 'assistant', status: 'error', error: response.error };
      setMessages((prev) => prev.map((m) => (m.id === assistantId ? reply : m)));
    } catch {
      setMessages((prev) => prev.filter((m) => m.id !== assistantId));
    } finally {
      if (abortRef.current === controller) setPending(false);
    }
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    setMessages([]);
    setPending(false);
  }, []);

  return { messages, pending, send, clear };
}
