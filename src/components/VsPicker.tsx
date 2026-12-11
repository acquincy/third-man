import { Plus, X } from 'lucide-react';
import type { Player } from '../types/player';
import { PlayerAvatar } from './PlayerAvatar';
import { VsEmblemIcon } from './VsEmblemIcon';

interface VsPickerProps {
  /** Picks in the order they were made: the first sits right of the VS, the second left. */
  picks: Player[];
  onRemove: (playerId: string) => void;
  /** Opens the VS page; only called with two picks. */
  onLaunch: () => void;
}

const SIDE_RING = { left: '#f5d500', right: '#5ab8ff' } as const;

function Slot({
  player,
  side,
  onRemove,
}: {
  player: Player | undefined;
  side: 'left' | 'right';
  onRemove: (playerId: string) => void;
}) {
  if (!player) {
    return (
      <span
        aria-hidden="true"
        className="inline-flex items-center justify-center size-9 shrink-0 rounded-full border border-dashed border-line-strong text-ink-4"
      >
        <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onRemove(player.id)}
      aria-label={`Remove ${player.name} from the VS`}
      title={`${player.name} · tap to remove`}
      className="group relative inline-flex size-11 sm:size-9 shrink-0 items-center justify-center rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
    >
      <PlayerAvatar player={player} size={36} ringColor={SIDE_RING[side]} />
      <span
        aria-hidden="true"
        className={`absolute -top-0.5 ${side === 'left' ? '-left-0.5' : '-right-0.5'} inline-flex size-4 items-center justify-center rounded-full bg-raised border border-line-strong text-ink-3 group-hover:text-ink`}
      >
        <X className="w-2.5 h-2.5" strokeWidth={2.25} />
      </span>
    </button>
  );
}

/**
 * The home page's head-to-head picker: a VS button with a player either side. The first pick
 * lands right of the VS, the second left; with both in, the VS lights up and opens the matchup.
 */
export function VsPicker({ picks, onRemove, onLaunch }: VsPickerProps) {
  const right = picks[0];
  const left = picks[1];
  const ready = Boolean(left && right);
  const label = ready
    ? `Compare ${left!.name} and ${right!.name}`
    : right
      ? `Pick one more player to compare with ${right.name}`
      : 'Pick two players to compare';

  return (
    <div role="group" aria-label="Head to head" className="inline-flex items-center gap-1.5 sm:gap-2">
      <Slot player={left} side="left" onRemove={onRemove} />
      <button
        type="button"
        onClick={() => ready && onLaunch()}
        aria-disabled={!ready}
        aria-label={label}
        title={label}
        className={`inline-flex items-center justify-center h-11 sm:h-9 px-2.5 rounded-lg border transition-[color,background-color,border-color,filter] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          ready
            ? 'bg-signal text-signal-ink border-signal hover:bg-signal-hover drop-shadow-[0_0_10px_rgba(245,213,0,0.45)] cursor-pointer'
            : 'bg-sunken border-line text-ink-4 cursor-default'
        }`}
      >
        <VsEmblemIcon width={30} height={17} />
      </button>
      <Slot player={right} side="right" onRemove={onRemove} />
      <span role="status" className="sr-only">
        {label}
      </span>
    </div>
  );
}
