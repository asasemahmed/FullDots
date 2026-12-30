// The dates between messages: when a turn began, shown again after a quiet hour or on another day.
import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import { chatGroupFor } from './sidebar/chat-groups';

const QUIET_MS = 60 * 60_000;

/** Keeps the times worth showing: the first one, and each that follows an hour of quiet or a new day. */
export function turnMoments(
  times: readonly (number | undefined)[],
): (number | undefined)[] {
  let last: number | undefined;
  return times.map((time) => {
    if (time === undefined) return undefined;
    const shown =
      last === undefined ||
      time - last > QUIET_MS ||
      new Date(time).toDateString() !== new Date(last).toDateString();
    last = time;
    return shown ? time : undefined;
  });
}

/** "Today 9:41", "Yesterday 18:05", "Wed, Dec 16 12:10". */
export function momentText(time: number, now = Date.now()): string {
  const date = new Date(time);
  const group = chatGroupFor(time, now);
  const day =
    group === 'today'
      ? 'Today'
      : group === 'yesterday'
        ? 'Yesterday'
        : date.toLocaleDateString(undefined, {
            weekday: 'short',
            month: 'short',
            day: 'numeric',
            ...(date.getFullYear() === new Date(now).getFullYear()
              ? {}
              : { year: 'numeric' }),
          });
  return `${day} ${date.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })}`;
}

/** The times of a chat's turns, and how to add one for a message sent just now. */
export function useMessageTimes(
  threadId: string,
): [ReadonlyMap<string, number>, (messageId: string) => void] {
  const [times, setTimes] = useState<ReadonlyMap<string, number>>(new Map());
  useEffect(() => {
    let active = true;
    api<{ times: Record<string, number> }>(
      `/conversations/${encodeURIComponent(threadId)}/times`,
    ).then(
      (data) =>
        active &&
        setTimes(
          (current) => new Map([...current, ...Object.entries(data.times)]),
        ),
      // A chat reads fine without its dates.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [threadId]);
  const stamp = useCallback(
    (messageId: string) =>
      setTimes((current) => new Map(current).set(messageId, Date.now())),
    [],
  );
  return [times, stamp];
}
