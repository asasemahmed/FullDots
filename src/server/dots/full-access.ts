// Full access: the owner lets a Dot use everything they have. What was set for the Dot before stays as it is
// in the database, and counts again once Full access is off. So there are two views of a Dot: the stored one,
// which the form shows and saves, and the one it acts with.
import type { DatabaseSync } from 'node:sqlite';
import { MANAGE_AREAS } from '../../shared/managing.js';
import type { Dot } from '../../shared/types.js';

/** False for a deleted Dot, and for one on the owner's own agent, which has none of FullDots' tools. */
export function hasFullAccess(db: DatabaseSync, dotId: string): boolean {
  return !!db
    .prepare(
      `SELECT 1 FROM dots WHERE id=? AND fullAccess=1 AND deletedAt IS NULL
       AND coalesce(agentEndpoint, '')=''`,
    )
    .get(dotId);
}

/**
 * Another Dot as a Dot with Full access is told about it. That one reaches all the Dots, and one line of a
 * role that was written after text from outside would mark every chat of it, so the role is left out.
 */
export const namedForFullAccess = (dot: Dot): Dot =>
  dot.wroteAfter?.length ? { ...dot, instructions: '', wroteAfter: null } : dot;

/** The Dot as it acts. Never save this one, and never show it in the form. */
export function asItActs(dot: Dot, spaceIds: readonly string[]): Dot {
  return dot.fullAccess && !dot.agentEndpoint
    ? {
        ...dot,
        approvalMode: 'off',
        spaceIds: [...spaceIds].sort(),
        researchAllowed: true,
        memoryAllowed: true,
        historySearch: true,
        manages: [...MANAGE_AREAS],
        composioAllowed: true,
        composioToolkits: [],
      }
    : dot;
}
