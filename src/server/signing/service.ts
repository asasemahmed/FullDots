// Owns the signing folder: a run puts what goes out into it, and the owner changes, signs or throws away
// what is there. Signing starts one turn in the same chat, which does the signed calls.
import { randomUUID } from 'node:crypto';
import type { HeldAction, HeldChange } from '../../shared/signing.js';
import type { TurnSource } from '../../shared/types.js';
import type { ComputerStore } from '../computer-store.js';
import type { Notify } from '../notify.js';
import type { ResumeQueue } from '../resume-queue.js';
import { heldAction } from './folders.js';
import { withChanges } from './held-call.js';
import type { HeldRow, SigningStore } from './store.js';
import { hashOf, HoldTurn, SignedTurn } from './turn.js';

export interface SigningDeps {
  store: SigningStore;
  /** True when a task of this chat holds what goes out. */
  holds: (threadId: string) => boolean;
  resumes: Pick<ResumeQueue, 'enqueue'>;
  audit: Pick<ComputerStore, 'record'>;
  notify: Notify;
  dotName: (dotId: string) => string | undefined;
  ttlMs: number;
  /** Called after every change; the platform emits `inbox.changed`. */
  changed: () => void;
  log?: (line: string) => void;
}

export class SigningError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'SigningError';
  }
}

/** One turn as the folder sees it. */
export interface FolderTurn {
  hold?: HoldTurn;
  signed?: SignedTurn;
  prompt: string;
  /** The turn is over: tells the owner once what waits. */
  end(): void;
}

const GONE = 'This action does not wait for you any more.';
const TOO_OLD =
  'This action is too old to be signed as it is. Let the Dot check it again.';
/** Actions the Dot is reminded of at most, of each kind. */
const REMINDED = 15;

const holdPrompt = `The owner reads what you send before it goes out. Call your tools as usual: a call that would change something outside FullDots is kept in a folder and answered with status \`held\`. It has not been done, so never say that it was, never call it again, and do not use request_approval for it. Go on with all the work that does not need its result. Leave out a step that does, and say so. End with a short summary: what you finished, what waits for the owner's signature, and what can only be done after that.`;

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;
const listed = (rows: readonly HeldRow[]) =>
  JSON.stringify(rows.slice(0, REMINDED).map((row) => row.summary));

export class SigningService {
  private readonly log: (line: string) => void;

  constructor(private deps: SigningDeps) {
    this.log = deps.log ?? ((line) => console.error(line));
  }

  /** Undefined for a turn that has nothing to do with the folder. In a chat the owner is there to ask. */
  forTurn(turn: {
    source: TurnSource | 'chat';
    ref?: string;
    runId: string;
    threadId: string;
    dotId: string;
  }): FolderTurn | undefined {
    const { store } = this.deps;
    const { source, ref, runId, threadId, dotId } = turn;
    const batch = source === 'signing' && ref ? store.ofBatch(ref) : undefined;
    const holding =
      source !== 'chat' && source !== 'channel' && this.deps.holds(threadId);
    if (!batch && !holding) return undefined;
    const added: HeldRow[] = [];
    const prompts: string[] = [];
    if (holding) prompts.push(holdPrompt, ...this.reminders(threadId));
    // Started before a restart: nobody knows whether these went out.
    const unclear = batch?.filter((row) => row.status === 'running') ?? [];
    if (unclear.length)
      prompts.push(
        `FullDots stopped while it was doing these, so it is not known whether they were done: ${listed(unclear)}. Tell the owner to check them. Do not do them again.`,
      );
    return {
      ...(holding
        ? {
            hold: new HoldTurn({
              store,
              about: { runId, threadId, dotId, ttlMs: this.deps.ttlMs },
              added: (row) => {
                added.push(row);
                this.deps.changed();
              },
            }),
          }
        : {}),
      ...(batch
        ? {
            signed: new SignedTurn(
              store,
              batch.filter((row) => row.status === 'signed'),
            ),
          }
        : {}),
      prompt: prompts.join(' '),
      end: () => {
        const rows = added.splice(0);
        if (rows.length) this.tell(dotId, rows);
      },
    };
  }

  /** What an earlier run already prepared, so that this one neither repeats nor forgets it. */
  private reminders(threadId: string): string[] {
    const { store } = this.deps;
    const waiting = store.held(threadId);
    const discarded = store.discarded(threadId, REMINDED);
    return [
      ...(waiting.length
        ? [`Already waiting for a signature: ${listed(waiting)}.`]
        : []),
      ...(discarded.length
        ? [
            `Thrown away by the owner earlier, newest first: ${listed(discarded)}. Do not prepare the same again.`,
          ]
        : []),
    ];
  }

  change(id: string, changes: readonly HeldChange[]): HeldAction {
    const [row] = this.waiting([id]);
    let args: Record<string, unknown>;
    try {
      args = withChanges(row.tool, row.args, changes);
    } catch (error) {
      throw new SigningError(
        error instanceof Error ? error.message : 'That cannot be changed.',
        400,
      );
    }
    const { store } = this.deps;
    const text = JSON.stringify(args);
    const next = {
      args,
      hash: hashOf(row.tool, args),
      // A made-up address stays marked until the owner has replaced it.
      unseen: row.unseen?.filter((fact) => text.includes(fact.text)),
    };
    if (!store.change(id, next))
      throw new SigningError(store.isExpired(row) ? TOO_OLD : GONE, 409);
    this.deps.changed();
    return heldAction(store.get(id)!, store);
  }

  /** Signs these actions of one chat, all or none, and starts the turn that does them. */
  sign(ids: readonly string[]): void {
    const rows = this.waiting(ids);
    const { store } = this.deps;
    if (rows.some(store.isExpired)) throw new SigningError(TOO_OLD, 409);
    const batch = randomUUID();
    if (!store.sign(ids, batch)) throw new SigningError(GONE, 409);
    for (const row of rows) this.record(row, 'approved');
    const changed = rows.filter((row) => row.changed).length;
    this.resume(
      rows,
      batch,
      `I signed ${count(rows.length, 'action')} you prepared${changed ? `, and changed ${changed} of them first` : ''}. FullDots does exactly that now, so do not do any of it yourself. When the results are here, say in one or two short sentences what was done and what failed.`,
    );
  }

  /** Throws them away. The Dot hears of it on its next run. */
  discard(ids: readonly string[]): void {
    const rows = this.waiting(ids);
    this.deps.store.drop(ids, 'discarded');
    for (const row of rows) this.record(row, 'denied');
    this.deps.changed();
  }

  /** The Dot looks at actions that became too old, and prepares them again where they are still right. */
  renew(ids: readonly string[]): void {
    const rows = this.waiting(ids);
    this.deps.store.drop(ids, 'renewed');
    this.resume(
      rows,
      randomUUID(),
      `These actions you prepared waited too long and were not done: ${listed(rows)}. Look at each one again. Where it is still right, prepare it again with what is true today. Say which ones you left out, and why.`,
    );
  }

  /** The turn for a signing is over, or could not run at all. */
  settle(batch: string): void {
    this.deps.store.settle(batch);
    this.deps.changed();
  }

  /** The rows of actions that wait, in one chat. */
  private waiting(ids: readonly string[]): HeldRow[] {
    const rows = ids.map((id) => {
      const row = this.deps.store.get(id);
      if (!row) throw new SigningError('Action not found.', 404);
      if (row.status !== 'held') throw new SigningError(GONE, 409);
      return row;
    });
    if (new Set(rows.map((row) => row.threadId)).size !== 1)
      throw new SigningError('Choose actions of one conversation.', 400);
    return rows;
  }

  private resume(rows: readonly HeldRow[], batch: string, prompt: string) {
    const { threadId, dotId } = rows[0];
    this.deps.resumes.enqueue({
      kind: 'signing',
      refId: batch,
      threadId,
      dotId,
      source: 'signing',
      prompt,
    });
    this.deps.changed();
  }

  private record(row: HeldRow, outcome: 'approved' | 'denied') {
    try {
      this.deps.audit.record({
        dotId: row.dotId,
        threadId: row.threadId,
        tool: row.tool,
        actor: 'owner',
        outcome,
      });
    } catch (error) {
      // The decision is stored; a missing note about it must not undo it.
      this.log(`Signing could not be recorded: ${textOf(error)}`);
    }
  }

  private tell(dotId: string, rows: readonly HeldRow[]) {
    const failed = (error: unknown) =>
      this.log(`Notification failed: ${textOf(error)}`);
    try {
      Promise.resolve(
        this.deps.notify({
          title: `${this.deps.dotName(dotId) ?? 'A Dot'} has ${count(rows.length, 'action')} for you to sign`,
          text: 'Nothing has been sent. Read them in your Inbox.',
          url: '/#/inbox',
        }),
      ).catch(failed);
    } catch (error) {
      failed(error);
    }
  }
}

const textOf = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';
