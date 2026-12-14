import { useEffect, useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import type { Debate } from '../lib/debates';
import { cardFor, resolveVsScope, scoreMatchup, viewForKind } from '../services/playerRepository';
import type { Player } from '../types/player';
import { PlayerCard } from './PlayerCard';

interface DebateOfTheWeekProps {
  debate: Debate;
  /** Opens the full head-to-head. */
  onOpen: (playerA: Player, playerB: Player) => void;
  onOpenProfile: (player: Player) => void;
}

function DebateSide({ player, onOpenProfile }: { player: Player; onOpenProfile: (player: Player) => void }) {
  const card = useMemo(() => cardFor(player), [player]);
  return (
    <button
      type="button"
      onClick={() => onOpenProfile(player)}
      aria-label={`Open ${player.name}'s profile`}
      className="block w-full min-w-0 text-left rounded-[1.125rem] transition-transform duration-200 hover:-translate-y-0.5 motion-reduce:transition-none motion-reduce:hover:translate-y-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
    >
      <span className="block sm:hidden">
        <PlayerCard card={card} density="tile" />
      </span>
      <span className="hidden sm:block">
        <PlayerCard card={card} />
      </span>
    </button>
  );
}

/**
 * The one face-off the home page leads with. Both cards are on the table and the score is
 * face down: the reader picks a side first, then turns it over.
 */
export function DebateOfTheWeek({ debate, onOpen, onOpenProfile }: DebateOfTheWeekProps) {
  const [revealed, setRevealed] = useState(false);
  useEffect(() => setRevealed(false), [debate.id]);

  // Both players in the same kind of competition: their leagues where both have one.
  const { playerA, playerB, verdict } = useMemo(() => {
    const kind = resolveVsScope(debate.playerA, debate.playerB, 'league');
    const a = viewForKind(debate.playerA, kind) ?? debate.playerA;
    const b = viewForKind(debate.playerB, kind) ?? debate.playerB;
    const { result } = scoreMatchup(a, b);
    return { playerA: a, playerB: b, verdict: result.verdict };
  }, [debate]);
  // ">" when the left player is ahead, "<" when the right one is, "=" when nothing splits them.
  const symbol = verdict.winner === 'A' ? '>' : verdict.winner === 'B' ? '<' : '=';
  const symbolLabel =
    verdict.winner === 'A'
      ? `${playerA.lastName} is ahead of ${playerB.lastName}`
      : verdict.winner === 'B'
        ? `${playerB.lastName} is ahead of ${playerA.lastName}`
        : `${playerA.lastName} and ${playerB.lastName} are level`;

  return (
    <section
      aria-label="This week's debate"
      className="bg-surface border border-line rounded-2xl p-4 sm:p-6 lg:p-8 min-w-0"
    >
      <p className="label-quiet text-ink-3">
        This week&apos;s debate{debate.fixture ? ` · ${debate.fixture}` : ''}
      </p>
      <h2 className="mt-2 font-editorial text-figure sm:text-name text-ink leading-[0.95] max-w-[24ch]">
        {debate.question}
      </h2>

      <div className="mt-5 sm:mt-6 grid grid-cols-2 lg:grid-cols-[minmax(0,230px)_minmax(0,1fr)_minmax(0,230px)] gap-x-4 sm:gap-x-8 gap-y-5 items-center max-w-[560px] lg:max-w-[920px] mx-auto">
        <div className="min-w-0 lg:order-1">
          <DebateSide player={playerA} onOpenProfile={onOpenProfile} />
        </div>
        <div className="min-w-0 lg:order-3">
          <DebateSide player={playerB} onOpenProfile={onOpenProfile} />
        </div>

        <div className="col-span-2 lg:col-span-1 lg:order-2 min-w-0 text-center" aria-live="polite">
          {revealed ? (
            <>
              <div
                role="img"
                aria-label={symbolLabel}
                className={`font-score leading-none select-none text-[clamp(4rem,11vw,6.5rem)] ${
                  verdict.winner === 'A' ? 'text-signal' : verdict.winner === 'B' ? 'text-rival' : 'text-ink-3'
                }`}
              >
                {symbol}
              </div>
              <p className="mt-3 font-editorial text-figure leading-[0.95] text-ink">{verdict.headline}</p>
              <p className="mt-2 text-body text-ink-2 leading-snug max-w-[40ch] mx-auto">{verdict.line}</p>
              <button
                type="button"
                onClick={() => onOpen(playerA, playerB)}
                className="mt-4 inline-flex items-center justify-center gap-1.5 h-11 sm:h-10 px-4 text-body font-semibold bg-ink hover:bg-white text-signal-ink rounded-lg transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                See every stat
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </>
          ) : (
            <>
              <div
                aria-hidden="true"
                className="font-score text-ink-4 leading-none select-none text-[clamp(4rem,11vw,6.5rem)]"
              >
                ?
              </div>
              <p className="mt-2 text-body text-ink-3 leading-snug max-w-[34ch] mx-auto">
                Pick your side first, then see who this season&apos;s numbers put ahead.
              </p>
              <button
                type="button"
                onClick={() => setRevealed(true)}
                className="mt-4 inline-flex items-center justify-center h-11 px-5 text-body font-semibold bg-signal hover:brightness-110 text-signal-ink rounded-lg transition-[filter] duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-ink/70"
              >
                Reveal who&apos;s ahead
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
