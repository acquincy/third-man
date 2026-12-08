import { formatShortClubName } from '../lib/clubs';
import type { FormLeader } from '../lib/homeFeed';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';

interface InFormBoardProps {
  leaders: FormLeader[];
  onOpenProfile: (player: Player) => void;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** Who is producing right now: goals and assists over each player's last five club games. */
export function InFormBoard({ leaders, onOpenProfile }: InFormBoardProps) {
  if (leaders.length === 0) return null;
  const max = Math.max(...leaders.map((l) => l.goals + l.assists));

  return (
    <section aria-label="In form" className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-title font-medium text-ink">In form</h2>
        <p className="text-xs text-ink-4">Goals and assists in the last five club games</p>
      </div>

      <ol className="grid sm:grid-cols-2 gap-px bg-line border border-line rounded-2xl overflow-hidden">
        {leaders.map((leader, index) => {
          const { player, goals, assists, rating, matches, minutes } = leader;
          const total = goals + assists;
          return (
            <li key={player.id} className="bg-surface min-w-0">
              <button
                type="button"
                onClick={() => onOpenProfile(player)}
                aria-label={`${player.name}, ${formatShortClubName(player.squad)}. ${count(goals, 'goal')} and ${count(
                  assists,
                  'assist'
                )} in the last ${matches} games. Open profile`}
                className="w-full flex items-center gap-3 px-3 sm:px-4 py-3 text-left hover:bg-raised transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal/60"
              >
                <span className="text-meta text-ink-4 tabular-nums w-4 shrink-0">{index + 1}</span>
                <PlayerAvatar player={player} size={40} />
                <span className="min-w-0 flex-1">
                  <span className="block text-body font-semibold text-ink truncate">{player.name}</span>
                  <span className="flex items-center gap-1 text-meta text-ink-4 mt-0.5 min-w-0">
                    <ClubBadge squad={player.squad} size={11} />
                    <span className="truncate">{formatShortClubName(player.squad)}</span>
                  </span>
                  {/* One block per goal or assist: goals solid, assists lighter */}
                  <span aria-hidden="true" className="mt-2 flex gap-0.5 h-1.5" style={{ width: `${(total / max) * 100}%` }}>
                    {Array.from({ length: total }, (_, i) => (
                      <span
                        key={i}
                        className={`flex-1 rounded-[1px] ${i < goals ? 'bg-ink' : 'bg-ink-4'}`}
                      />
                    ))}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-editorial text-figure text-ink leading-none">{total}</span>
                  <span className="block mt-1 text-meta text-ink-3 tabular-nums whitespace-nowrap">
                    {goals} G · {assists} A
                  </span>
                  <span className="block text-meta text-ink-4 tabular-nums whitespace-nowrap">
                    {rating !== null ? `${rating.toFixed(2)} rating · ` : ''}
                    {minutes} min
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
