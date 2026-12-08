import { useEffect, useState, type KeyboardEvent } from 'react';
import { RefreshCw } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import { GROUP_NAME } from '../lib/metrics';
import { posterField, posterSurname } from '../lib/poster';
import { RARITY_LABEL, type Rarity } from '../lib/stats';
import type { CardStat, SeasonCard } from '../services/playerRepository';
import { ClubBadge } from './ClubBadge';
import { PosterCrest, PosterCutout } from './Poster';

/**
 * The season card: a portrait matchday ticket. A stub with the position and the rarity, the
 * club-colour field with the player, a name plate and the player's best skills. Flippable cards
 * turn over to the radar, strengths, weaknesses and form.
 *
 * Every size comes from the card's own width (cqw), so the same component is a rail tile and
 * a page hero.
 */

const RARITY_INK: Record<Rarity, string> = {
  base: 'text-ink-3',
  rare: 'text-rarity-rare',
  elite: 'text-rarity-elite',
  icon: 'text-rarity-icon',
};

const TEXT_META = 'text-[max(10px,3.3cqw)] leading-[1.25]';
const TEXT_BODY = 'text-[max(11px,3.7cqw)] leading-[1.25]';

interface PlayerCardProps {
  card: SeasonCard;
  /** 'full' prints skills and a footer; 'tile' is the small version for rails and lists. */
  density?: 'full' | 'tile';
  /** Turns over on tap or Enter. Full cards only. */
  flippable?: boolean;
  /** Controls the face from outside (a pair of cards flipping together). */
  flipped?: boolean;
  onFlip?: (flipped: boolean) => void;
  /** Which side the player walks in from when the card changes. */
  from?: 'left' | 'right';
  animate?: boolean;
  className?: string;
}

function RarityMark({ rarity }: { rarity: Rarity }) {
  return (
    <span className={`inline-flex items-center gap-[1.4cqw] font-semibold uppercase tracking-[0.08em] ${TEXT_META} ${RARITY_INK[rarity]}`}>
      <span aria-hidden="true" className="inline-block size-[1.9cqw] min-w-[5px] min-h-[5px] rotate-45 bg-current" />
      {RARITY_LABEL[rarity]}
    </span>
  );
}

/** The tear-off stub: position and rarity on the front, the name on the back. */
function Stub({ card, side, compact = false }: { card: SeasonCard; side: 'front' | 'back'; compact?: boolean }) {
  const { player } = card;
  return (
    <div className="h-[13.5cqw] shrink-0 flex items-center justify-between gap-[2cqw] px-[5cqw]">
      <span className={`min-w-0 inline-flex items-center gap-[1.8cqw] text-ink-2 ${TEXT_META}`}>
        <span className="shrink-0 px-[1.6cqw] py-[0.5cqw] rounded-[1.2cqw] border border-stock-line bg-stock-2 font-semibold text-ink tracking-[0.04em]">
          {player.roleGroup}
        </span>
        {side === 'back' ? (
          <span className="font-editorial text-ink text-[5.6cqw] leading-none truncate">{posterSurname(player)}</span>
        ) : (
          !compact && <span className="truncate">{player.pos.label || GROUP_NAME[player.roleGroup]}</span>
        )}
      </span>
      <RarityMark rarity={card.rarity} />
    </div>
  );
}

/** A percentile as a bar growing from the halfway line: right of it is above the median. */
function HalfwayBar({ pct }: { pct: number }) {
  return (
    <span className="relative block h-[1.7cqw] min-h-[5px]">
      <span className="absolute inset-0 rounded-full bg-stock-2 overflow-hidden">
        <span
          className={`absolute inset-y-0 ${pct >= 50 ? 'bg-ink' : 'bg-ink-4'}`}
          style={
            pct >= 50
              ? { left: '50%', width: `${pct - 50}%` }
              : { right: '50%', width: `${50 - pct}%` }
          }
        />
      </span>
      <span aria-hidden="true" className="halfway-line absolute left-1/2 -inset-y-[1.1cqw]" />
    </span>
  );
}

function splitLabel(text: string): string[] {
  if (text.length <= 11 || !text.includes(' ')) return [text];
  const words = text.split(' ');
  let best = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = i;
    }
  }
  return [words.slice(0, best).join(' '), words.slice(best).join(' ')];
}

/** The position's radar, small enough for a card back. The dashed ring is the median. */
function CardRadar({ axes, name }: { axes: CardStat[]; name: string }) {
  const plotted = axes.filter((a) => a.pct !== null);
  const points = plotted.length >= 3 ? plotted : axes;
  const n = points.length;
  if (n < 3) return null;
  const W = 100;
  const H = 62;
  const cx = W / 2;
  const cy = H / 2;
  const R = 19;
  const at = (i: number, r: number) => {
    const angle = (Math.PI * 2 * i) / n - Math.PI / 2;
    return { x: cx + r * Math.cos(angle), y: cy + r * Math.sin(angle), angle };
  };
  const ring = (pct: number) =>
    points.map((_, i) => at(i, (pct / 100) * R)).map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const shape = points
    .map((a, i) => at(i, (Math.max(4, a.pct ?? 0) / 100) * R))
    .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
    .join(' ');
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      className="block w-full h-auto select-none"
      role="img"
      aria-label={`Percentile radar for ${name}: ${points
        .map((a) => `${a.label} ${a.pct ?? 'no data'}`)
        .join(', ')}`}
    >
      <polygon points={ring(100)} fill="none" stroke="var(--color-stock-line)" strokeWidth={0.3} />
      <polygon points={ring(50)} fill="none" stroke="var(--color-halfway)" strokeWidth={0.3} strokeDasharray="1 1" />
      {points.map((a, i) => {
        const outer = at(i, R);
        return <line key={a.id} x1={cx} y1={cy} x2={outer.x} y2={outer.y} stroke="var(--color-stock-line)" strokeWidth={0.3} />;
      })}
      <polygon points={shape} fill="rgba(242, 240, 234, 0.16)" stroke="var(--color-ink)" strokeWidth={0.7} strokeLinejoin="round" />
      {points.map((a, i) => {
        const p = at(i, R + 3.2);
        const cos = Math.cos(p.angle);
        const sin = Math.sin(p.angle);
        const anchor = Math.abs(cos) < 0.3 ? 'middle' : cos > 0 ? 'start' : 'end';
        const lines = splitLabel(a.label);
        // Labels above the plot grow upwards, labels below it grow downwards.
        const y0 = sin < -0.3 ? p.y - (lines.length - 1) * 3.4 : sin > 0.3 ? p.y + 2.6 : p.y + 1 - (lines.length - 1) * 1.7;
        return (
          <text key={a.id} textAnchor={anchor} fontSize={3} fill="var(--color-ink-3)" fontFamily="var(--font-sans)">
            {lines.map((line, j) => (
              <tspan key={j} x={p.x} y={y0 + j * 3.4}>
                {line}
              </tspan>
            ))}
          </text>
        );
      })}
    </svg>
  );
}

function StatLines({ title, stats }: { title: string; stats: CardStat[] }) {
  if (stats.length === 0) return null;
  return (
    <div>
      <div className={`font-medium text-ink-3 ${TEXT_META}`}>{title}</div>
      <ul className="mt-[0.8cqw]">
        {stats.map((s) => (
          <li key={s.id} className={`flex items-baseline gap-[2cqw] py-[0.7cqw] tabular-nums ${TEXT_BODY}`}>
            <span className="flex-1 min-w-0 truncate text-ink">{s.label}</span>
            <span className="shrink-0 text-ink-3">{s.value}</span>
            <span className="shrink-0 w-[7.5cqw] text-right font-semibold text-ink">{s.pct ?? '–'}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Footer({ card, hint }: { card: SeasonCard; hint?: string }) {
  const { player } = card;
  return (
    <div className={`card-perforation shrink-0 h-[11cqw] flex items-center justify-between gap-[2cqw] px-[5cqw] text-ink-3 tabular-nums ${TEXT_META}`}>
      <span className="min-w-0 truncate">
        {player.minutes.toLocaleString('en-US')} min · {player.matchesPlayed}{' '}
        {player.matchesPlayed === 1 ? 'game' : 'games'}
      </span>
      {!player.qualified && player.comp !== 'all' ? (
        <span
          title={`Rankings settle at ${player.minMinutes.toLocaleString('en-US')} minutes`}
          className="shrink-0 px-[1.8cqw] py-[0.4cqw] rounded-full border border-stock-line font-medium text-ink-2"
        >
          Early read
        </span>
      ) : hint ? (
        <span className="shrink-0 inline-flex items-center gap-[1.2cqw] text-ink-4">
          <RefreshCw aria-hidden="true" className="size-[3.2cqw] min-w-[10px] min-h-[10px]" strokeWidth={2} />
          {hint}
        </span>
      ) : null}
    </div>
  );
}

export function PlayerCard({
  card,
  density = 'full',
  flippable = false,
  flipped: flippedProp,
  onFlip,
  from = 'left',
  animate = false,
  className = '',
}: PlayerCardProps) {
  const { player } = card;
  const [flippedState, setFlippedState] = useState(false);
  const canFlip = flippable && density === 'full';
  const flipped = canFlip && (flippedProp ?? flippedState);
  // A new player always shows their face first.
  useEffect(() => setFlippedState(false), [player.id, player.comp]);

  const field = posterField(player.squad);
  const surname = posterSurname(player);
  const full = density === 'full';
  const topSkills = card.skills.slice(0, 3);

  const toggle = () => {
    if (!canFlip) return;
    setFlippedState(!flipped);
    onFlip?.(!flipped);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      toggle();
    }
  };

  const front = (
    <div
      className="card-face card-face-front card-frame absolute inset-0"
      data-rarity={card.rarity}
      aria-hidden={flipped || undefined}
    >
      <div className="card-stock h-full flex flex-col overflow-hidden">
        <Stub card={card} side="front" compact={!full} />

        {/* The club field: crest behind, player in front */}
        <div
          className="card-perforation relative isolate flex-1 min-h-0 overflow-hidden"
          style={{ backgroundColor: field.fill, color: field.ink, boxShadow: `inset 0 -0.7cqw 0 ${field.edge}` }}
        >
          <PosterCrest
            squad={player.squad}
            className="absolute left-1/2 -translate-x-1/2 top-[7%] h-[74%] w-auto opacity-90"
          />
          <PosterCutout
            player={player}
            ink={field.ink}
            from={from}
            animate={animate}
            className="absolute bottom-[0.7cqw] left-1/2 -translate-x-1/2 h-[86%] w-auto max-w-none !text-[34cqw]"
          />
          {card.rarity === 'icon' && <span aria-hidden="true" className="card-sheen absolute inset-0 pointer-events-none" />}
        </div>

        {/* Name plate */}
        <div className={`shrink-0 px-[5cqw] ${full ? 'pt-[3.4cqw] pb-[2.6cqw]' : 'pt-[3.4cqw] pb-[4.4cqw]'}`}>
          {full && (
            <div className={`truncate text-ink-3 ${TEXT_META}`}>{player.firstName || '\u00a0'}</div>
          )}
          <div
            className="font-editorial text-ink leading-[0.92] truncate"
            style={{
              fontSize: `min(${full ? 13 : 12}cqw, calc(90cqw / ${(Math.max(surname.length, 4) * 0.5).toFixed(2)}))`,
            }}
          >
            {surname}
          </div>
          <div className={`mt-[1.6cqw] flex items-center gap-[1.6cqw] text-ink-2 ${TEXT_META}`}>
            {card.archetype ? (
              <span className="min-w-0 truncate font-medium text-ink">{card.archetype}</span>
            ) : (
              <span className="min-w-0 truncate">{GROUP_NAME[player.roleGroup]}</span>
            )}
            {full && (
              <>
                <span aria-hidden="true" className="text-ink-4">·</span>
                <span className="shrink-0 inline-flex items-center gap-[1.2cqw] min-w-0">
                  <ClubBadge squad={player.squad} size={12} />
                  <span className="truncate">{formatShortClubName(player.squad)}</span>
                </span>
              </>
            )}
          </div>
        </div>

        {full && (
          <>
            {/* Best skills, each a percentile against the player's peers */}
            <div className="shrink-0 px-[5cqw] pb-[3.6cqw] space-y-[1.5cqw]">
              {topSkills.length > 0 ? (
                topSkills.map((s) => (
                  <div
                    key={s.skill}
                    className={`grid grid-cols-[minmax(0,34cqw)_1fr_7cqw] items-center gap-[2.6cqw] tabular-nums ${TEXT_BODY}`}
                  >
                    <span className="truncate text-ink-2">{s.name}</span>
                    <HalfwayBar pct={s.pct} />
                    <span className="text-right font-semibold text-ink">{s.pct}</span>
                  </div>
                ))
              ) : (
                <dl className={`grid grid-cols-3 gap-[2cqw] tabular-nums ${TEXT_META}`}>
                  {[
                    ['Goals', player.line.goals.toLocaleString('en-US')],
                    ['Assists', player.line.assists.toLocaleString('en-US')],
                    ['Rating', player.line.rating !== null ? player.line.rating.toFixed(2) : '–'],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-ink-3">{label}</dt>
                      <dd className="font-editorial text-ink text-[7cqw] leading-none mt-[1cqw]">{value}</dd>
                    </div>
                  ))}
                </dl>
              )}
            </div>
            <Footer card={card} hint={canFlip ? 'Flip' : undefined} />
          </>
        )}
      </div>
    </div>
  );

  const back = canFlip ? (
    <div
      className="card-face card-face-back card-frame"
      data-rarity={card.rarity}
      aria-hidden={!flipped || undefined}
    >
      <div className="card-stock h-full flex flex-col overflow-hidden">
        <Stub card={card} side="back" />
        <div className="card-perforation flex-1 min-h-0 flex flex-col px-[5cqw] pt-[2cqw] pb-[2.6cqw]">
          <div className={`truncate text-ink-4 ${TEXT_META}`}>
            {card.peerLabel ? `Percentiles among ${card.peerLabel}` : 'All competitions: nothing is ranked'}
          </div>
          <div className="-mx-[2cqw]">
            <CardRadar axes={card.radar} name={player.name} />
          </div>
          <div className="mt-auto space-y-[2.2cqw]">
            <StatLines title="Strengths" stats={card.strengths} />
            <StatLines title="Weaknesses" stats={card.weaknesses} />
            {player.form5 && player.form5.matches > 0 && (
              <div className={`tabular-nums ${TEXT_BODY}`}>
                <span className="font-medium text-ink-3">Last {player.form5.matches}</span>{' '}
                <span className="text-ink">
                  {[
                    // A keeper's last five are read by rating alone.
                    player.roleGroup !== 'GK' &&
                      `${player.form5.goals} ${player.form5.goals === 1 ? 'goal' : 'goals'}`,
                    player.roleGroup !== 'GK' &&
                      `${player.form5.assists} ${player.form5.assists === 1 ? 'assist' : 'assists'}`,
                    player.form5.avgRating !== null && `${player.form5.avgRating.toFixed(2)} rating`,
                  ]
                    .filter(Boolean)
                    .join(', ')}
                </span>
              </div>
            )}
          </div>
        </div>
        <Footer card={card} hint="Flip" />
      </div>
    </div>
  ) : null;

  const label = `${player.name}, ${GROUP_NAME[player.roleGroup]}, ${formatShortClubName(player.squad)}. ${
    RARITY_LABEL[card.rarity]
  } card${card.archetype ? `, ${card.archetype}` : ''}.`;

  return (
    <div className={`season-card ${className}`}>
      <div
        className={`card-flip rounded-[5.5cqw] ${
          canFlip ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60' : ''
        }`}
        {...(canFlip
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-pressed': flipped,
              'aria-label': `${label} ${flipped ? 'Showing the back. Turn to the front.' : 'Turn over for the radar and strengths.'}`,
              onClick: toggle,
              onKeyDown,
            }
          : { role: 'img', 'aria-label': label })}
      >
        <div className="card-flip-inner aspect-[5/7] w-full" data-flipped={flipped}>
          {front}
          {back}
        </div>
      </div>
    </div>
  );
}
