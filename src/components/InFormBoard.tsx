import { Flame, TrendingUp } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import type { FormLeader, InFormBoardData } from '../lib/homeFeed';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';

interface InFormBoardProps {
  board: InFormBoardData;
  onOpenProfile: (player: Player) => void;
}

type Kind = 'hot' | 'rising';

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

const TONE: Record<Kind, { text: string; goal: string; assist: string; ring: string }> = {
  hot: { text: 'text-hot', goal: 'bg-hot', assist: 'bg-hot/40', ring: '#ff8a3d' },
  rising: { text: 'text-rise', goal: 'bg-rise', assist: 'bg-rise/40', ring: '#3ddc97' },
};

function LeaderRow({
  leader,
  kind,
  max,
  windowWords,
  onOpenProfile,
}: {
  leader: FormLeader;
  kind: Kind;
  max: number;
  windowWords: string;
  onOpenProfile: (player: Player) => void;
}) {
  const { player, goals, assists, rating, matches, minutes, gain } = leader;
  const total = goals + assists;
  const tone = TONE[kind];
  return (
    <li className="bg-surface min-w-0">
      <button
        type="button"
        onClick={() => onOpenProfile(player)}
        aria-label={`${player.name}, ${formatShortClubName(player.squad)}. ${count(goals, 'goal')} and ${count(
          assists,
          'assist'
        )} in ${windowWords}${kind === 'rising' && gain !== null ? `, ${gain} more than the 30 days before` : ''}. Open profile`}
        className="w-full flex items-center gap-3 px-3 sm:px-4 py-3 text-left hover:bg-raised transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal/60"
      >
        <PlayerAvatar player={player} size={40} ringColor={tone.ring} />
        <span className="min-w-0 flex-1">
          <span className="block text-body font-semibold text-ink truncate">{player.name}</span>
          <span className="flex items-center gap-1 text-meta text-ink-4 mt-0.5 min-w-0">
            <ClubBadge squad={player.squad} size={11} />
            <span className="truncate">{formatShortClubName(player.squad)}</span>
          </span>
          {/* One block per goal or assist: goals solid, assists lighter */}
          <span aria-hidden="true" className="mt-2 flex gap-0.5 h-1.5" style={{ width: `${(total / max) * 100}%` }}>
            {Array.from({ length: total }, (_, i) => (
              <span key={i} className={`flex-1 rounded-[1px] ${i < goals ? tone.goal : tone.assist}`} />
            ))}
          </span>
        </span>
        <span className="shrink-0 text-right">
          <span className={`block font-editorial text-figure leading-none ${tone.text}`}>{total}</span>
          <span className="block mt-1 text-meta text-ink-3 tabular-nums whitespace-nowrap">
            {goals} G · {assists} A
          </span>
          <span className="block text-meta text-ink-4 tabular-nums whitespace-nowrap">
            {kind === 'rising' && gain !== null ? (
              <span className="text-rise">+{gain} on previous 30 days</span>
            ) : (
              <>
                {rating !== null ? `${rating.toFixed(2)} rating · ` : ''}
                {matches} {matches === 1 ? 'game' : 'games'} · {minutes} min
              </>
            )}
          </span>
        </span>
      </button>
    </li>
  );
}

/** Who is producing right now: the hottest players over the last 30 days, and the ones rising. */
export function InFormBoard({ board, onOpenProfile }: InFormBoardProps) {
  const { hot, rising, window } = board;
  if (hot.length === 0 && rising.length === 0) return null;
  const max = Math.max(1, ...[...hot, ...rising].map((l) => l.goals + l.assists));
  const windowWords = window === 'days30' ? 'the last 30 days' : 'the last five club games';

  return (
    <section aria-label="In form" className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-title font-medium text-ink">In form</h2>
        <p className="text-xs text-ink-4">Goals and assists in {windowWords}, club matches</p>
      </div>

      <div className="space-y-2">
        <h3 className="flex items-center gap-1.5 text-xs font-medium text-hot">
          <Flame className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
          Hottest
        </h3>
        <ol className="grid sm:grid-cols-2 gap-px bg-line border border-line rounded-2xl overflow-hidden">
          {hot.map((leader) => (
            <LeaderRow
              key={leader.player.id}
              leader={leader}
              kind="hot"
              max={max}
              windowWords={windowWords}
              onOpenProfile={onOpenProfile}
            />
          ))}
        </ol>
      </div>

      {rising.length > 0 && (
        <div className="space-y-2 pt-2">
          <h3 className="flex items-center gap-1.5 text-xs font-medium text-rise">
            <TrendingUp className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
            On the rise
            <span className="font-normal text-ink-4">· more than in the 30 days before</span>
          </h3>
          <ol className="grid sm:grid-cols-2 gap-px bg-line border border-line rounded-2xl overflow-hidden">
            {rising.map((leader) => (
              <LeaderRow
                key={leader.player.id}
                leader={leader}
                kind="rising"
                max={max}
                windowWords={windowWords}
                onOpenProfile={onOpenProfile}
              />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}
