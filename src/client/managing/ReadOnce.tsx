// A text that decides what a Dot does, and that another Dot wrote after it had read something from outside.
import type { ReactNode } from 'react';
import { MailWarning } from 'lucide-react';
import { sourcesText, type OutsideSource } from '../../shared/outside-text';
import './managing.css';

export function ReadOnce({
  who,
  does,
  sources,
  children,
}: {
  who: string;
  /** "what this task does" */
  does: string;
  sources: readonly OutsideSource[];
  /** The button that ends it. */
  children: ReactNode;
}) {
  return (
    <div className="read-once" role="note">
      <strong>
        <MailWarning size={14} aria-hidden="true" />
        Read this text once
      </strong>
      <p>
        {who} had read text from {sourcesText(sources)} before. Such text can
        try to steer a Dot. Until you have read {does}, FullDots does not count
        an email address or a link in it as yours.
      </p>
      {children}
    </div>
  );
}
