// Under a question of a Dot that wants the owner's own try first: room for it, and the way around it.
import { useId, useState } from 'react';
import { Dumbbell } from 'lucide-react';
import { JUST_DO_IT } from '../../shared/first-try';
import './first-try.css';

export function FirstTryCard({
  topic,
  onAnswer,
}: {
  topic: string;
  /** Sends it like any other message; false when too many are waiting already. */
  onAnswer: (text: string) => boolean;
}) {
  const id = useId();
  const [text, setText] = useState('');
  // Until the message shows up in the chat, which takes the card away.
  const [sent, setSent] = useState(false);
  const answer = (message: string) => setSent(onAnswer(message));
  return (
    <form
      className="first-try"
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) answer(text.trim());
      }}
    >
      <label htmlFor={id}>
        <Dumbbell size={14} aria-hidden="true" />
        Your own try first, to stay good at {topic}
      </label>
      <textarea
        id={id}
        value={text}
        disabled={sent}
        placeholder="A rough answer is enough."
        onChange={(event) => setText(event.target.value)}
      />
      <div>
        <button type="submit" disabled={sent || !text.trim()}>
          Send my try
        </button>
        <button
          type="button"
          disabled={sent}
          onClick={() => answer(JUST_DO_IT)}
        >
          Just do it
        </button>
      </div>
    </form>
  );
}
