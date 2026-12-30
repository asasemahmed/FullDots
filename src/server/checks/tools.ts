// What a check may use: tools that only read. The others are not offered to the model at all.
import { ASK_SPACE_FILE } from '../../shared/file-reader.js';
import type { McpToolMeta } from '../approvals.js';
import { onlyReads } from '../by-heart/service.js';
import {
  composioSlug,
  isComposioRead,
  isComposioTool,
} from '../composio-approval.js';

/** Says that the check found nothing. Ends the run. */
export const NOTHING_TO_TELL = 'nothing_to_tell';

/** Reading tools that a Dot never does by heart, because what they give depends on more than their input. */
const LOOKING = new Set([
  ASK_SPACE_FILE,
  'search_past_chats',
  'list_reminders',
  'computer_navigate',
  'computer_search',
  'computer_snapshot',
  'computer_read',
  'computer_screenshot',
  'computer_scroll',
  'computer_files_read',
  'computer_files_list',
]);

/** Fails closed: a tool that is not known to only read is left out. */
export function onlyLooks(tool: string, mcp?: McpToolMeta): boolean {
  return (
    LOOKING.has(tool) ||
    onlyReads(tool, mcp) ||
    (isComposioTool(tool) && isComposioRead(composioSlug(tool)))
  );
}
