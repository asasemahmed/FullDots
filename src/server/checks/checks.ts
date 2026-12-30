// Checks: scheduled runs that only look. The owner hears about a run that found something; a run that found
// nothing stays in the history of its task.
//
// Telling is what happens by itself. A run is quiet only when the Dot said so as its last word, so an error,
// a limit or a forgotten call reaches the owner.
import { defineTool } from '@copilotkit/runtime/v2';
import { defineChatMiddleware, type AnyTextAdapter } from '@tanstack/ai';
import { z } from 'zod';
import type { Dot, TurnSource } from '../../shared/types.js';
import type { McpToolMeta } from '../approvals.js';
import { answeringWith, say, streamOf } from '../scripted-calls.js';
import { NOTHING_TO_TELL, onlyLooks } from './tools.js';

const checkPrompt = `This turn is a check. It runs again and again while the owner is away, and it only looks: you have reading tools and nothing else, so leave out whatever these instructions say about other tools, and never say that you changed or sent something. Earlier checks are in this conversation: compare with them, and do not tell again what one of them told unless it has changed. Look first. If there is nothing the owner needs to know, call ${NOTHING_TO_TELL} on its own, and the check is over. Otherwise reply with the news in one to three short sentences. The owner gets exactly that text as a message, so begin with what is new, not with what you did. When you could not look at something, tell the owner what and why.`;

const nothingToTellInput = z
  .object({
    note: z
      .string()
      .trim()
      .min(1)
      .max(300)
      .describe(
        "One short line for the history of this check, in the owner's language, with what you looked at. For example: Nothing new. 3 open orders, all paid.",
      ),
  })
  .strict();

/** One run of a check. */
export class CheckTurn {
  readonly prompt = checkPrompt;
  private note?: string;
  /** The calls since the model was last asked. */
  private calls: string[] = [];

  constructor(
    private mcpInfo: (tool: string) => McpToolMeta | undefined,
    private foundNothing: () => void,
  ) {}

  offers = (tool: string): boolean =>
    tool === NOTHING_TO_TELL || onlyLooks(tool, this.mcpInfo(tool));

  tool() {
    return defineTool({
      name: NOTHING_TO_TELL,
      description:
        'End this check without a message to the owner, because there is nothing they need to know. Call it on its own, after you have looked.',
      parameters: nothingToTellInput,
      execute: async ({ note }) => {
        this.note = note;
        return { noted: true };
      },
    });
  }

  readonly middleware = defineChatMiddleware({
    name: 'check',
    onAfterToolCall: (_ctx, info) => {
      this.calls.push(info.toolName);
    },
  });

  /** The Dot's model, which is not asked again once it has nothing to tell. */
  adapter<Adapter extends AnyTextAdapter>(model: Adapter): Adapter {
    return answeringWith(model, (options) => {
      const { note } = this;
      const calls = this.calls.splice(0);
      this.note = undefined;
      // Next to another call it came too early: the Dot has not seen that result yet.
      if (!note || calls.length !== 1) return model.chatStream(options);
      this.foundNothing();
      return streamOf(say(note, options));
    });
  }
}

export class Checks {
  /** Tasks whose latest run found nothing, until the runner has asked. */
  private readonly quiet = new Set<string>();

  constructor(private isCheck: (taskId: string) => boolean) {}

  forTurn(turn: {
    source: TurnSource | 'chat';
    ref?: string;
    mcpInfo: (tool: string) => McpToolMeta | undefined;
  }): CheckTurn | undefined {
    const { source, ref, mcpInfo } = turn;
    if (source !== 'task' || !ref || !this.isCheck(ref)) return undefined;
    this.quiet.delete(ref);
    return new CheckTurn(mcpInfo, () => this.quiet.add(ref));
  }

  /** True once for a run that found nothing to tell. */
  wasQuiet(taskId: string): boolean {
    return this.quiet.delete(taskId);
  }
}

/** Why this Dot cannot do checks; undefined when it can. */
export const checkProblem = (
  dot: Pick<Dot, 'name' | 'agentEndpoint'> | undefined,
): string | undefined =>
  dot?.agentEndpoint
    ? `${dot.name} works through your own agent, and FullDots cannot limit that to looking. Choose another Dot for a check.`
    : undefined;
