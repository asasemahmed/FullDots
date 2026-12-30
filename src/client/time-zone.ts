// Says to the server which time zone the owner is in, so that a Dot knows when "tomorrow at nine" is.
import { useEffect, useRef } from 'react';
import type { Settings } from '../shared/types';
import { api } from './api';

export const browserTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

/** Once per visit: two devices in different places must not correct each other all day. */
export function useTimeZone(settings: Settings | undefined) {
  const said = useRef(false);
  useEffect(() => {
    if (!settings || said.current) return;
    said.current = true;
    const timeZone = browserTimeZone();
    if (timeZone !== settings.timeZone)
      // When it does not arrive, the next visit says it again.
      api('/settings', 'PATCH', { timeZone }).catch(() => {});
  }, [settings]);
}
