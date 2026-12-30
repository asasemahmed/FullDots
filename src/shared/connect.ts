// The card in a chat with which the owner connects a service: what it needs to do that with one click.
import { ADD_CONNECTOR } from './managing.js';

/** How the owner proves to a service who they are. */
export type SignIn = 'browser' | 'key' | 'none';

/** What the owner pastes. The key itself goes from the card to the server, and never through the chat. */
export interface ConnectKey {
  /** What it is saved under, and the header it is sent in. */
  variable: string;
  header: string;
  /** "Linear API key" */
  label: string;
  /** Where to make it, or where that is described. */
  page?: string;
  /** One sentence on how to make it. */
  hint?: string;
}

/** What is left to do for a connector, so that the click that approves it can do that too. */
export interface ConnectOffer {
  presetId: string | null;
  /** The only place the key goes to. */
  host: string;
  signIn: SignIn;
  /** Only when `signIn` is 'key'. */
  key?: ConnectKey;
  /** The owner has it already, so its address is not something the Dot could have made up. */
  yours?: true;
}

/**
 * The result of an `add_connector` that names no service: the owner chooses one on a card. The card has an id of
 * its own, because some providers use the same ids for their calls again and again.
 */
export function connectChoice(
  tool: string,
  raw: string | undefined,
): { service: string; card: string } | undefined {
  if (tool !== ADD_CONNECTOR || !raw) return undefined;
  try {
    const { status, service, card } = JSON.parse(raw) as Record<
      string,
      unknown
    >;
    return status === 'choose' && typeof card === 'string'
      ? { service: typeof service === 'string' ? service : '', card }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The start of a reference to such a card, where others name an approval. */
const CALL = 'call:';
export const callRef = (toolCallId: string, card: string) =>
  `${CALL}${toolCallId}#${card}`;
/** The call that opened the card in such a reference; undefined when it names an approval. */
export const callIn = (ref: string): string | undefined =>
  /^call:(.+)#[^#]*$/s.exec(ref)?.[1];
