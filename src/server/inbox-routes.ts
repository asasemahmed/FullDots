// GET /api/inbox and the item actions. The inbox lists what waits for the owner (pending approvals,
// waiting handoffs, open questions, reminders) and the finished work of background turns.
import { Hono } from 'hono';
import { z } from 'zod';
import { PREPARED_MAX, type InboxResponse } from '../shared/inbox.js';
import type { Reminder } from '../shared/reminders.js';
import {
  ANSWER_LIMIT,
  InboxError,
  type InboxService,
} from './inbox-service.js';
import { withTries, type RoleTries } from './managing/role-tries.js';
import { withChanges } from './receipt/routes.js';
import { signingFolders } from './signing/folders.js';
import type { WorkspaceStore } from './workspace.js';

/** How many decided items of a kind the inbox shows at most. */
const LIST_LIMIT = 100;

const answerBody = z
  .object({ text: z.string().trim().min(1).max(ANSWER_LIMIT) })
  .strict();

const choiceBody = z
  .object({
    choice: z
      .number()
      .int()
      .min(0)
      .max(PREPARED_MAX - 1),
  })
  .strict();

/** Everything the inbox shows, with its counts. */
export function inboxSnapshot(workspace: WorkspaceStore): InboxResponse {
  const deleted = new Set(workspace.deletedDotIds());
  const here = ({ dotId }: { dotId: string }) => !deleted.has(dotId);
  // A reminder is the owner's own; only the way to its chat is gone.
  const own = (reminder: Reminder) =>
    reminder.dotId && deleted.has(reminder.dotId)
      ? { ...reminder, dotId: null, threadId: null }
      : reminder;
  const reminders = {
    due: workspace.reminders.due().map(own),
    coming: workspace.reminders.coming().map(own),
  };
  const { clock, latest } = workspace.brief.get();
  const voiceNotes = workspace.voiceNotes.list().filter(here);
  const approvals = workspace.approvals
    .list({ status: 'pending' })
    .filter(here);
  const folders = signingFolders(workspace.signing).filter(here);
  const toSign = folders.reduce((sum, { actions }) => sum + actions.length, 0);
  const handoffs = workspace.handoffs
    .list({ status: 'waiting', limit: LIST_LIMIT })
    .filter(here);
  const questions = workspace.inbox.list('question', LIST_LIMIT).filter(here);
  const memory = workspace.inbox.list('memory', LIST_LIMIT).filter(here);
  const done = workspace.inbox.list('result', LIST_LIMIT).filter(here);
  const results = done.map((item) => {
    const assumptions = workspace.assumptions.ofItem(item.id);
    const receipt = workspace.receipts.ofItem(item.id);
    return {
      ...item,
      ...(assumptions.length ? { assumptions } : {}),
      ...(receipt ? { receipt: withChanges(workspace, receipt) } : {}),
    };
  });
  const counts = workspace.inbox.counts([...deleted]);
  return {
    counts: {
      reminders: reminders.due.length,
      voice: voiceNotes.length,
      approvals: approvals.length,
      toSign,
      handoffs: handoffs.length,
      questions: counts.questions,
      results: counts.results,
      unread: counts.unread,
      needsYou:
        reminders.due.length +
        voiceNotes.length +
        approvals.length +
        toSign +
        handoffs.length +
        counts.questions,
    },
    brief: { clock, latest },
    reminders,
    voiceNotes,
    approvals,
    folders,
    handoffs,
    questions,
    memory,
    results,
  };
}

export function inboxRoutes(deps: {
  workspace: WorkspaceStore;
  inbox: Pick<InboxService, 'answer' | 'archive' | 'choose' | 'read'>;
  /** The owner tries a new role on the card here as well. */
  roleTries?: Pick<RoleTries, 'of'>;
}) {
  const app = new Hono();
  const act = (run: () => unknown) => {
    try {
      return { ok: true as const, value: run() };
    } catch (error) {
      if (error instanceof InboxError)
        return { ok: false as const, status: error.status, error };
      throw error;
    }
  };

  app.get('/inbox', (c) => {
    const inbox = inboxSnapshot(deps.workspace);
    return c.json({
      ...inbox,
      approvals: inbox.approvals.map((approval) =>
        withTries(approval, deps.roleTries),
      ),
    });
  });

  app.post('/inbox/:id/read', (c) => {
    const done = act(() => deps.inbox.read(c.req.param('id')));
    return done.ok
      ? c.json(done.value)
      : c.json({ error: done.error.message }, done.status);
  });

  app.post('/inbox/:id/archive', (c) => {
    const done = act(() => deps.inbox.archive(c.req.param('id')));
    return done.ok
      ? c.json(done.value)
      : c.json({ error: done.error.message }, done.status);
  });

  app.post('/inbox/:id/answer', async (c) => {
    const body = answerBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(
        {
          error: `Write an answer of 1 to ${ANSWER_LIMIT.toLocaleString('en-US')} characters.`,
        },
        400,
      );
    const done = act(() =>
      deps.inbox.answer(c.req.param('id'), body.data.text),
    );
    return done.ok
      ? c.json(done.value)
      : c.json({ error: done.error.message }, done.status);
  });

  app.post('/inbox/:id/choose', async (c) => {
    const body = choiceBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'Choose one of the versions.' }, 400);
    const done = act(() =>
      deps.inbox.choose(c.req.param('id'), body.data.choice),
    );
    return done.ok
      ? c.json(done.value)
      : c.json({ error: done.error.message }, done.status);
  });

  return app;
}
