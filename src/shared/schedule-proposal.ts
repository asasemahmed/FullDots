// A schedule that a Dot proposes in a chat. It is only a filled-in form: the owner turns it on.
import type { Task } from './types.js';

/** The tool a Dot proposes with. */
export const PROPOSE_SCHEDULE = 'propose_schedule';

/** What a new task needs. Either `clock` or `intervalSeconds` is set. */
export type ScheduleProposal = Pick<
  Task,
  'prompt' | 'clock' | 'intervalSeconds'
> & { kind: 'repeat' | 'check' };

/** The proposal in the result of the tool, or undefined (including for an error). */
export function parseProposal(
  toolName: string,
  raw: string | undefined,
): ScheduleProposal | undefined {
  if (toolName !== PROPOSE_SCHEDULE || !raw) return undefined;
  try {
    const { status, proposal } = JSON.parse(raw) as {
      status?: unknown;
      proposal?: ScheduleProposal;
    };
    return status === 'proposed' && typeof proposal?.prompt === 'string'
      ? proposal
      : undefined;
  } catch {
    return undefined;
  }
}
