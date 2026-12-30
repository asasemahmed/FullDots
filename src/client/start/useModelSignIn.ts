// Signing in at a model provider, from the start page and from Settings > Models. The provider's page
// opens in its own window; in the desktop app that is the owner's browser. The server hears the
// answer, so this side only asks it how the sign-in went.
import { useEffect, useRef, useState } from 'react';
import type { SignInStatus } from '../../shared/model-presets';
import { providerRequest } from '../ModelProviderGallery';
import {
  openAuthPopup,
  safeAuthUrl,
  type PopupLike,
} from '../useConnectorAuth';

const ASK_EVERY_MS = 1500;

export type SignInState =
  | { phase: 'idle' }
  | {
      phase: 'waiting';
      presetId: string;
      id?: string;
      url?: string;
      /** The owner compares it with the one on the provider's page. */
      code?: string;
    }
  | { phase: 'failed'; presetId: string; error: string };

export function useModelSignIn(
  onDone: (providerId: string) => void | Promise<void>,
) {
  const [state, setState] = useState<SignInState>({ phase: 'idle' });
  const popup = useRef<PopupLike | null>(null);
  const attempt = useRef(0);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  });

  const stop = (next: SignInState) => {
    attempt.current += 1;
    popup.current?.close();
    popup.current = null;
    setState(next);
  };

  /** Call it straight from the click: a window opened any later is blocked. */
  const start = async (presetId: string, providerId?: string) => {
    popup.current?.close();
    popup.current = openAuthPopup();
    const mine = ++attempt.current;
    setState({ phase: 'waiting', presetId });
    try {
      const begun = await providerRequest<{
        id: string;
        url: string;
        code?: string;
      }>('/model-sign-in', 'POST', {
        presetId,
        ...(providerId ? { providerId } : {}),
      });
      const url = safeAuthUrl(begun.url);
      if (!url) throw new Error('The provider gave no page to sign in on.');
      if (mine !== attempt.current) return;
      popup.current?.location.replace(url);
      setState({
        phase: 'waiting',
        presetId,
        id: begun.id,
        url,
        ...(begun.code ? { code: begun.code } : {}),
      });
    } catch (error) {
      if (mine === attempt.current)
        stop({
          phase: 'failed',
          presetId,
          error: error instanceof Error ? error.message : 'That did not work.',
        });
    }
  };

  const id = state.phase === 'waiting' ? state.id : undefined;
  const presetId = state.phase === 'idle' ? '' : state.presetId;
  useEffect(() => {
    if (!id) return;
    let active = true;
    const timer = setInterval(() => {
      providerRequest<SignInStatus>(`/model-sign-in/${encodeURIComponent(id)}`)
        .then((result) => {
          if (!active || result.status === 'waiting') return;
          active = false;
          if (result.status === 'failed')
            stop({ phase: 'failed', presetId, error: result.error });
          else {
            stop({ phase: 'idle' });
            void done.current(result.providerId);
          }
        })
        // The server may be starting again: the next question finds out.
        .catch(() => undefined);
    }, ASK_EVERY_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [id, presetId]);
  useEffect(
    () => () => {
      attempt.current += 1;
      popup.current?.close();
    },
    [],
  );

  return { state, start, cancel: () => stop({ phase: 'idle' }) };
}
