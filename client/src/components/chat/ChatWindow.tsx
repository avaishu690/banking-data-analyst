import { useEffect, useRef } from 'react';
import { useChat } from '../../hooks/useChat';
import { ChatInput } from './ChatInput';
import { MessageBubble } from './MessageBubble';

export function ChatWindow({ exampleQuestions }: { exampleQuestions: string[] }) {
  const { messages, pending, send, clear } = useChat();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  return (
    <section className="chat">
      <div className="messages">
        {messages.length === 0 ? (
          <div className="empty">
            <h2>Ask about onboarding, transactions, customers or branches</h2>
            <div className="suggestions">
              {exampleQuestions.map((q) => (
                <button key={q} type="button" onClick={() => send(q)}>
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) => <MessageBubble key={m.id} message={m} onSuggestion={send} />)
        )}
        <div ref={endRef} />
      </div>
      <div className="composer">
        <ChatInput disabled={pending} onSend={send} />
        {messages.length > 0 && (
          <button type="button" className="link" onClick={clear}>
            Clear conversation
          </button>
        )}
      </div>
    </section>
  );
}
