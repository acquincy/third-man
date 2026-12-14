import type { Player } from '../types/player';
import { CloseIcon, PlusIcon } from './icons';
import { PlayerAvatar } from './PlayerAvatar';
import { VsEmblemIcon } from './VsEmblemIcon';

interface VsPickerProps {
  /** Picks in the order they were made: the first sits right of the VS, the second left. */
  picks: Player[];
  onRemove: (playerId: string) => void;
  /** Opens the VS page; only called with two picks. */
  onLaunch: () => void;
}

const SIDE_RING = { left: 'var(--color-signal)', right: 'var(--color-rival)' } as const;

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
        <PlusIcon size={14} />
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
      <span aria-hidden="true" className={`vs-slot-x group-hover:text-ink ${side === 'left' ? '-left-0.5' : '-right-0.5'}`}>
        <CloseIcon size={10} strokeWidth={2.25} />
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
        className={`btn vs-launch ${ready ? 'btn-signal' : 'btn-secondary'}`}
      >
        <VsEmblemIcon />
      </button>
      <Slot player={right} side="right" onRemove={onRemove} />
      <span role="status" className="sr-only">
        {label}
      </span>
    </div>
  );
}
