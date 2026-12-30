// The first thing a new chat shows: one line that invites a message, above the message box.
// Everything else (the Dot's profile, the computer panel) stays out of the way until the person
// opens it.

const INVITATIONS = [
  'What should we get done today?',
  'What is on your mind?',
  'Where should we start?',
  'What can I take off your plate?',
  'What are you working on?',
] as const;

export function greeting(now: Date): string {
  const hour = now.getHours();
  if (hour < 5) return 'Still up';
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

/** One invitation a day: it changes tomorrow, not every time the window is opened. */
export function invitation(now: Date): string {
  const day = Math.floor(
    (Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) -
      Date.UTC(now.getFullYear(), 0, 1)) /
      86_400_000,
  );
  return INVITATIONS[day % INVITATIONS.length];
}

export function ChatWelcome({
  dotName,
  now = new Date(),
}: {
  dotName: string;
  now?: Date;
}) {
  return (
    <div className="start-hero">
      <p className="start-hero-eyebrow">
        {greeting(now)}. {dotName} is here.
      </p>
      <h1>{invitation(now)}</h1>
    </div>
  );
}
