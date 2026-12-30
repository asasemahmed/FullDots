// Back and Forward in the strip along the top. They stay inside FullDots: what was open in this window
// before it, such as another website or the start screen of the desktop app, is not theirs to open.
import { useSyncExternalStore } from 'react';
import { ArrowLeft, ArrowRight } from 'lucide-react';

const watch = (changed: () => void) => {
  const pages = window.navigation;
  pages?.addEventListener('currententrychange', changed);
  return () => pages?.removeEventListener('currententrychange', changed);
};
const canGo = (way: 'canGoBack' | 'canGoForward') => () =>
  window.navigation ? window.navigation[way] : undefined;
const unknown = () => undefined;

export function HistoryButtons() {
  const back = useSyncExternalStore(watch, canGo('canGoBack'), unknown);
  const forward = useSyncExternalStore(watch, canGo('canGoForward'), unknown);
  // An older browser does not tell where Back leads to; it has buttons of its own.
  if (back === undefined) return null;
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label="Back"
        title="Back"
        disabled={!back}
        onClick={() => history.back()}
      >
        <ArrowLeft size={16} aria-hidden />
      </button>
      <button
        type="button"
        className="icon-button"
        aria-label="Forward"
        title="Forward"
        disabled={!forward}
        onClick={() => history.forward()}
      >
        <ArrowRight size={16} aria-hidden />
      </button>
    </>
  );
}
