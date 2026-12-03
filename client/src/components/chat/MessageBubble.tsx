import type { ChatMessage } from '../../types';
import { ResultView } from '../results/ResultView';

interface Props {
  message: ChatMessage;
  onSuggestion: (question: string) => void;
}

export function MessageBubble({ message, onSuggestion }: Props) {
  if (message.role === 'user') {
    return <div className="bubble user">{message.text}</div>;
  }

  switch (message.status) {
    case 'loading':
      return (
        <div className="bubble assistant loading" aria-live="polite">
          <span className="dot" />
          <span className="dot" />
          <span className="dot" />
        </div>
      );
    case 'success':
      return (
        <div className="bubble assistant">
          <ResultView result={message.result} />
        </div>
      );
    case 'error':
      return (
        <div className="bubble assistant error" role="alert">
          <p>{message.error.message}</p>
          {message.error.details && (
            <ul className="details">
              {message.error.details.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          )}
          {message.error.suggestions && (
            <>
              <p className="muted">Try one of these:</p>
              <div className="suggestions">
                {message.error.suggestions.map((s) => (
                  <button key={s} type="button" onClick={() => onSuggestion(s)}>
                    {s}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      );
  }
}
