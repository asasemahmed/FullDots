// Draws the blocks a Dot writes into its reply: tables, comparisons, key numbers and charts.
import { createContext, use, useMemo } from 'react';
import {
  isQuestion,
  readDrawing,
  type ReplyPart,
} from '../../shared/reply-parts/parts';
import { CodeBlock } from '../rich-text/CodeBlock';
import { ChoicesView, FormView } from './AskView';
import { BarChart } from './BarChart';
import { CompareView } from './CompareView';
import { LineChart } from './LineChart';
import { TableView } from './TableView';
import { AnsweringContext, asksLast } from './answering';
import { directionOf } from './direction';
import './reply-parts.css';

/**
 * Set only around the reply of a Dot. Everywhere else, such as in a message of the owner, a block is the
 * code that it is.
 */
export const ReplyState = createContext<'writing' | 'done' | undefined>(
  undefined,
);

function Part({
  part,
  open,
  writing = false,
  answerable = false,
}: {
  part: ReplyPart;
  open: boolean;
  /** The reply is not finished. */
  writing?: boolean;
  /** The last question of its reply. */
  answerable?: boolean;
}) {
  switch (part.kind) {
    case 'choices':
      return (
        <ChoicesView part={part} writing={writing} answerable={answerable} />
      );
    case 'form':
      return <FormView part={part} writing={writing} answerable={answerable} />;
    case 'words':
      return <p dir="auto">{part.text}</p>;
    case 'table':
      return <TableView part={part} growing={open} />;
    case 'compare':
      return <CompareView part={part} />;
    case 'figures':
      return (
        <dl className="drawing drawing-figures" dir={directionOf(part)}>
          {part.items.map(({ label, value, note }, index) => (
            <div key={index}>
              <dt>{label}</dt>
              <dd>
                <strong>
                  <bdi>{value}</bdi>
                </strong>
                {note && (
                  <span>
                    <bdi>{note}</bdi>
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      );
    case 'bars':
      return <BarChart part={part} />;
    case 'line':
      return <LineChart part={part} />;
  }
}

const isChart = ({ kind }: ReplyPart) => kind === 'bars' || kind === 'line';

export function ReplyDrawing({
  code,
  language,
}: {
  code: string;
  language: string;
}) {
  const state = use(ReplyState);
  const writing = state === 'writing';
  const { parts, open, cut } = useMemo(() => readDrawing(code), [code]);
  const reply = use(AnsweringContext)?.reply;
  const asked = useMemo(
    () =>
      reply !== undefined && parts.some(isQuestion) && asksLast(reply, code)
        ? parts.findLastIndex(isQuestion)
        : -1,
    [reply, parts, code],
  );
  if (!state) return <CodeBlock code={code} language={language} />;
  if (writing && (open || !parts.length)) {
    // A chart of half its numbers would jump with each new one.
    const ready = parts.filter(
      (part) => part.kind !== 'words' && !isChart(part),
    );
    return ready.length ? (
      ready.map((part, index) => <Part key={index} part={part} open writing />)
    ) : (
      <p className="drawing drawing-wait" role="status">
        {parts.some(isChart) ? 'Drawing a chart…' : 'Drawing…'}
      </p>
    );
  }
  if (parts.some(({ kind }) => kind !== 'words'))
    return parts.map((part, index) => (
      <Part
        key={index}
        part={part}
        open={false}
        writing={writing}
        // A question that was cut off is not the whole question.
        answerable={index === asked && !cut}
      />
    ));
  if (!code.trim()) return null;
  return (
    <details className="drawing drawing-failed">
      <summary>Could not draw this part</summary>
      <pre tabIndex={0}>{code}</pre>
    </details>
  );
}
