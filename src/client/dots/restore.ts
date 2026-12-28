import type { RestoredDot } from '../../shared/deleted-dots';
import type { Dot } from '../../shared/types';
import { api } from '../api';

const list = new Intl.ListFormat('en', { type: 'conjunction' });

/** Brings a deleted Dot back. Returns what the owner has to know then; empty when all is as it was. */
export async function restoreDot({
  id,
  name,
}: Pick<Dot, 'id' | 'name'>): Promise<string> {
  const { stillOff } = await api<RestoredDot>(
    `/deleted-dots/${id}/restore`,
    'POST',
  );
  return stillOff.length
    ? `${name} is back, but does not answer in ${list.format(stillOff)} any more. You can change that in Settings under Channels.`
    : '';
}
