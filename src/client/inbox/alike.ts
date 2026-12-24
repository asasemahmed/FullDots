// Requests that only repeat each other are shown as one closed group, so that the one that differs stands
// alone. The group is there to be opened: every request in it still gets its own decision.
import { mcpToolName } from '../../shared/step-label';
import type { Approval } from '../../shared/types';

/** Two are read as quickly as a group is opened. */
const GROUP_FROM = 3;

const standsOut = ({ whatsNew, unseen, outside, argsHash }: Approval) =>
  !!whatsNew?.length ||
  !!unseen?.length ||
  !!outside?.length ||
  argsHash === null;

/** Every request, in its order; those of one Dot for one tool together when nothing in them is new. */
export function groupAlike(approvals: readonly Approval[]): Approval[][] {
  const groups = new Map<string, Approval[]>();
  for (const approval of approvals) {
    const key = standsOut(approval)
      ? approval.id
      : `${approval.dotId} ${approval.tool}`;
    groups.set(key, [...(groups.get(key) ?? []), approval]);
  }
  return [...groups.values()].flatMap((group) =>
    group.length < GROUP_FROM ? group.map((approval) => [approval]) : [group],
  );
}

/** The tool in words: "send email in mail". */
export function toolText(tool: string): string {
  const connector = mcpToolName(tool);
  const words = (connector?.tool ?? tool).replace(/[_-]+/g, ' ').trim();
  return connector ? `${words} in ${connector.connector}` : words;
}
