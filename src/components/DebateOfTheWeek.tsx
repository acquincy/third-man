import { useEffect, useMemo, useState } from 'react';
import type { Debate } from '../lib/debates';
import { cardFor, resolveVsScope, viewForKind } from '../services/playerRepository';
import type { Player } from '../types/player';
import { PlayerCard } from './PlayerCard';
import { VsEmblemIcon } from './VsEmblemIcon';

interface DebateOfTheWeekProps {
  /** The questions to turn through, the current one first. */
  debates: Debate[];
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

/** How long each question stays before the next one takes its place. */
const TURN_MS = 9000;

/**
 * The question the home page leads with: both cards, and the VS key between them that opens the
 * full comparison. It turns to the next comparison every few seconds; the pips under it show
 * where it is and jump to any of them. Hovering, focusing inside or a hidden tab holds it still,
 * and with reduced motion it only moves when a pip is pressed.
 */
export function DebateOfTheWeek({ debates, onOpen, onOpenProfile }: DebateOfTheWeekProps) {
  const [at, setAt] = useState(0);
  const [held, setHeld] = useState(false);
  const index = debates.length ? at % debates.length : 0;
  const debate = debates[index];

  useEffect(() => {
    if (debates.length < 2 || held) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) setAt((n) => n + 1);
    }, TURN_MS);
    return () => window.clearInterval(timer);
  }, [debates.length, held, at]);

  // Both players in the same kind of competition: their leagues where both have one.
  const { playerA, playerB } = useMemo(() => {
    const kind = resolveVsScope(debate.playerA, debate.playerB, 'league');
    return {
      playerA: viewForKind(debate.playerA, kind) ?? debate.playerA,
      playerB: viewForKind(debate.playerB, kind) ?? debate.playerB,
    };
  }, [debate]);

  return (
    <section
      aria-label={debate.question}
      aria-roledescription="carousel"
      className="panel p-4 sm:p-6 lg:p-8 min-w-0"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={() => setHeld(false)}
    >
      <div key={debate.id} className="debate-turn" aria-live="polite">
        <header>
          <h2 className="section-title max-w-[28ch]">{debate.question}</h2>
        </header>

        <div className="mt-5 sm:mt-6 grid grid-cols-2 lg:grid-cols-[minmax(0,230px)_minmax(0,1fr)_minmax(0,230px)] gap-x-4 sm:gap-x-8 gap-y-5 items-center max-w-[560px] lg:max-w-[920px] mx-auto">
          <div className="min-w-0 lg:order-1">
            <DebateSide player={playerA} onOpenProfile={onOpenProfile} />
          </div>
          <div className="min-w-0 lg:order-3">
            <DebateSide player={playerB} onOpenProfile={onOpenProfile} />
          </div>

          <div className="col-span-2 lg:col-span-1 lg:order-2 min-w-0 flex flex-col items-center gap-5 sm:gap-6">
            <button
              type="button"
              onClick={() => onOpen(playerA, playerB)}
              aria-label={`Compare ${playerA.name} and ${playerB.name} head to head`}
              title="Head to head"
              className="btn btn-signal btn-lg pf-vs debate-vs flex-none"
            >
              <span aria-hidden="true" className="pf-vs-mark">
                <VsEmblemIcon />
              </span>
            </button>
          </div>
        </div>
      </div>

      {debates.length > 1 && (
        <div className="debate-pips" role="tablist" aria-label="Comparisons">
          {debates.map((d, i) => (
            <button
              key={d.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={d.question}
              title={d.question}
              className="debate-pip"
              onClick={() => setAt(i)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
