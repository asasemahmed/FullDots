// "Can hand work to" in the Dot dialog: the teammates the owner ticks for this Dot, plus the members
// of the teams it leads, shown locked ("via <team>") because the team grants them. A Dot with two
// or more ticked teammates can turn them into a named team it leads; nothing moves by itself.
import { useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type { Team } from '../../shared/teams';
import type { Dot, DotColor } from '../../shared/types';
import { api } from '../api';
import { dotLook, Mascot } from '../Mascot';
import '../dot-list.css';
import './teams.css';

export interface ImpliedDelegate {
  dotId: string;
  teams: { id: string; name: string; emoji: string }[];
}

/** The name of a team made from a Dot's teammates, avoiding names already taken. */
export const madeTeamName = (dotName: string, attempt: number) =>
  `${dotName}'s team${attempt ? ` ${attempt + 1}` : ''}`.slice(0, 40);

export function DotDelegatesField({
  dotId,
  dotName,
  dotColor,
  dots,
  value,
  onChange,
  disabled = false,
  initialImplied,
  onImplied,
  onWorksFor,
}: {
  /** Undefined while the Dot is being created. */
  dotId?: string;
  dotName: string;
  dotColor?: DotColor | null;
  dots: Dot[];
  value: string[];
  onChange: (ids: string[]) => void;
  /** The saved teammates are not known (yet), so none can be ticked. */
  disabled?: boolean;
  initialImplied?: ImpliedDelegate[];
  /** The Dots a team gives it, once they are known. */
  onImplied?: (ids: string[]) => void;
  /** The other way round: the Dots that may hand work to this one, once they are known. */
  onWorksFor?: (ids: string[]) => void;
}) {
  const [implied, setImplied] = useState<ImpliedDelegate[]>(
    initialImplied ?? [],
  );
  const [made, setMade] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!dotId || initialImplied) return;
    let active = true;
    void api<{ implied?: ImpliedDelegate[]; worksFor?: string[] }>(
      `/dots/${dotId}/team`,
    )
      .then((data) => {
        if (!active) return;
        const found = data.implied ?? [];
        setImplied(found);
        onImplied?.(found.map((entry) => entry.dotId));
        onWorksFor?.(data.worksFor ?? []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [dotId, initialImplied]);
  const others = dots.filter((item) => item.id !== dotId);
  if (!others.length)
    return (
      <p className="dot-list-note">
        Create another Dot first, then this one can hand it work
      </p>
    );
  const makeTeam = async () => {
    if (!dotId) return;
    setBusy(true);
    setError('');
    for (let attempt = 0; attempt < 6; attempt++)
      try {
        const team = await api<Team>('/teams', 'POST', {
          name: madeTeamName(dotName, attempt),
          emoji: '✨',
          color: dotColor ?? 'coral',
          leadDotId: dotId,
          members: value.map((id) => ({ dotId: id })),
        });
        setMade(`${team.emoji} ${team.name}`);
        setBusy(false);
        return;
      } catch (e) {
        // 409: the name is taken; try the next one.
        if ((e as { status?: number }).status === 409) continue;
        setError(e instanceof Error ? e.message : 'Could not make the team.');
        break;
      }
    setBusy(false);
  };
  return (
    <>
      <div className="dot-list" role="group" aria-label="Can hand work to">
        {others.map((item) => {
          const via = implied.find((entry) => entry.dotId === item.id);
          return (
            <label
              className="dot-row dd-row"
              data-locked={via ? 'true' : undefined}
              key={item.id}
            >
              <input
                type="checkbox"
                className="dot-check"
                checked={!!via || value.includes(item.id)}
                disabled={disabled || !!via}
                aria-describedby={via ? `dd-via-${item.id}` : undefined}
                onChange={(event) =>
                  onChange(
                    event.target.checked
                      ? [...value, item.id]
                      : value.filter((id) => id !== item.id),
                  )
                }
              />
              <Mascot
                small
                decorative
                identity={item.id}
                {...dotLook(item)}
                name={item.name}
              />
              <span className="dot-row-text">
                <strong className="dot-row-title dot-cut">{item.name}</strong>
                <small className="dot-row-help dot-cut">
                  {item.instructions.split('\n')[0]!.slice(0, 200)}
                </small>
              </span>
              {via && (
                <span
                  className="dot-row-help dot-cut dd-via"
                  id={`dd-via-${item.id}`}
                  title={via.teams.map((team) => team.name).join(', ')}
                >
                  <Lock size={12} aria-hidden />
                  {`via ${via.teams
                    .map((team) => `${team.emoji} ${team.name}`)
                    .join(', ')}`}
                </span>
              )}
            </label>
          );
        })}
      </div>
      {implied.length > 0 && (
        <p className="dot-list-note dd-note">
          Locked ones come from a team it leads. Change them on the team.
        </p>
      )}
      {dotId && value.length >= 2 && (
        <div className="dd-make">
          <button
            type="button"
            className="dot-quiet"
            disabled={busy}
            onClick={() => void makeTeam()}
          >
            Make a team from these teammates
          </button>
          <span className="dot-list-note">{dotName} leads it</span>
        </div>
      )}
      {made && (
        <p className="dd-made" role="status">
          Made {made}. Find it under Teams in the sidebar.
        </p>
      )}
      {error && (
        <p className="dot-list-note is-problem" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
