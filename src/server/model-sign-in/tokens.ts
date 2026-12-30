// A sign-in that is kept in the place of an API key: its access token, renewed shortly before it ends.
import type { ModelProviderStore } from '../model-provider-store.js';

const REFRESH_EARLY_MS = 2 * 60_000;

export interface TokenSession {
  accessToken: string;
  /** Empty once the sign-in has ended. */
  refreshToken: string;
  expiresAt: number;
}

export class SignInTokens<S extends TokenSession> {
  private readonly refreshing = new Map<string, Promise<string>>();

  constructor(
    private readonly options: {
      store: ModelProviderStore;
      now: () => number;
      read: (stored?: string) => S | undefined;
      /** New tokens; undefined when the provider has ended the sign-in. Throws when it is only down. */
      renew: (session: S) => Promise<TokenSession | undefined>;
      /** What the owner reads once the sign-in has ended. */
      ended: string;
    },
  ) {}

  /** A token that works now, for the provider `id`. */
  async token(id: string): Promise<string> {
    const { store, read, now, ended } = this.options;
    const session = read(store.readKey(id));
    if (!session?.refreshToken) throw new Error(ended);
    if (session.expiresAt - REFRESH_EARLY_MS > now())
      return session.accessToken;
    // A refresh token works once: two turns at the same moment share one refresh.
    let running = this.refreshing.get(id);
    if (!running) {
      running = this.refresh(id, session).finally(() =>
        this.refreshing.delete(id),
      );
      this.refreshing.set(id, running);
    }
    return running;
  }

  private async refresh(id: string, session: S): Promise<string> {
    const { store, renew, ended } = this.options;
    const next = await renew(session);
    store.renewKey(
      id,
      JSON.stringify({
        ...session,
        ...(next ?? { accessToken: '', refreshToken: '' }),
      }),
    );
    if (!next) throw new Error(ended);
    return next.accessToken;
  }
}
