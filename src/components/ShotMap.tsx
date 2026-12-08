import { useEffect, useMemo, useState } from 'react';
import type { ShotEvent } from '../lib/stats';
import { getPlayerDetail } from '../services/playerRepository';
import type { Player } from '../types/player';

/**
 * Every non-penalty shot of the season in this competition, on the attacking half. A dot's
 * size is the shot's expected goals; goals are filled. FotMob publishes shots for one
 * competition per player, so the map only shows when that is the one on screen.
 */

// FotMob's pitch: 105 long (x, towards goal) and 68 wide (y, from the attacker's right).
const PITCH_W = 68;
const DEPTH = 40; // metres of pitch shown below the goal line
const PAD = 2;

const toScreen = (shot: Pick<ShotEvent, 'x' | 'y'>) => ({
  cx: PAD + (PITCH_W - shot.y),
  cy: PAD + Math.max(0, Math.min(DEPTH, 105 - shot.x)),
});

const radiusOf = (xg: number) => 0.5 + Math.sqrt(Math.max(0, xg)) * 2.2;

interface ShotMapProps {
  player: Player;
}

export function ShotMap({ player }: ShotMapProps) {
  const [state, setState] = useState<{ id: string; shots: ShotEvent[]; comp: string | null } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState(null);
    getPlayerDetail(player.id)
      .then((detail) => {
        if (!cancelled) setState({ id: player.id, shots: detail.shots, comp: detail.shotsComp });
      })
      .catch(() => {
        if (!cancelled) setState({ id: player.id, shots: [], comp: null });
      });
    return () => {
      cancelled = true;
    };
  }, [player.id]);

  const shots = useMemo(
    () =>
      state && state.comp === player.comp
        ? state.shots.filter((s) => !s.isPen).sort((a, b) => Number(a.outcome === 'Goal') - Number(b.outcome === 'Goal'))
        : [],
    [state, player.comp]
  );

  // Nothing to draw: a keeper, another competition, or no shots yet. Say nothing rather than show an empty pitch.
  if (!state || shots.length === 0) return null;

  const goals = shots.filter((s) => s.outcome === 'Goal').length;
  const npxg = shots.reduce((sum, s) => sum + s.xg, 0);
  const penalties = state.shots.filter((s) => s.isPen).length;
  const W = PITCH_W + PAD * 2;
  const H = DEPTH + PAD * 2;
  const mid = PAD + PITCH_W / 2;
  const line = { fill: 'none', stroke: 'var(--color-line-strong)', strokeWidth: 0.25 } as const;

  return (
    <section aria-label="Shot map" className="bg-surface border border-line rounded-2xl p-5 sm:p-6 min-w-0">
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-title font-medium text-ink">Shot map</h2>
          <p className="text-xs text-ink-3 mt-1">
            {player.compLabel}, non-penalty shots
            {penalties > 0 && ` (${penalties} ${penalties === 1 ? 'penalty' : 'penalties'} left out)`}
          </p>
        </div>
        <dl className="flex gap-6 tabular-nums">
          {[
            ['Shots', String(shots.length)],
            ['Goals', String(goals)],
            ['npxG', npxg.toFixed(1)],
            ['npxG per shot', (npxg / shots.length).toFixed(2)],
          ].map(([label, value]) => (
            <div key={label}>
              <dt className="text-meta text-ink-3 whitespace-nowrap">{label}</dt>
              <dd className="font-editorial text-figure text-ink mt-1">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block w-full h-auto mt-4 max-w-[560px] mx-auto select-none"
        role="img"
        aria-label={`${shots.length} non-penalty shots, ${goals} ${goals === 1 ? 'goal' : 'goals'}, ${npxg.toFixed(1)} expected goals`}
      >
        {/* Goal line at the top, then the boxes */}
        <line x1={PAD} y1={PAD} x2={PAD + PITCH_W} y2={PAD} {...line} />
        <line x1={PAD} y1={PAD} x2={PAD} y2={PAD + DEPTH} {...line} />
        <line x1={PAD + PITCH_W} y1={PAD} x2={PAD + PITCH_W} y2={PAD + DEPTH} {...line} />
        <rect x={mid - 20.16} y={PAD} width={40.32} height={16.5} {...line} />
        <rect x={mid - 9.16} y={PAD} width={18.32} height={5.5} {...line} />
        <rect x={mid - 3.66} y={PAD - 1.2} width={7.32} height={1.2} {...line} stroke="var(--color-ink-3)" />
        <circle cx={mid} cy={PAD + 11} r={0.3} fill="var(--color-line-strong)" />
        <path d={`M ${mid - 7.3} ${PAD + 16.5} A 9.15 9.15 0 0 0 ${mid + 7.3} ${PAD + 16.5}`} {...line} />

        {shots.map((s, i) => {
          const { cx, cy } = toScreen(s);
          const goal = s.outcome === 'Goal';
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={radiusOf(s.xg)}
              fill={goal ? 'var(--color-ink)' : 'rgba(242, 240, 234, 0.07)'}
              stroke={goal ? 'var(--color-canvas)' : 'var(--color-ink-3)'}
              strokeWidth={goal ? 0.25 : 0.22}
            >
              <title>{`${s.min}′ · ${goal ? 'Goal' : s.outcome} · ${s.xg.toFixed(2)} xG`}</title>
            </circle>
          );
        })}
      </svg>

      <div className="mt-3 flex flex-wrap items-center justify-center gap-x-5 gap-y-1 text-meta text-ink-3">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-full bg-ink" /> Goal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-2.5 rounded-full border border-ink-3" /> No goal
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block size-1.5 rounded-full border border-ink-3" />
          <span aria-hidden="true" className="inline-block size-3.5 rounded-full border border-ink-3" /> Bigger is a better chance
        </span>
      </div>
    </section>
  );
}
