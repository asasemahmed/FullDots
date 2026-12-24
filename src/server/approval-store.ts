import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { OutsideSource } from '../shared/outside-text.js';
import type { Approval, ApprovalStatus, UnseenFact } from '../shared/types.js';
import { factsOfShown, type ActionFact } from './whats-new/action-facts.js';
import { ApprovedBefore } from './whats-new/approved-before.js';

export type ApprovalCreateInput = Omit<
  Approval,
  | 'id'
  | 'status'
  | 'note'
  | 'createdAt'
  | 'expiresAt'
  | 'decidedAt'
  | 'consumedAt'
  | 'whatsNew'
> & {
  ttlMs: number;
  /** What the action touches, to say what is new in it. Without them nothing is said. */
  facts?: ActionFact[];
};

export interface ApprovalFilter {
  status?: ApprovalStatus;
  threadId?: string;
  dotId?: string;
  limit?: number;
}

const DEFAULT_LIMIT = 100;

const factsIn = (row: Record<string, unknown>) =>
  typeof row.facts === 'string'
    ? (JSON.parse(row.facts) as ActionFact[])
    : undefined;

export class ApprovalStore {
  private before: ApprovedBefore;

  /** `now` is injectable for tests. */
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS approvals(id TEXT PRIMARY KEY, threadId TEXT NOT NULL, dotId TEXT NOT NULL, toolCallId TEXT NOT NULL,
      tool TEXT NOT NULL, argsHash TEXT, summary TEXT NOT NULL, argsRedacted TEXT NOT NULL, status TEXT NOT NULL, note TEXT,
      createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL, decidedAt INTEGER, consumedAt INTEGER);
      CREATE UNIQUE INDEX IF NOT EXISTS approvals_call ON approvals(threadId, toolCallId);
      CREATE INDEX IF NOT EXISTS approvals_status ON approvals(status, createdAt);`);
    const columns = db.prepare('PRAGMA table_info(approvals)').all();
    for (const added of ['argsPreview', 'unseen', 'facts', 'outside'])
      if (!columns.some((row) => row.name === added))
        db.exec(`ALTER TABLE approvals ADD COLUMN ${added} TEXT`);
    this.clearExpiredPreviews();
    this.before = new ApprovedBefore(db);
    if (this.before.isEmpty()) this.learnFromEarlier();
  }

  /** What was approved before FullDots compared requests, so that not everything looks new. */
  private learnFromEarlier() {
    const rows = this.db
      .prepare(
        "SELECT dotId, tool, argsRedacted FROM approvals WHERE argsHash IS NOT NULL AND decidedAt IS NOT NULL AND status<>'denied'",
      )
      .all();
    for (const { dotId, tool, argsRedacted } of rows)
      this.before.add(
        String(dotId),
        String(tool),
        factsOfShown(String(tool), String(argsRedacted)),
      );
  }

  /** What is new is worked out on every read: each approval can make it known. */
  private newIn(
    approval: Pick<Approval, 'dotId' | 'tool' | 'status'>,
    facts: ActionFact[] | undefined,
  ): Pick<Approval, 'whatsNew'> {
    if (!facts || approval.status !== 'pending') return {};
    const whatsNew = this.before.whatsNew(approval.dotId, approval.tool, facts);
    return whatsNew.length ? { whatsNew } : {};
  }

  private toApproval = (row: Record<string, unknown>): Approval => {
    const stored = { ...row };
    delete stored.argsPreview;
    delete stored.unseen;
    delete stored.facts;
    delete stored.outside;
    const approval = stored as unknown as Approval;
    return {
      ...approval,
      ...(typeof row.unseen === 'string'
        ? { unseen: JSON.parse(row.unseen) as UnseenFact[] }
        : {}),
      ...(typeof row.outside === 'string'
        ? { outside: JSON.parse(row.outside) as OutsideSource[] }
        : {}),
      ...this.newIn(approval, factsIn(row)),
    };
  };

  /** Idempotent on (threadId, toolCallId): a repeat call returns the stored row. */
  create(input: ApprovalCreateInput): Approval {
    const existing = this.byToolCall(input.threadId, input.toolCallId);
    if (existing) return existing;
    const createdAt = this.now();
    const approval: Approval = {
      id: randomUUID(),
      threadId: input.threadId,
      dotId: input.dotId,
      toolCallId: input.toolCallId,
      tool: input.tool,
      argsHash: input.argsHash,
      summary: input.summary,
      argsRedacted: input.argsRedacted,
      ...(input.unseen?.length ? { unseen: input.unseen } : {}),
      ...(input.outside?.length ? { outside: input.outside } : {}),
      status: 'pending',
      note: null,
      createdAt,
      expiresAt: createdAt + input.ttlMs,
      decidedAt: null,
      consumedAt: null,
    };
    Object.assign(approval, this.newIn(approval, input.facts));
    this.db
      .prepare(
        'INSERT INTO approvals(id,threadId,dotId,toolCallId,tool,argsHash,summary,argsRedacted,status,note,createdAt,expiresAt,decidedAt,consumedAt,argsPreview,unseen,facts,outside) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        approval.id,
        approval.threadId,
        approval.dotId,
        approval.toolCallId,
        approval.tool,
        approval.argsHash,
        approval.summary,
        approval.argsRedacted,
        approval.status,
        approval.note,
        approval.createdAt,
        approval.expiresAt,
        approval.decidedAt,
        approval.consumedAt,
        input.tool === 'desktop_type' && typeof input.argsPreview === 'string'
          ? input.argsPreview
          : null,
        approval.unseen ? JSON.stringify(approval.unseen) : null,
        input.facts ? JSON.stringify(input.facts) : null,
        approval.outside ? JSON.stringify(approval.outside) : null,
      );
    return approval;
  }

  byToolCall(threadId: string, toolCallId: string): Approval | undefined {
    this.clearExpiredPreviews();
    const row = this.db
      .prepare('SELECT * FROM approvals WHERE threadId=? AND toolCallId=?')
      .get(threadId, toolCallId);
    return row ? this.toApproval(row) : undefined;
  }

  get(id: string): Approval | undefined {
    this.clearExpiredPreviews();
    const row = this.db.prepare('SELECT * FROM approvals WHERE id=?').get(id);
    return row ? this.toApproval(row) : undefined;
  }

  /** Newest first. */
  list(filter: ApprovalFilter = {}): Approval[] {
    this.clearExpiredPreviews();
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (filter.status) {
      where.push('status=?');
      params.push(filter.status);
    }
    if (filter.threadId) {
      where.push('threadId=?');
      params.push(filter.threadId);
    }
    if (filter.dotId) {
      where.push('dotId=?');
      params.push(filter.dotId);
    }
    params.push(
      filter.limit !== undefined && filter.limit > 0
        ? Math.floor(filter.limit)
        : DEFAULT_LIMIT,
    );
    return this.db
      .prepare(
        `SELECT * FROM approvals${where.length ? ` WHERE ${where.join(' AND ')}` : ''} ORDER BY createdAt DESC, rowid DESC LIMIT ?`,
      )
      .all(...params)
      .map(this.toApproval);
  }

  /** Only from 'pending' and before its expiry; otherwise throws. */
  decide(id: string, decision: 'approve' | 'deny', note?: string): Approval {
    const now = this.now();
    this.db
      .prepare(
        "UPDATE approvals SET status='expired', argsPreview=NULL WHERE id=? AND status='pending' AND expiresAt<=?",
      )
      .run(id, now);
    const row = this.db
      .prepare(
        "UPDATE approvals SET status=?, note=?, decidedAt=?, argsPreview=NULL WHERE id=? AND status='pending' RETURNING *",
      )
      .get(
        decision === 'approve' ? 'approved' : 'denied',
        note ?? null,
        now,
        id,
      );
    if (row) {
      const facts = factsIn(row);
      if (decision === 'approve' && facts)
        this.before.add(String(row.dotId), String(row.tool), facts);
      return this.toApproval(row);
    }
    if (!this.get(id)) throw new Error('Approval not found.');
    throw new Error('Approval is not pending.');
  }

  /**
   * Atomic single use: the first caller flips one approved, unexpired row to consumed; later callers
   * get undefined. An approval that was never used stops counting at its expiry like a pending one.
   */
  consume(
    threadId: string,
    argsHash: string,
    approvalId?: string,
  ): Approval | undefined {
    const now = this.now();
    const row = this.db
      .prepare(
        `UPDATE approvals SET status='consumed', consumedAt=?, argsPreview=NULL WHERE id=(SELECT id FROM approvals WHERE threadId=? AND argsHash=? AND status='approved' AND expiresAt>? AND (? IS NULL OR id=?) ORDER BY decidedAt, createdAt, rowid LIMIT 1) RETURNING *`,
      )
      .get(
        now,
        threadId,
        argsHash,
        now,
        approvalId ?? null,
        approvalId ?? null,
      );
    return row ? this.toApproval(row) : undefined;
  }

  /** An approval not used on its resume turn stops counting: true when it was still approved. */
  lapse(id: string): boolean {
    const result = this.db
      .prepare(
        "UPDATE approvals SET status='expired', argsPreview=NULL WHERE id=? AND status='approved'",
      )
      .run(id);
    return Number(result.changes) > 0;
  }

  /** Marks every pending or approved-but-unused approval past its expiry; returns how many. */
  expire(now: number = this.now()): number {
    const result = this.db
      .prepare(
        "UPDATE approvals SET status='expired', argsPreview=NULL WHERE status IN ('pending', 'approved') AND expiresAt<=?",
      )
      .run(now);
    return Number(result.changes);
  }

  /** Threads with at least one non-expired pending approval. */
  pendingThreadIds(): string[] {
    return this.db
      .prepare(
        "SELECT DISTINCT threadId FROM approvals WHERE status='pending' AND expiresAt>? ORDER BY threadId",
      )
      .all(this.now())
      .map((row) => String(row.threadId));
  }

  /** Only the owner approval routes may add the removable text to a response. */
  forOwner(approval: Approval): Approval {
    this.clearExpiredPreviews();
    const row = this.db
      .prepare(
        'SELECT argsPreview FROM approvals WHERE id=? AND tool=? AND status=? AND expiresAt>?',
      )
      .get(approval.id, 'desktop_type', 'pending', this.now());
    return approval.tool === 'desktop_type'
      ? {
          ...approval,
          argsPreview:
            approval.status === 'pending' &&
            typeof row?.argsPreview === 'string'
              ? row.argsPreview
              : null,
        }
      : approval;
  }

  /** Channels receive a count, never the proposed text. */
  desktopTypeCharacters(id: string): number | undefined {
    this.clearExpiredPreviews();
    const row = this.db
      .prepare(
        'SELECT argsPreview FROM approvals WHERE id=? AND tool=? AND status=? AND expiresAt>?',
      )
      .get(id, 'desktop_type', 'pending', this.now());
    return typeof row?.argsPreview === 'string'
      ? row.argsPreview.length
      : undefined;
  }

  private clearExpiredPreviews() {
    this.db
      .prepare(
        "UPDATE approvals SET argsPreview=NULL WHERE argsPreview IS NOT NULL AND (status<>'pending' OR expiresAt<=?)",
      )
      .run(this.now());
  }
}
