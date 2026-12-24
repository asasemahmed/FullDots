// Keeps reminders and says them when their time comes: in the Inbox, through the notification webhook,
// and in the Slack or Telegram chat they were set in. A reminder is marked as said before it is sent
// anywhere, so it is never said twice, and the Inbox has it even when sending fails. Pausing the Dots
// does not stop reminders: no Dot works for them.
import { dayAndTime } from '../../shared/clock-schedule.js';
import {
  REMINDER_DAYS_AHEAD,
  REMINDERS_MAX,
  type Reminder,
  type Reminders,
} from '../../shared/reminders.js';
import type { Notify } from '../notify.js';
import { redactForStorage } from '../redaction.js';
import type { ReminderStore } from './store.js';

const CHECK_EVERY_MS = 5000;
/** From here on it says which time it was for: FullDots was off, or the machine asleep. */
const LATE_MS = 5 * 60_000;

export interface ReminderServiceDeps {
  reminders: ReminderStore;
  /** The owner's time zone now. */
  timeZone: () => string;
  notify?: Notify;
  /** Says a line in the Slack or Telegram chat a conversation belongs to, if it belongs to one. */
  tellChannel?: (threadId: string, text: string, id: string) => void;
  /** Called after every change; the platform emits `inbox.changed`. */
  changed?: () => void;
  now?: () => number;
  log?: (line: string) => void;
}

export class ReminderError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = 'ReminderError';
  }
}

export class ReminderService {
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private deps: ReminderServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? ((line) => console.error(line));
  }

  start() {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), CHECK_EVERY_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  list(): Reminders {
    const { reminders } = this.deps;
    return { due: reminders.due(), coming: reminders.coming() };
  }

  get(id: string): Reminder | undefined {
    return this.deps.reminders.get(id);
  }

  set(input: {
    text: string;
    at: number;
    dotId?: string;
    threadId?: string;
  }): Reminder {
    this.requireComing(input.at);
    if (this.deps.reminders.count() >= REMINDERS_MAX)
      throw new ReminderError(
        `There are already ${REMINDERS_MAX} reminders. Finish or delete some in the Inbox first.`,
        409,
      );
    const reminder = this.deps.reminders.create({
      text: redactForStorage(input.text),
      at: input.at,
      dotId: input.dotId ?? null,
      threadId: input.threadId ?? null,
      createdAt: this.now(),
    });
    this.changed();
    return reminder;
  }

  change(id: string, patch: { text?: string; at?: number }): Reminder {
    this.require(id);
    if (patch.at !== undefined) this.requireComing(patch.at);
    if (patch.text !== undefined)
      this.deps.reminders.setText(id, redactForStorage(patch.text));
    if (patch.at !== undefined) this.deps.reminders.move(id, patch.at);
    this.changed();
    return this.require(id);
  }

  /** The owner is done with it, or no longer wants it. */
  remove(id: string) {
    if (!this.deps.reminders.delete(id)) this.require(id);
    this.changed();
  }

  /** "Friday 8 January at 09:00 (Europe/Berlin)", on the owner's clock. */
  when(at: number): string {
    return dayAndTime(at, this.deps.timeZone(), this.now());
  }

  /** Says every reminder whose time has come. Never throws: it runs on a timer. */
  tick() {
    try {
      const due = this.deps.reminders.takeDue(this.now());
      if (!due.length) return;
      this.changed();
      for (const reminder of due) this.say(reminder);
    } catch (error) {
      this.failed('Reminders could not be checked', error);
    }
  }

  private say({ id, text, at, threadId }: Reminder) {
    const line =
      this.now() - at > LATE_MS ? `${text} (for ${this.when(at)})` : text;
    this.deps
      .notify?.({ title: 'Reminder', text: line, url: '/#/inbox' })
      .catch((error: unknown) => this.failed('Notification failed', error));
    if (!threadId) return;
    try {
      // The time is part of the id: a reminder that was moved is said again.
      this.deps.tellChannel?.(
        threadId,
        `Reminder: ${line}`,
        `reminder:${id}:${at}`,
      );
    } catch (error) {
      this.failed('A reminder could not be sent to its chat', error);
    }
  }

  private requireComing(at: number) {
    const now = this.now();
    if (at <= now)
      throw new ReminderError(
        `That time has passed. It is ${this.when(now)} now.`,
        400,
      );
    if (at > now + REMINDER_DAYS_AHEAD * 86_400_000)
      throw new ReminderError(
        'That is more than ten years away. Choose an earlier day.',
        400,
      );
  }

  private require(id: string): Reminder {
    const reminder = this.deps.reminders.get(id);
    if (!reminder) throw new ReminderError('Reminder not found.', 404);
    return reminder;
  }

  private changed() {
    try {
      this.deps.changed?.();
    } catch (error) {
      this.failed('Reminder change hook failed', error);
    }
  }

  private failed(what: string, error: unknown) {
    this.log(
      `${what}: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }
}
