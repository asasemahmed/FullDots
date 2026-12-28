// The parts of a reply that the owner answers: choices and forms.
import {
  use,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Check } from 'lucide-react';
import {
  lengthOf,
  type ChoicesPart,
  type FormField,
  type FormPart,
} from '../../shared/reply-parts/parts';
import { AnsweringContext, asksForSecret } from './answering';
import { directionOf } from './direction';

/** How a question stands, and the way to answer it once. */
function useAnswer(answerable: boolean, writing: boolean) {
  const answering = use(AnsweringContext);
  const [full, setFull] = useState(false);
  // The button that was pressed goes away; whoever uses the keyboard goes on from the answer.
  const here = useRef(false);
  return {
    state: writing
      ? 'soon'
      : (answerable && answering?.state) || ('past' as const),
    answer: answerable ? answering?.answer : undefined,
    messageId: answering?.messageId,
    send: (text: string) => {
      here.current = !!answering?.send(text);
      setFull(!here.current);
    },
    focus: (element: HTMLElement | null) => {
      if (!element || !here.current) return;
      here.current = false;
      element.focus({ preventScroll: true });
    },
    problem: full && (
      <p className="drawing-problem" role="alert">
        Too many messages are waiting. Send or remove one of them first.
      </p>
    ),
  };
}

const SOON = 'You can answer when the Dot is done';

/** Enter goes on to the next field, and from the last one to the button: half a form is no answer. */
function goOn(event: KeyboardEvent<HTMLFormElement>) {
  const { target, key, nativeEvent } = event;
  if (key !== 'Enter' || nativeEvent.isComposing) return;
  if ((target as HTMLElement).tagName !== 'INPUT') return;
  event.preventDefault();
  const controls = [
    ...event.currentTarget.querySelectorAll<HTMLElement>(
      ':is(input, select, textarea, button):not(:disabled)',
    ),
  ];
  controls[controls.indexOf(target as HTMLElement) + 1]?.focus();
}

interface AskProps<Part> {
  part: Part;
  /** The last question of its reply. */
  answerable: boolean;
  /** The reply is not finished. */
  writing: boolean;
}

export function ChoicesView({
  part,
  answerable,
  writing,
}: AskProps<ChoicesPart>) {
  const { question, options } = part;
  const { state, answer, send, focus, problem } = useAnswer(
    answerable,
    writing,
  );
  const id = useId();
  const labels = options.map(({ label }) => label);
  /** Two that are called the same are told apart by their notes. */
  const textOf = ({ label, note }: (typeof options)[number]) =>
    note && labels.indexOf(label) !== labels.lastIndexOf(label)
      ? `${label} (${note})`
      : label;
  return (
    <div className="drawing drawing-ask" dir={directionOf(part)}>
      {question && <p id={id}>{question}</p>}
      <ul
        className="drawing-choices"
        aria-labelledby={question ? id : undefined}
      >
        {options.map((option, index) => {
          const inside = (
            <span>
              <bdi>{option.label}</bdi>
              {option.note && (
                <small>
                  <bdi>{option.note}</bdi>
                </small>
              )}
            </span>
          );
          if (answer === undefined && state !== 'past')
            return (
              <li key={index}>
                <button
                  type="button"
                  aria-disabled={state === 'soon'}
                  title={state === 'soon' ? SOON : undefined}
                  onClick={() => state === 'open' && send(textOf(option))}
                >
                  {inside}
                </button>
              </li>
            );
          return answer === textOf(option) ? (
            <li key={index} className="is-chosen" tabIndex={-1} ref={focus}>
              {inside}
              <Check size={15} aria-label="Your answer" />
            </li>
          ) : (
            <li key={index}>{inside}</li>
          );
        })}
      </ul>
      {problem}
    </div>
  );
}

/** What was filled in, for when the owner looks at another chat in between or the answer could not be sent. */
const drafts = new Map<string, readonly string[]>();

/** The filled-in form as the message that goes out. */
export const formMessage = (
  title: string,
  answers: readonly { label: string; value: string }[],
) =>
  [
    title,
    answers
      .map(({ label, value }) => {
        // More lines belong to the same point of the list.
        const text = value.trim().replace(/\n+/g, '\n  ') || '–';
        return `- ${label}${/[:?؟]$/.test(label) ? '' : ':'} ${text}`;
      })
      .join('\n'),
  ]
    .filter(Boolean)
    .join('\n\n');

export function FormView({ part, answerable, writing }: AskProps<FormPart>) {
  const { title, fields } = part;
  const { state, answer, messageId, send, focus, problem } = useAnswer(
    answerable,
    writing,
  );
  const id = useId();
  const dir = directionOf(part);
  if (answer !== undefined || state === 'past')
    return (
      <div className="drawing drawing-ask" dir={dir}>
        {title && <p>{title}</p>}
        <p className="drawing-asked" tabIndex={-1} ref={focus}>
          {fields.map(({ label }) => label).join(', ')}
          {answer !== undefined && (
            <span>
              <Check size={14} aria-hidden /> Answered
            </span>
          )}
        </p>
      </div>
    );
  return (
    <Fields
      // The fields arrive one after another; what they suggest counts once all are here.
      key={writing ? 'writing' : 'done'}
      id={id}
      dir={dir}
      part={part}
      draft={`${messageId} ${title}`}
      ready={state === 'open'}
      send={send}
      problem={problem}
    />
  );
}

function Fields({
  id,
  dir,
  part: { title, fields },
  draft,
  ready,
  send,
  problem,
}: {
  id: string;
  dir: 'ltr' | 'rtl';
  part: FormPart;
  /** The name under which unsent answers are kept. */
  draft: string;
  ready: boolean;
  send(text: string): void;
  problem: ReactNode;
}) {
  const [written, setValues] = useState(() => drafts.get(draft));
  // A field that arrived after the first letter was written still has its suggestion.
  const values = fields.map(({ value }, at) => written?.[at] ?? value);
  const open = fields.map(({ label }) => !asksForSecret(label));
  const filled = values.some((value, at) => open[at] && value.trim());
  const change = (at: number, value: string) => {
    const next = values.map((old, index) => (index === at ? value : old));
    drafts.set(draft, next);
    setValues(next);
  };
  return (
    <form
      className="drawing drawing-ask"
      aria-labelledby={title ? id : undefined}
      dir={dir}
      onKeyDown={goOn}
      onSubmit={(event) => {
        event.preventDefault();
        if (!ready || !filled) return;
        send(
          formMessage(
            title,
            fields.flatMap(({ label }, at) =>
              open[at] ? [{ label, value: values[at]! }] : [],
            ),
          ),
        );
      }}
    >
      {title && <p id={id}>{title}</p>}
      <div className="drawing-fields">
        {fields.map((field, at) => (
          <label key={at} className={field.kind === 'long' ? 'is-long' : ''}>
            <span>{field.label}</span>
            {open[at] ? (
              <Control
                field={field}
                value={values[at]!}
                onChange={(value) => change(at, value)}
              />
            ) : (
              <input disabled placeholder="Never write this in a chat" />
            )}
          </label>
        ))}
      </div>
      <button
        type="submit"
        className="primary drawing-send"
        disabled={!ready || !filled}
        title={ready ? undefined : SOON}
      >
        Send answers
      </button>
      {problem}
    </form>
  );
}

/** Enough for an address or a few sentences. */
const VALUE_MAX = 2000;

function Control({
  field: { kind, options, value: suggested },
  value,
  onChange,
}: {
  field: FormField;
  value: string;
  onChange(value: string): void;
}) {
  const shared = {
    value,
    onChange: ({ target }: { target: { value: string } }) =>
      onChange(target.value),
  };
  switch (kind) {
    case 'choice':
      return (
        <select {...shared}>
          <option value="">Choose…</option>
          {options.map((option, at) => (
            <option key={at}>{option}</option>
          ))}
        </select>
      );
    case 'long':
      return (
        <textarea
          // Enough lines to see all that the Dot suggests, also on a phone.
          rows={Math.max(3, Math.ceil(lengthOf(suggested) / 40))}
          dir="auto"
          maxLength={VALUE_MAX}
          {...shared}
        />
      );
    case 'date':
      return <input type="date" {...shared} />;
    default:
      return (
        <input
          type="text"
          dir="auto"
          maxLength={VALUE_MAX}
          enterKeyHint="next"
          // A field for numbers would refuse 1,5 in some languages and take it in others.
          inputMode={kind === 'number' ? 'decimal' : undefined}
          {...shared}
        />
      );
  }
}
