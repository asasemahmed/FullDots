// What a turn really did, under its reply and on finished work in the inbox.
import {
  ArrowUpRight,
  Check,
  Lock,
  PenLine,
  Shuffle,
  TriangleAlert,
  X,
} from 'lucide-react';
import type { ReceiptLine, ReceiptState } from '../../shared/receipt';
import './receipt.css';

const STATES: Record<ReceiptState, { icon: typeof Check; label: string }> = {
  done: { icon: Check, label: 'Done' },
  called: { icon: ArrowUpRight, label: 'Called' },
  failed: { icon: X, label: 'Failed' },
  waiting: { icon: PenLine, label: 'Not done yet' },
  unproven: { icon: TriangleAlert, label: 'Please check' },
  switched: { icon: Shuffle, label: 'Another model' },
  stayed: { icon: Lock, label: 'Private' },
};

export function ReceiptList({ lines }: { lines: readonly ReceiptLine[] }) {
  return (
    <section
      className="work-receipt"
      aria-label="What was done"
      title="From FullDots’ own record of this turn, not from the reply"
    >
      <ul>
        {lines.map(({ state, text, details }) => {
          const { icon: Icon, label } = STATES[state];
          return (
            <li key={`${state}:${text}`} data-state={state}>
              <Icon size={13} aria-hidden="true" />
              <span>
                <span className="sr-only">{label}: </span>
                {details ? (
                  <details>
                    <summary>{text}</summary>
                    <ol>
                      {details.map((detail, index) => (
                        <li key={index}>{detail}</li>
                      ))}
                    </ol>
                  </details>
                ) : (
                  text
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
