// The two turns a held action goes through: the run that prepares it, and the turn that does it once the
// owner has signed. In the second one FullDots asks for the call itself, word for word as it was signed;
// the model only reads the results.
import { defineChatMiddleware, type AnyTextAdapter } from '@tanstack/ai';
import { intentHash, type ClassifyInput } from '../approvals.js';
import { answeringWith, askFor, newCallId } from '../scripted-calls.js';
import { isHardToUndo, isHeld, summaryOf } from './held-call.js';
import type { HeldRow, NewHeldRow, SigningStore } from './store.js';

/** What the Dot gets instead of a result. */
export interface HeldResult {
  status: 'held';
  summary: string;
  note: string;
}

const NOT_DONE =
  'Kept for the owner to sign. It has NOT been done and there is no result. Do not call it again. Go on with whatever does not need its result.';

export const hashOf = (tool: string, args: Record<string, unknown>) =>
  intentHash({ tool, args });

export interface HoldTurnOptions {
  store: Pick<SigningStore, 'add'>;
  about: Pick<NewHeldRow, 'runId' | 'threadId' | 'dotId' | 'ttlMs'>;
  /** Called for every action that is new in the folder. */
  added: (row: HeldRow) => void;
}

/** A run whose outgoing actions wait in the folder while it works on. */
export class HoldTurn {
  constructor(private options: HoldTurnOptions) {}

  holds = isHeld;

  /** `marks` is what the owner should look at before signing. */
  hold(
    input: ClassifyInput,
    marks: Pick<NewHeldRow, 'unseen' | 'outside'> = {},
  ): HeldResult {
    const { tool, args } = input;
    const { row, isNew } = this.options.store.add({
      ...this.options.about,
      tool,
      args,
      hash: hashOf(tool, args),
      summary: summaryOf(input),
      hardToUndo: isHardToUndo(input),
      ...marks,
    });
    if (isNew) this.options.added(row);
    return { status: 'held', summary: row.summary, note: NOT_DONE };
  }
}

/** The turn that does what the owner signed. */
export class SignedTurn {
  /** By the id of the call. An id is made up here, so no call of the model can pass for a signed one. */
  private readonly calls: Map<string, HeldRow>;
  private asked = false;

  constructor(
    private store: Pick<SigningStore, 'start' | 'finish'>,
    rows: readonly HeldRow[],
  ) {
    this.calls = new Map(rows.map((row) => [newCallId(), row]));
  }

  /** The Dot's model, which is asked only once the signed calls are done. */
  adapter<Adapter extends AnyTextAdapter>(model: Adapter): Adapter {
    return answeringWith(model, (options) => {
      if (this.asked || !this.calls.size) return model.chatStream(options);
      this.asked = true;
      return streamOf(
        askFor(
          [...this.calls].map(([id, { tool, args }]) => ({ id, tool, args })),
          options,
        ),
      );
    });
  }

  /** True once for each signed call, and only for exactly what was signed. */
  take(callId: string, tool: string, args: Record<string, unknown>): boolean {
    const row = this.calls.get(callId);
    return (
      !!row &&
      row.tool === tool &&
      row.hash === hashOf(tool, args) &&
      this.store.start(row.id)
    );
  }

  /** Goes behind the gate, whose refusals also end a signed call. */
  readonly middleware = defineChatMiddleware({
    name: 'signed-actions',
    onAfterToolCall: (_ctx, info) => {
      const row = this.calls.get(info.toolCallId);
      if (row) this.store.finish(row.id, info.ok && !isFailure(info.result));
    },
  });
}

async function* streamOf<T>(items: Iterable<T>): AsyncGenerator<T> {
  yield* items;
}

/** Tools report some failures as an answer with an `error`. */
function isFailure(result: unknown): boolean {
  let value = result;
  if (typeof value === 'string')
    try {
      value = JSON.parse(value) as unknown;
    } catch {
      return false;
    }
  return (
    !!value &&
    typeof value === 'object' &&
    ('error' in value || (value as { isError?: unknown }).isError === true)
  );
}
