// What a turn really did, under its reply and on finished work in the inbox.
import { lazy, Suspense, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  EyeOff,
  Lock,
  PenLine,
  Shuffle,
  TriangleAlert,
  Undo2,
  X,
} from 'lucide-react';
import type { Receipt, ReceiptState } from '../../shared/receipt';
import type { ChangeCount } from '../../shared/take-back';
import { ManagedChangesSheet } from '../managing/ManagedChanges';
import './receipt.css';

const TakeBack = lazy(() =>
  import('../take-back/TakeBack').then((module) => ({
    default: module.TakeBack,
  })),
);

const STATES: Record<ReceiptState, { icon: typeof Check; label: string }> = {
  done: { icon: Check, label: 'Done' },
  called: { icon: ArrowUpRight, label: 'Called' },
  failed: { icon: X, label: 'Failed' },
  waiting: { icon: PenLine, label: 'Not done yet' },
  unproven: { icon: TriangleAlert, label: 'Please check' },
  switched: { icon: Shuffle, label: 'Another model' },
  stayed: { icon: Lock, label: 'Private' },
  hidden: { icon: EyeOff, label: 'Hidden' },
};

const takeBackLabel = ({ total, takenBack }: ChangeCount) => {
  if (!takenBack) return 'Take it back';
  return takenBack === total
    ? 'Taken back'
    : `${takenBack} of ${total} taken back`;
};

export function ReceiptList({ receipt }: { receipt: Receipt }) {
  const { lines, turnId } = receipt;
  const [open, setOpen] = useState<'spaces' | 'fulldots'>();
  // Newer than the receipt once something was taken back here.
  const [moved, setMoved] = useState<ChangeCount>();
  const changes = moved ?? receipt.changes;
  const list = (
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
      {changes && (
        <button type="button" onClick={() => setOpen('spaces')}>
          <Undo2 size={13} aria-hidden="true" /> {takeBackLabel(changes)}
        </button>
      )}
      {!!receipt.managed && (
        <button type="button" onClick={() => setOpen('fulldots')}>
          <Undo2 size={13} aria-hidden="true" /> Undo
        </button>
      )}
    </section>
  );
  if (!open || !turnId) return list;
  const close = () => setOpen(undefined);
  return (
    <>
      {list}
      <Suspense fallback={null}>
        {open === 'fulldots' ? (
          <ManagedChangesSheet turnId={turnId} onClose={close} />
        ) : (
          <TakeBack
            turnId={turnId}
            onMoved={(all) =>
              setMoved({
                total: all.length,
                takenBack: all.filter(({ takenBack }) => takenBack).length,
              })
            }
            onClose={close}
          />
        )}
      </Suspense>
    </>
  );
}
