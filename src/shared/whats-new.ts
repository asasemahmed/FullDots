// What in a request differs from everything the owner approved before, for the same Dot and tool. It
// says what is new and never that something is safe.

/** `action`: the owner has not approved this tool for this Dot yet, so there is nothing to compare with. */
export type NewFactKind =
  'action' | 'recipient' | 'website' | 'folder' | 'amount';

export interface NewFact {
  kind: NewFactKind;
  /** The address, the website or the folder; for an amount its name, such as "amount (EUR)". */
  text: string;
  amount?: number;
  /** The largest amount of that name the owner approved. */
  most?: number;
}

export const WHATS_NEW_TITLE = 'New compared with what you approved before';

const KIND_NAMES: Record<Exclude<NewFactKind, 'action'>, string> = {
  recipient: 'recipient',
  website: 'website',
  folder: 'folder',
  amount: 'amount',
};

/** "New recipient and website", for one short line. Nothing where there was nothing to compare with. */
export function whatsNewTag(facts: readonly NewFact[] = []): string {
  const kinds = facts.flatMap(({ kind }) =>
    kind === 'action' ? [] : [KIND_NAMES[kind]],
  );
  return kinds.length ? `New ${[...new Set(kinds)].join(' and ')}` : '';
}

/** One fact in words. */
export function factText({ kind, text, amount, most }: NewFact): string {
  if (kind === 'action')
    return 'You have not approved this kind of action for this Dot yet.';
  if (kind === 'amount')
    return `${text}: ${amount}${most === undefined ? '' : `, the most so far was ${most}`}`;
  return `${KIND_NAMES[kind]}: ${text}`;
}
