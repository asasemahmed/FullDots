// A Dot with Full access whose own settings allow next to nothing, on an install with a mail service.
import type { ManageArea } from '../../src/shared/managing.js';
import type { ApprovalMode } from '../../src/shared/types.js';
import type { FakeComputer } from './fake-computer.js';
import { mailService } from './mail-service.js';
import { cleanups, managedDot } from './managed-dot.js';

export { READ_MAIL, SEND_MAIL } from './mail-service.js';

export async function fullDot({
  areas = [],
  mode = 'writes',
  full = true,
  computer,
  file,
}: {
  /** What the owner lets it change without Full access. */
  areas?: ManageArea[];
  mode?: ApprovalMode;
  full?: boolean;
  computer?: FakeComputer;
  file?: string;
} = {}) {
  const t = managedDot({
    areas,
    mode,
    ...(computer ? { computer } : {}),
    ...(file ? { file } : {}),
  });
  const { mails, connect } = mailService(t.platform, cleanups);
  const mail = await connect();
  t.workspace.updateDot(t.dot.id, {
    ...t.workspace.dot(t.dot.id)!,
    memoryAllowed: false,
    researchAllowed: false,
  });
  if (full) t.workspace.setFullAccess(t.dot.id, true);
  /** One message of the owner, with what the model does about it. */
  const run = async (...replies: Parameters<typeof t.replies.push>) => {
    t.replies.push(...replies);
    await t.say();
    t.replies.length = 0;
  };
  const named = (name: string) =>
    t.workspace.dots().find((dot) => dot.name === name);
  return { ...t, mails, mail, connect, run, named };
}
