import { Hono } from 'hono';
import { z } from 'zod';
import type { Approval, Handoff } from '../shared/types.js';
import { LeaveOutError, type ApprovalService } from './approval-service.js';
import {
  RoleTryError,
  withTries,
  type RoleTries,
} from './managing/role-tries.js';
import { TRY_MAX } from './dots/new-dots.js';
import type { ApprovalStore } from './approval-store.js';
import type { HandoffStore } from './handoff-store.js';

export interface ApprovalRoutesDeps {
  approvals: Pick<ApprovalService, 'decide'>;
  approvalStore: ApprovalStore;
  /** The HandoffService; typed structurally. Throws `Handoff not found.` / `Handoff is not waiting.` */
  handoffs: { dismiss(id: string): Promise<Handoff> };
  handoffStore: HandoffStore;
  /** The owner tries a new role before they agree to it. */
  roleTries?: Pick<RoleTries, 'start' | 'stop' | 'of'>;
  /** What a deleted Dot left waiting is not listed. */
  isDeleted?: (dotId: string) => boolean;
}

// Query values: an empty string counts as absent.
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess(
    (value) => (value === '' ? undefined : value),
    schema.optional(),
  );
const id = z.string().min(1).max(200);

const approvalQuery = z.object({
  status: optional(
    z.enum(['pending', 'approved', 'denied', 'consumed', 'expired']),
  ),
  threadId: optional(id),
  dotId: optional(id),
});
const handoffQuery = z.object({
  status: optional(z.enum(['waiting', 'done', 'dismissed'])),
  dotId: optional(id),
});
const decisionBody = z
  .object({
    decision: z.enum(['approve', 'deny']),
    note: z.string().max(1000).optional(),
    /** The pieces of a change that the owner unticked. */
    leaveOut: z.array(z.string().max(40)).max(40).optional(),
  })
  .strict();
const tryBody = z
  .object({
    id: z.string().min(1).max(40),
    job: z.string().trim().min(3, 'Write a small job for it.').max(TRY_MAX),
  })
  .strict();

const invalidMessage = (error: z.ZodError) =>
  `Invalid request: ${error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.map(String).join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ')}`.slice(0, 400);

export function approvalRoutes(deps: ApprovalRoutesDeps) {
  const { approvals, approvalStore, handoffs, handoffStore, roleTries } = deps;
  const here = ({ dotId }: { dotId: string }) => !deps.isDeleted?.(dotId);
  const forOwner = (approval: Approval): Approval =>
    withTries(approvalStore.forOwner(approval), roleTries);
  const app = new Hono();

  app.onError((error, c) => {
    if (error instanceof z.ZodError)
      return c.json({ error: invalidMessage(error) }, 400);
    return c.json(
      {
        error:
          'The approval request failed. Check the server configuration and try again.',
      },
      503,
    );
  });

  app.get('/approvals', (c) => {
    const query = approvalQuery.safeParse(c.req.query());
    if (!query.success)
      return c.json({ error: invalidMessage(query.error) }, 400);
    return c.json({
      approvals: approvalStore.list(query.data).filter(here).map(forOwner),
    });
  });

  app.get('/approvals/:id', (c) => {
    const approval = approvalStore.get(c.req.param('id'));
    if (!approval) return c.json({ error: 'Approval not found.' }, 404);
    return c.json(forOwner(approval));
  });

  app.post('/approvals/:id/tries', async (c) => {
    const body = tryBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success)
      return c.json({ error: body.error.issues[0]!.message }, 400);
    const approval = approvalStore.get(c.req.param('id'));
    if (!approval || !roleTries)
      return c.json({ error: 'Approval not found.' }, 404);
    try {
      void roleTries.start(approval.id, body.data.id, body.data.job).done;
    } catch (error) {
      if (error instanceof RoleTryError)
        return c.json({ error: error.message }, 409);
      throw error;
    }
    return c.json(forOwner(approval), 202);
  });

  app.delete('/approvals/:id/tries', (c) => {
    const approval = approvalStore.get(c.req.param('id'));
    if (!approval) return c.json({ error: 'Approval not found.' }, 404);
    roleTries?.stop(approval.id);
    return c.json(forOwner(approval));
  });

  app.post('/approvals/:id', async (c) => {
    const body = decisionBody.safeParse(
      await c.req.json().catch(() => undefined),
    );
    if (!body.success)
      return c.json({ error: invalidMessage(body.error) }, 400);
    try {
      return c.json(
        approvals.decide(
          c.req.param('id'),
          body.data.decision,
          body.data.note,
          body.data.leaveOut,
        ),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'Approval not found.')
        return c.json({ error: message }, 404);
      if (
        message === 'Approval is not pending.' ||
        error instanceof LeaveOutError
      )
        return c.json({ error: message }, 409);
      throw error;
    }
  });

  app.get('/handoffs', (c) => {
    const query = handoffQuery.safeParse(c.req.query());
    if (!query.success)
      return c.json({ error: invalidMessage(query.error) }, 400);
    return c.json({ handoffs: handoffStore.list(query.data).filter(here) });
  });

  app.post('/handoffs/:id/dismiss', async (c) => {
    try {
      return c.json(await handoffs.dismiss(c.req.param('id')));
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message === 'Handoff not found.')
        return c.json({ error: message }, 404);
      if (message === 'Handoff is not waiting.')
        return c.json({ error: message }, 409);
      throw error;
    }
  });

  return app;
}
