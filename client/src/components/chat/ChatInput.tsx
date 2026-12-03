import { useState, type FormEvent } from 'react';
import { QUESTION_MAX_LENGTH, QUESTION_MIN_LENGTH } from '@bda/shared';

interface Props {
  disabled: boolean;
  onSend: (question: string) => void;
}

export function ChatInput({ disabled, onSend }: Props) {
  const [value, setValue] = useState('');
  const trimmed = value.trim();
  const valid = trimmed.length >= QUESTION_MIN_LENGTH && trimmed.length <= QUESTION_MAX_LENGTH;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!valid || disabled) return;
    onSend(trimmed);
    setValue('');
  };

  return (
    <form className="chat-input" onSubmit={submit}>
      <input
        aria-label="Ask a question about the banking data"
        placeholder="Ask a business question, e.g. Which branches have the highest rejection rate?"
        value={value}
        maxLength={QUESTION_MAX_LENGTH}
        onChange={(e) => setValue(e.target.value)}
      />
      <button type="submit" disabled={!valid || disabled}>
        {disabled ? 'Thinking…' : 'Ask'}
      </button>
    </form>
  );
}
