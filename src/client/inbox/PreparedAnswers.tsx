// A finished text for each likely answer. What sets them apart comes first; the texts are a click away.
import { Check } from 'lucide-react';
import type { PreparedAnswer } from '../../shared/inbox';
import { Markdown } from '../Markdown';
import { ActionButton, useAttempt } from './parts';

export function PreparedAnswers({
  answers,
  onChoose,
}: {
  answers: PreparedAnswer[];
  onChoose: (choice: number) => Promise<void>;
}) {
  const { error, attempt } = useAttempt();
  return (
    <div className="inbox-prepared">
      <p>
        Ready for you: choose one, and it is saved as a page. The others are not
        used.
      </p>
      <ul>
        {answers.map(({ answer, difference, title, text }, index) => (
          <li key={index}>
            <div>
              <strong>{answer}</strong>
              <span>{difference}</span>
            </div>
            <ActionButton
              tone="primary"
              label={`Use “${answer}”`}
              busyLabel="Saving…"
              icon={<Check size={14} aria-hidden="true" />}
              onAction={attempt(() => onChoose(index))}
            />
            <details>
              <summary>Read it</summary>
              <div className="inbox-prepared-text">
                <h3>{title}</h3>
                <Markdown content={text} />
              </div>
            </details>
          </li>
        ))}
      </ul>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
