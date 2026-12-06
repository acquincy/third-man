import { useEffect, useState } from 'react';
import { getClubAccent } from '../lib/clubColors';
import type { Player } from '../types/player';

interface PlayerAvatarProps {
  player: Pick<Player, 'name' | 'firstName' | 'lastName' | 'squad' | 'headshotUrl'>;
  /** Diameter in px. */
  size?: number;
  /** Ring colour; defaults to the club accent. */
  ringColor?: string;
  className?: string;
}

function initialsOf(firstName: string, lastName: string): string {
  const a = firstName.trim()[0] ?? '';
  const b = lastName.trim()[0] ?? '';
  return (a + b).toUpperCase() || '?';
}

/**
 * Round player headshot on a club-tinted disc. Falls back to initials when
 * the player has no scraped headshot or the file fails to load.
 */
export function PlayerAvatar({ player, size = 32, ringColor, className = '' }: PlayerAvatarProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player.headshotUrl]);

  const accent = getClubAccent(player.squad);
  const ring = ringColor ?? accent;
  const showImage = Boolean(player.headshotUrl) && !failed;
  const ringWidth = size >= 56 ? 2 : 1.5;

  return (
    <span
      aria-hidden="true"
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-raised ${className}`}
      style={{
        width: size,
        height: size,
        backgroundImage: `radial-gradient(circle at 50% 120%, color-mix(in srgb, ${accent} 42%, transparent) 0%, transparent 72%)`,
      }}
    >
      {showImage ? (
        <img
          src={player.headshotUrl!}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          onError={() => setFailed(true)}
          className="absolute inset-0 h-full w-full object-cover object-top"
          style={{ transform: 'scale(1.06)', transformOrigin: '50% 0%' }}
        />
      ) : (
        <span
          className="font-medium text-ink-2 leading-none select-none"
          style={{ fontSize: Math.max(9, Math.round(size * 0.36)) }}
        >
          {initialsOf(player.firstName, player.lastName)}
        </span>
      )}
      {/* ring sits above the image so cut-outs don't cover it */}
      <span
        className="pointer-events-none absolute inset-0 rounded-full"
        style={{ boxShadow: `inset 0 0 0 ${ringWidth}px color-mix(in srgb, ${ring} 70%, transparent)` }}
      />
    </span>
  );
}
