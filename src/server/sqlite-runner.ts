// Local, durable replacement for the CopilotKit Intelligence thread store.
// Adapted from @copilotkit/sqlite-runner (MIT) to use node:sqlite and to serve
// the runtime's local thread endpoints (thread list, messages, events, state).
import { chatPreview } from './chat-preview.js';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { ReplaySubject, type Observable } from 'rxjs';
import {
  EventType,
  compactEvents,
  type AbstractAgent,
  type BaseEvent,
  type Message,
} from '@ag-ui/client';
import type { TurnFinishStatus } from '../shared/live-events.js';
import { copyHistoryPrefix } from './thread-branch.js';
import {
  AgentRunner,
  finalizeRunEvents,
  type AgentRunnerConnectRequest,
  type AgentRunnerIsRunningRequest,
  type AgentRunnerRunRequest,
  type AgentRunnerStopRequest,
  type LocalThreadEndpointRecord,
} from '@copilotkit/runtime/v2';

interface ActiveRun {
  subject: ReplaySubject<BaseEvent>;
  agent?: AbstractAgent;
  runId: string;
  stopRequested: boolean;
  /** The run's events so far (work lanes read the live step and text from them). */
  events: BaseEvent[];
}

/** A stored run, reported once its events are saved and the thread is no longer running. */
export interface FinishedRun {
  threadId: string;
  runId: string;
  agentId: string;
  status: TurnFinishStatus;
}

export class ThreadRunningError extends Error {
  constructor() {
    super('Conversation is running. Stop it before deleting.');
  }
}

export class SqliteAgentRunner extends AgentRunner {
  readonly ɵsupportsLocalThreadEndpoints = true as const;
  private db: DatabaseSync;
  // Run state is process-local on purpose: a crash must not leave a thread
  // marked as running forever.
  private active = new Map<string, ActiveRun>();
  private finishedListeners = new Set<(run: FinishedRun) => void>();

  constructor(path: string) {
    super();
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS chat_runs(id INTEGER PRIMARY KEY AUTOINCREMENT, threadId TEXT NOT NULL, runId TEXT NOT NULL UNIQUE, agentId TEXT NOT NULL, events TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS chat_runs_thread ON chat_runs(threadId, id);
      CREATE TABLE IF NOT EXISTS chat_threads(threadId TEXT PRIMARY KEY, agentId TEXT NOT NULL, messages TEXT NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS thread_authors(threadId TEXT NOT NULL, messageId TEXT NOT NULL, agentId TEXT NOT NULL, PRIMARY KEY(threadId, messageId));`);
  }

  close() {
    this.db.close();
  }

  private historicEvents(threadId: string): BaseEvent[] {
    return this.db
      .prepare('SELECT events FROM chat_runs WHERE threadId=? ORDER BY id')
      .all(threadId)
      .flatMap((row) => JSON.parse(String(row.events)) as BaseEvent[]);
  }

  private storeRun(
    threadId: string,
    runId: string,
    agentId: string,
    events: BaseEvent[],
    messages: Message[],
  ) {
    const now = Date.now();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          'INSERT OR REPLACE INTO chat_runs(threadId, runId, agentId, events, createdAt) VALUES (?, ?, ?, ?, ?)',
        )
        .run(
          threadId,
          runId,
          agentId,
          JSON.stringify(compactEvents(events)),
          now,
        );
      if (messages.length)
        this.db
          .prepare(
            `INSERT INTO chat_threads(threadId, agentId, messages, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(threadId) DO UPDATE SET messages=excluded.messages, updatedAt=excluded.updatedAt`,
          )
          .run(threadId, agentId, JSON.stringify(messages), now, now);
      // Which Dot wrote which reply: the assistant messages this run produced.
      if (agentId)
        for (const messageId of runAssistantIds(events, messages))
          this.db
            .prepare(
              'INSERT OR IGNORE INTO thread_authors(threadId, messageId, agentId) VALUES (?, ?, ?)',
            )
            .run(threadId, messageId, agentId);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  run(request: AgentRunnerRunRequest): Observable<BaseEvent> {
    const { threadId, agent, input } = request;
    if (this.active.has(threadId)) throw new Error('Thread already running');
    const historicIds = new Set<string>();
    for (const event of this.historicEvents(threadId)) {
      if ('messageId' in event && typeof event.messageId === 'string')
        historicIds.add(event.messageId);
      if (event.type === EventType.RUN_STARTED) {
        const started = event as BaseEvent & {
          input?: { messages?: Message[] };
        };
        for (const message of started.input?.messages ?? [])
          historicIds.add(message.id);
      }
    }
    const freshMessages = () =>
      input.messages.filter((message) => !historicIds.has(message.id));
    const subject = new ReplaySubject<BaseEvent>(Infinity);
    const events: BaseEvent[] = [];
    const state: ActiveRun = {
      subject,
      agent,
      runId: input.runId,
      stopRequested: false,
      events,
    };
    this.active.set(threadId, state);
    const emit = (event: BaseEvent) => {
      events.push(event);
      subject.next(event);
    };
    const finish = () => {
      if (
        state.stopRequested &&
        !events.some((event) => event.type === EventType.RUN_STARTED)
      ) {
        const started = {
          type: EventType.RUN_STARTED,
          threadId,
          runId: input.runId,
          input: { ...input, messages: freshMessages() },
        } as BaseEvent;
        events.unshift(started);
        subject.next(started);
      }
      for (const event of finalizeRunEvents(events, {
        stopRequested: state.stopRequested,
      }))
        emit(event);
      try {
        if (events.length)
          this.storeRun(
            threadId,
            input.runId,
            agent.agentId ?? '',
            events,
            agent.messages,
          );
      } catch (error) {
        console.error('Could not save the conversation run:', error);
      }
      this.active.delete(threadId);
      state.agent = undefined;
      subject.complete();
      this.finished({
        threadId,
        runId: input.runId,
        agentId: agent.agentId ?? '',
        status: state.stopRequested
          ? 'stopped'
          : events.some((event) => event.type === EventType.RUN_ERROR)
            ? 'failed'
            : 'completed',
      });
    };
    void agent
      .runAgent(input, {
        onEvent: ({ event }) => {
          if (
            event.type === EventType.RUN_STARTED &&
            !(event as BaseEvent & { input?: unknown }).input
          )
            event = {
              ...event,
              input: { ...input, messages: freshMessages() },
            } as BaseEvent;
          emit(event);
        },
      })
      .then(finish, finish);
    return subject.asObservable();
  }

  connect(request: AgentRunnerConnectRequest): Observable<BaseEvent> {
    const subject = new ReplaySubject<BaseEvent>(Infinity);
    const emitted = new Set<string>();
    for (const event of compactEvents(this.historicEvents(request.threadId))) {
      subject.next(event);
      if ('messageId' in event && typeof event.messageId === 'string')
        emitted.add(event.messageId);
    }
    const running = this.active.get(request.threadId);
    if (running)
      running.subject.subscribe({
        next: (event) => {
          if (
            'messageId' in event &&
            typeof event.messageId === 'string' &&
            emitted.has(event.messageId)
          )
            return;
          subject.next(event);
        },
        complete: () => subject.complete(),
        error: (error) => subject.error(error),
      });
    else subject.complete();
    return subject.asObservable();
  }

  /** The running run of a thread: its id and its events so far. Undefined while idle. */
  liveRun(
    threadId: string,
  ): { runId: string; events: readonly BaseEvent[] } | undefined {
    const running = this.active.get(threadId);
    return running && { runId: running.runId, events: running.events };
  }

  /** Stored runs of a thread after a row id, oldest first (lane progress reads them as they come). */
  runsAfter(
    threadId: string,
    afterId: number,
  ): { id: number; events: BaseEvent[] }[] {
    return this.db
      .prepare(
        'SELECT id, events FROM chat_runs WHERE threadId=? AND id>? ORDER BY id',
      )
      .all(threadId, afterId)
      .map((row) => ({
        id: Number(row.id),
        events: JSON.parse(String(row.events)) as BaseEvent[],
      }));
  }

  /** Called once per run, after it is stored and the thread is no longer running. */
  onRunFinished(listener: (run: FinishedRun) => void): () => void {
    this.finishedListeners.add(listener);
    return () => this.finishedListeners.delete(listener);
  }

  private finished(run: FinishedRun) {
    for (const listener of this.finishedListeners)
      try {
        listener(run);
      } catch (error) {
        console.error(
          'Run finished listener failed:',
          error instanceof Error ? error.message : 'unknown error',
        );
      }
  }

  /** The Dot that wrote each assistant message of a thread, by message id. */
  authors(threadId: string): Record<string, string> {
    return Object.fromEntries(
      this.db
        .prepare(
          'SELECT messageId, agentId FROM thread_authors WHERE threadId=?',
        )
        .all(threadId)
        .map((row) => [String(row.messageId), String(row.agentId)]),
    );
  }

  isRunning(request: AgentRunnerIsRunningRequest): Promise<boolean> {
    return Promise.resolve(this.active.has(request.threadId));
  }

  stop(request: AgentRunnerStopRequest): Promise<boolean | undefined> {
    const running = this.active.get(request.threadId);
    if (
      !running?.agent ||
      running.stopRequested ||
      (request.runId && request.runId !== running.runId)
    )
      return Promise.resolve(false);
    running.stopRequested = true;
    try {
      running.agent.abortRun();
      return Promise.resolve(true);
    } catch {
      running.stopRequested = false;
      return Promise.resolve(false);
    }
  }

  listThreads(): LocalThreadEndpointRecord[] {
    return this.db
      .prepare(
        'SELECT threadId, agentId, createdAt, updatedAt FROM chat_threads ORDER BY updatedAt DESC',
      )
      .all()
      .map((row) => ({
        id: String(row.threadId),
        name: null,
        agentId: String(row.agentId),
        organizationId: '',
        createdById: '',
        archived: false,
        createdAt: new Date(Number(row.createdAt)).toISOString(),
        updatedAt: new Date(Number(row.updatedAt)).toISOString(),
      }));
  }

  getThreadMessages(threadId: string): Message[] {
    const row = this.db
      .prepare('SELECT messages FROM chat_threads WHERE threadId=?')
      .get(threadId);
    return row ? (JSON.parse(String(row.messages)) as Message[]) : [];
  }

  private readonly previews = new Map<string, { at: number; text: string }>();

  /** The last line of a chat. Read again only when the chat changed, since the sidebar asks often. */
  preview(threadId: string, updatedAt: number): string {
    const known = this.previews.get(threadId);
    if (known?.at === updatedAt) return known.text;
    const text = chatPreview(this.getThreadMessages(threadId));
    this.previews.set(threadId, { at: updatedAt, text });
    return text;
  }

  /**
   * When the message that started each turn was answered, by message id.
   * shortcut: the newest 500 turns of a chat, keep the times in a table when longer chats need theirs.
   */
  messageTimes(threadId: string): Record<string, number> {
    return Object.fromEntries(
      this.db
        .prepare(
          `SELECT json_extract(message.value, '$.id') AS id, run.createdAt AS at
           FROM (SELECT events, createdAt FROM chat_runs WHERE threadId=? ORDER BY id DESC LIMIT 500) run,
                json_each(run.events, '$[0].input.messages') message
           WHERE json_extract(message.value, '$.role') = 'user'`,
        )
        .all(threadId)
        .map((row) => [String(row.id), Number(row.at)]),
    );
  }

  getThreadEvents(threadId: string): BaseEvent[] {
    return compactEvents(this.historicEvents(threadId));
  }

  getThreadState(threadId: string): Record<string, unknown> | null {
    const snapshot = this.getThreadEvents(threadId)
      .filter((event) => event.type === EventType.STATE_SNAPSHOT)
      .at(-1) as (BaseEvent & { snapshot?: unknown }) | undefined;
    return snapshot?.snapshot && typeof snapshot.snapshot === 'object'
      ? (snapshot.snapshot as Record<string, unknown>)
      : null;
  }

  /**
   * Forget one thread's stored runs and messages. A running thread is never
   * touched: its in-flight run would write the history right back.
   */
  deleteThread(threadId: string) {
    if (this.active.has(threadId)) throw new ThreadRunningError();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM chat_runs WHERE threadId=?').run(threadId);
      this.db
        .prepare('DELETE FROM chat_threads WHERE threadId=?')
        .run(threadId);
      this.db
        .prepare('DELETE FROM thread_authors WHERE threadId=?')
        .run(threadId);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Copies a thread's history up to a message into a new thread: see thread-branch.ts. */
  branchRuns(from: string, to: string, atMessageId: string | null): number {
    if (this.active.has(to)) throw new ThreadRunningError();
    return copyHistoryPrefix(this.db, from, to, atMessageId);
  }

  /**
   * Stores a chat that happened elsewhere, with its own dates. It is one finished run that only
   * brings messages in, so nothing was produced by a Dot and nobody is told that a turn ended.
   */
  importThread(
    threadId: string,
    agentId: string,
    messages: Message[],
    { createdAt, updatedAt }: { createdAt: number; updatedAt: number },
  ) {
    const runId = randomUUID();
    const events = [
      {
        type: EventType.RUN_STARTED,
        threadId,
        runId,
        input: {
          threadId,
          runId,
          messages,
          tools: [],
          context: [],
          state: {},
          forwardedProps: {},
        },
      },
      { type: EventType.RUN_FINISHED, threadId, runId },
    ];
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          'INSERT INTO chat_runs(threadId, runId, agentId, events, createdAt) VALUES (?, ?, ?, ?, ?)',
        )
        .run(threadId, runId, agentId, JSON.stringify(events), updatedAt);
      this.db
        .prepare(
          'INSERT INTO chat_threads(threadId, agentId, messages, createdAt, updatedAt) VALUES (?, ?, ?, ?, ?)',
        )
        .run(threadId, agentId, JSON.stringify(messages), createdAt, updatedAt);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  clearThreads() {
    this.db.exec(
      'DELETE FROM chat_runs; DELETE FROM chat_threads; DELETE FROM thread_authors;',
    );
  }
}

/** Ids of the assistant messages a run produced: stored in the thread and named by its events. */
function runAssistantIds(events: BaseEvent[], messages: Message[]): string[] {
  const mentioned = new Set<string>();
  for (const event of events) {
    const ids = event as BaseEvent & {
      messageId?: unknown;
      parentMessageId?: unknown;
    };
    if (typeof ids.messageId === 'string') mentioned.add(ids.messageId);
    if (typeof ids.parentMessageId === 'string')
      mentioned.add(ids.parentMessageId);
  }
  return messages
    .filter(
      (message) => message.role === 'assistant' && mentioned.has(message.id),
    )
    .map((message) => message.id);
}
