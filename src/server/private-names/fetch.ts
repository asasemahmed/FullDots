// Stands between FullDots and a hosted model, so that no part of FullDots has to think of private names:
// everything behind it works with the real ones, and the model never gets them.
import type { HiddenNames } from './store.js';
import { withRealNames } from './reply.js';
import { hideInRequest, type HiddenFromModel } from './request.js';

type Fetch = typeof fetch;

/** Not an error to throw: the model library would only say that the connection failed. */
const refuse = (message: string) =>
  Response.json({ error: { message } }, { status: 400 });

export function withPrivateNames(
  base: Fetch,
  options: {
    model: string;
    names: () => HiddenNames;
    onHidden?: (hidden: HiddenFromModel) => void;
  },
): Fetch {
  return async (input, init) => {
    const names = options.names();
    const { unreadable, sendMedia, standIns } = names;
    if (unreadable.length)
      return refuse(
        'FullDots cannot read some of your private names any more, so it does not send anything to a hosted model. Delete them in Settings → Private names and enter them again.',
      );
    if (!names.names.length) return base(input, init);
    if (typeof init?.body !== 'string') {
      if (sendMedia) return base(input, init);
      return refuse(
        'A recording can hold private names, and FullDots cannot hide them in it. Choose a speech model on your own computer, or allow pictures and recordings in Settings → Private names.',
      );
    }
    const { body, hidden } = hideInRequest(init.body, names);
    if (hidden) options.onHidden?.({ model: options.model, ...hidden });
    return withRealNames(await base(input, { ...init, body }), standIns);
  };
}
