// What a turn kept from its models, with the words they got instead.
import type { ReceiptLine } from '../../shared/receipt.js';
import type { HiddenFromModel } from './request.js';

const MAX_EXCERPTS = 12;
const count = (many: number, one: string) =>
  `${many} ${one}${many === 1 ? '' : 's'}`;

export function hiddenLines(
  requests: readonly HiddenFromModel[],
): ReceiptLine[] {
  const models = new Set(requests.map(({ model }) => model));
  return [...models].flatMap((model) => {
    const sent = requests.filter((request) => request.model === model);
    // Each request of a turn repeats the ones before it.
    const standIns = new Set(sent.flatMap((request) => request.standIns));
    const excerpts = new Set(sent.flatMap((request) => request.excerpts));
    const leftOut = Math.max(...sent.map((request) => request.leftOut));
    const lines: ReceiptLine[] = [];
    if (standIns.size)
      lines.push({
        state: 'hidden',
        text: `${model} got stand-ins for ${count(standIns.size, 'private name')}`,
        details: [...excerpts].slice(0, MAX_EXCERPTS),
      });
    if (leftOut)
      lines.push({
        state: 'hidden',
        text: `${model} did not get ${count(leftOut, 'picture')}, because private names in ${leftOut === 1 ? 'it' : 'them'} cannot be hidden`,
      });
    return lines;
  });
}
