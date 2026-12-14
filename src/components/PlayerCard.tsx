import { useEffect, useId, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { FRAME_INSET, PANEL_INSET, RIM_INSET, panelPath, shieldPath } from '../lib/cardShape';
import { clubLogoFit, getClubLogoUrl } from '../lib/clubLogos';
import { formatShortClubName } from '../lib/clubs';
import { flagUrlFor } from '../lib/flags';
import { GROUP_NAME } from '../lib/metrics';
import { posterSurname } from '../lib/poster';
import { RARITY_LABEL } from '../lib/stats';
import { compShortOf, type CardFaceStat, type SeasonCard } from '../services/playerRepository';
import { ClubBadge } from './ClubBadge';
import { FlipIcon, skillIcons } from './icons';
import { PosterCutout } from './Poster';

/**
 * The season card, FC-style: a shield in the tier's finish (bronze Base, silver Rare, gold Elite,
 * pearl Icon) with the position top left, the player, the name, six face stats and a base row of
 * flag, league and crest. Flippable cards turn over to the metrics behind each stat.
 *
 * No overall is printed. The role score (0–99, average percentile against the player's position)
 * still picks the tier. The face stats are percentiles against every outfield player (keepers:
 * every keeper) and are display only. Every size comes from the card's own width (cqw), so one
 * component is a 150px rail tile and a 340px hero.
 */

interface PlayerCardProps {
  card: SeasonCard;
  /** 'full' prints the stat row and base row; 'tile' is the small version for rails and lists. */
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

/** Where the panel behind the player is cut, at the neck, in 100 × 140 card units. */
const PANEL_BOTTOM = { full: 81, compact: 87 };

/**
 * The shield as clip paths: the outer edge for the foil, the inner edge for the card body, and
 * the panel behind the player.
 */
function ShieldDefs({ id, panelBottom }: { id: string; panelBottom: number }) {
  return (
    <svg width="0" height="0" aria-hidden="true" focusable="false" className="absolute">
      <defs>
        <clipPath id={`${id}-outer`} clipPathUnits="objectBoundingBox">
          <path d={shieldPath(1, 1)} />
        </clipPath>
        <clipPath id={`${id}-rim`} clipPathUnits="objectBoundingBox">
          <path d={shieldPath(1, 1, RIM_INSET)} />
        </clipPath>
        <clipPath id={`${id}-inner`} clipPathUnits="objectBoundingBox">
          <path d={shieldPath(1, 1, FRAME_INSET)} />
        </clipPath>
        <clipPath id={`${id}-panel`} clipPathUnits="objectBoundingBox">
          <path d={panelPath(1, 1, PANEL_INSET, panelBottom)} />
        </clipPath>
        {/* Light from above: a raised edge is bright on top and dark below, a sunk one the reverse. */}
        <linearGradient id={`${id}-raised`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="140">
          <stop offset="0" stopColor="#fff" stopOpacity="0.9" />
          <stop offset="0.22" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.6" stopColor="#000" stopOpacity="0.06" />
          <stop offset="1" stopColor="#000" stopOpacity="0.42" />
        </linearGradient>
        <linearGradient id={`${id}-sunk`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2={panelBottom}>
          <stop offset="0" stopColor="#000" stopOpacity="0.4" />
          <stop offset="0.3" stopColor="#000" stopOpacity="0.14" />
          <stop offset="0.75" stopColor="#fff" stopOpacity="0.2" />
          <stop offset="1" stopColor="#fff" stopOpacity="0.7" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/**
 * A bevel along an outline, drawn over what it edges; the clip around it keeps only the inner
 * half of the stroke. `paint` is one of the gradients in ShieldDefs.
 */
function EdgeLight({ d, paint, width }: { d: string; paint: string; width: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 100 140"
      preserveAspectRatio="none"
      className="absolute inset-0 size-full pointer-events-none"
    >
      <path d={d} fill="none" stroke={`url(#${paint})`} strokeWidth={width} />
    </svg>
  );
}

const BODY_EDGE = shieldPath(100, 140, FRAME_INSET);

/**
 * One side of the card, back to front: the edge that gives it thickness, the foil band and its
 * bevel, the card body with the content clipped to it, and the sheen of light over all of it.
 */
function ShieldFace({
  id,
  card,
  side,
  hidden,
  children,
}: {
  id: string;
  card: SeasonCard;
  side: 'front' | 'back';
  hidden: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`card-face ${side === 'front' ? 'card-face-front' : 'card-face-back'} fc-card absolute inset-0`}
      data-rarity={card.rarity}
      data-early={!card.player.qualified || undefined}
      aria-hidden={hidden || undefined}
    >
      <div className="fc-edge absolute inset-0" style={{ clipPath: `url(#${id}-outer)` }} />
      <div className="fc-foil absolute inset-0" style={{ clipPath: `url(#${id}-outer)` }} />
      <div className="fc-rim absolute inset-0" style={{ clipPath: `url(#${id}-rim)` }} />
      <div className="fc-body absolute inset-0" style={{ clipPath: `url(#${id}-inner)` }}>
        <span aria-hidden="true" className="fc-glow absolute inset-0" />
        {children}
        <EdgeLight d={BODY_EDGE} paint={`${id}-raised`} width={1.5} />
      </div>
      <span aria-hidden="true" className="fc-sheen absolute inset-0" style={{ clipPath: `url(#${id}-outer)` }} />
    </div>
  );
}

function Crest({ squad }: { squad: string }) {
  const url = getClubLogoUrl(squad);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) return <ClubBadge squad={squad} size={14} />;
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="block h-[5.6cqw] w-[5.6cqw] min-h-[12px] min-w-[12px] object-contain"
      style={{ transform: clubLogoFit(squad) }}
    />
  );
}

function Flag({ code }: { code: string }) {
  const url = flagUrlFor(code);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [url]);
  if (!url || failed) {
    return <span className="font-bold tracking-[0.04em] text-[max(9px,3.2cqw)] leading-none">{code}</span>;
  }
  return (
    <img
      src={url}
      alt=""
      draggable={false}
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
      className="block h-[4.4cqw] w-[5.9cqw] min-h-[9px] min-w-[12px] rounded-[0.5cqw] object-cover shadow-[0_0_0_0.3cqw_var(--card-line)]"
    />
  );
}

/** Flag · league · crest: the foot of the card. */
function BaseRow({ card, compact }: { card: SeasonCard; compact: boolean }) {
  const { player } = card;
  const league = compShortOf(player);
  return (
    <div className={`flex items-center justify-center gap-[2.6cqw] ${compact ? '' : ''}`}>
      <Flag code={player.nationCode} />
      {!compact && league && (
        <span className="font-bold tracking-[0.06em] uppercase text-[max(9px,3.2cqw)] leading-none">{league}</span>
      )}
      <Crest squad={player.squad} />
    </div>
  );
}

/** Position, Early tag and signature icons, down the left edge. No overall is printed. */
function RoleColumn({ card, full }: { card: SeasonCard; full: boolean }) {
  const { player } = card;
  return (
    <div className="absolute left-[8.5cqw] top-[15cqw] w-[20cqw] flex flex-col items-center text-center">
      <span className={`fc-emboss font-editorial font-extrabold uppercase leading-none ${full ? 'text-[9cqw]' : 'text-[10cqw]'}`}>
        {player.roleGroup}
      </span>
      {!player.qualified && player.comp !== 'all' && (
        <span
          title={`Rankings settle at ${player.minMinutes.toLocaleString('en-US')} minutes`}
          className="mt-[1.6cqw] px-[1.2cqw] py-[0.3cqw] rounded-[0.8cqw] border border-[var(--card-line)] font-bold tracking-[0.08em] text-[max(8px,2.6cqw)] leading-none"
        >
          EARLY
        </span>
      )}
      {full && card.signatures.length > 0 && (
        <>
          <span aria-hidden="true" className="mt-[2.4cqw] h-px w-[9cqw] bg-[var(--card-line)]" />
          <ul className="mt-[2.4cqw] flex flex-col items-center gap-[1.6cqw]">
            {card.signatures.map((s) => {
              const Icon = skillIcons[s.skill];
              return (
                <li
                  key={s.skill}
                  title={`${s.name}: ${s.pct}th percentile${s.plus ? ' (top 3%)' : ''}`}
                  className={`fc-signature grid place-items-center size-[6.6cqw] min-w-[14px] min-h-[14px] rounded-full ${
                    s.plus ? 'fc-signature-plus' : ''
                  }`}
                >
                  <Icon aria-hidden="true" className="size-[3.6cqw] min-w-[8px] min-h-[8px]" strokeWidth={2.4} />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}

function StatRow({ stats }: { stats: CardFaceStat[] }) {
  return (
    <dl className="grid grid-cols-6 text-center">
      {stats.map((s) => (
        <div key={s.id} title={s.name} className="min-w-0 flex flex-col items-center">
          <dt className="font-bold tracking-[0.04em] text-[max(8px,3.4cqw)] leading-none text-[var(--card-ink-2)]">
            {s.label}
          </dt>
          <dd className="fc-emboss font-editorial font-black tabular-nums text-[7.4cqw] leading-none mt-[1.2cqw]">{s.value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Where a card starts in its idle sheen cycle, 0–1, from the player's id: the same card always
 * starts in the same place, and a rail of cards does not flash all at once.
 */
function sheenPhase(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

/**
 * Tilts a card toward a mouse or pen. The handlers only write two CSS variables (--card-px and
 * --card-py, each −1 to 1 from the card's centre) and a data-tilting flag on the card's root,
 * at most once a frame; cards.css turns them into the rotation, the glare and the shadow, and
 * eases everything back when the flag goes. Touch, coarse pointers and reduced motion are ignored.
 */
function useTilt(enabled: boolean) {
  const ref = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  const last = useRef<{ x: number; y: number; target: HTMLElement } | null>(null);

  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  if (!enabled) return { ref, handlers: {} };

  const rest = () => {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
    last.current = null;
    const root = ref.current;
    if (!root) return;
    delete root.dataset.tilting;
    root.style.removeProperty('--card-px');
    root.style.removeProperty('--card-py');
  };

  const paint = () => {
    frame.current = 0;
    const root = ref.current;
    const at = last.current;
    if (!root || !at) return;
    const box = at.target.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return;
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    root.style.setProperty('--card-px', clamp(((at.x - box.left) / box.width) * 2 - 1).toFixed(3));
    root.style.setProperty('--card-py', clamp(((at.y - box.top) / box.height) * 2 - 1).toFixed(3));
    root.dataset.tilting = 'true';
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    if (!last.current && !window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)').matches) {
      return;
    }
    last.current = { x: e.clientX, y: e.clientY, target: e.currentTarget };
    if (!frame.current) frame.current = requestAnimationFrame(paint);
  };

  return { ref, handlers: { onPointerMove, onPointerLeave: rest, onPointerCancel: rest } };
}

/** A face stat opened up: its value, then the metrics behind it with per-90 values and percentiles. */
function StatBlock({ stat }: { stat: CardFaceStat }) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline gap-[1.4cqw] border-b border-[var(--card-line)] pb-[0.8cqw]">
        <span className="font-editorial font-black tabular-nums text-[6.4cqw] leading-none">{stat.value}</span>
        <span className="font-bold tracking-[0.04em] text-[max(8px,3.2cqw)] leading-none">{stat.label}</span>
        <span className="min-w-0 truncate text-[max(8px,2.7cqw)] leading-none text-[var(--card-ink-2)]">{stat.name}</span>
      </div>
      <ul className="mt-[0.8cqw]">
        {stat.details.slice(0, 3).map((d) => (
          <li
            key={d.id}
            title={`${d.label}: ${d.value}, ${d.pct ?? 'no'} percentile`}
            className="flex items-baseline gap-[1.4cqw] py-[0.45cqw] tabular-nums text-[max(8px,2.8cqw)] leading-[1.2]"
          >
            <span className="flex-1 min-w-0 truncate text-[var(--card-ink-2)]">{d.label}</span>
            <span className="shrink-0 font-semibold">{d.pct ?? '–'}</span>
          </li>
        ))}
        {stat.details.length === 0 && (
          <li className="py-[0.45cqw] text-[max(8px,2.8cqw)] leading-[1.2] text-[var(--card-ink-2)]">No data yet</li>
        )}
      </ul>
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
  const id = `fc${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [flippedState, setFlippedState] = useState(false);
  const canFlip = flippable && density === 'full';
  const flipped = canFlip && (flippedProp ?? flippedState);
  // A new player always shows their face first.
  useEffect(() => setFlippedState(false), [player.id, player.comp]);

  const surname = posterSurname(player).toUpperCase();
  const full = density === 'full';
  const panelBottom = full ? PANEL_BOTTOM.full : PANEL_BOTTOM.compact;
  const tilt = useTilt(full);
  const ranked = card.faceKind === 'ranked';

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
    <ShieldFace id={id} card={card} side="front" hidden={flipped}>
      {/* The player on a tinted panel shaped like the shield, cut at the neck; the role
          column sits on it too */}
      <div className="fc-portrait absolute inset-0" style={{ clipPath: `url(#${id}-panel)` }}>
        <PosterCutout
          player={player}
          ink="var(--card-ink)"
          from={from}
          animate={animate}
          className={`absolute right-[3cqw] ${
            full ? 'top-[9cqw] h-[78cqw]' : 'top-[8cqw] h-[86cqw]'
          } w-[74cqw] max-w-none !text-[34cqw]`}
        />
        <EdgeLight d={panelPath(100, 140, PANEL_INSET, panelBottom)} paint={`${id}-sunk`} width={1.7} />
      </div>

      <RoleColumn card={card} full={full} />

      {/* Name */}
      <div
        className={`absolute inset-x-[6cqw] ${full ? 'top-[85.5cqw]' : 'top-[94cqw]'} text-center fc-emboss font-editorial font-extrabold leading-none truncate`}
        style={{
          fontSize: `min(${full ? 10.5 : 12.5}cqw, calc(86cqw / ${(Math.max(surname.length, 4) * 0.52).toFixed(2)}))`,
        }}
      >
        {surname}
      </div>

      {full ? (
        <>
          <span aria-hidden="true" className="absolute left-[12cqw] right-[12cqw] top-[97.5cqw] h-px bg-[var(--card-line)]" />
          <div className="absolute inset-x-[6cqw] top-[99.5cqw]">
            <StatRow stats={card.face} />
          </div>
          <span aria-hidden="true" className="absolute left-[32cqw] right-[32cqw] top-[114.5cqw] h-px bg-[var(--card-line)]" />
          <div className="absolute inset-x-0 top-[117cqw]">
            <BaseRow card={card} compact={false} />
          </div>
          {canFlip && (
            <FlipIcon
              aria-hidden="true"
              className="absolute left-1/2 -translate-x-1/2 top-[126.5cqw] size-[3.2cqw] min-w-[9px] min-h-[9px] opacity-55"
              strokeWidth={2.4}
            />
          )}
        </>
      ) : (
        <div className="absolute inset-x-0 top-[111cqw]">
          <BaseRow card={card} compact />
        </div>
      )}
    </ShieldFace>
  );

  const back = canFlip ? (
    <ShieldFace id={id} card={card} side="back" hidden={!flipped}>
      <div className="absolute inset-x-[8cqw] top-[9cqw] bottom-[29.5cqw] flex flex-col">
        <div className="text-center">
          <div className="fc-emboss font-editorial font-extrabold text-[8.4cqw] leading-none truncate">{surname}</div>
          <div className="mt-[1.2cqw] text-[max(8px,2.9cqw)] leading-[1.25] text-[var(--card-ink-2)] truncate">
            {[card.archetype ?? GROUP_NAME[player.roleGroup], formatShortClubName(player.squad)].join(' · ')}
          </div>
        </div>

        {ranked ? (
          <>
            <div className="mt-[3cqw] grid grid-cols-2 gap-x-[4.5cqw] gap-y-[2.6cqw]">
              {card.face.map((s) => (
                <StatBlock key={s.id} stat={s} />
              ))}
            </div>
            <div className="mt-auto pt-[1.6cqw] text-center text-[max(8px,2.6cqw)] leading-[1.25] text-[var(--card-ink-2)] truncate">
              Percentiles among {card.facePeerLabel}
            </div>
          </>
        ) : (
          <div className="mt-[4cqw] flex-1 min-h-0">
            <dl className="grid grid-cols-3 gap-x-[3cqw] gap-y-[3.4cqw] text-center">
              {card.face.map((s) => (
                <div key={s.id} title={s.name}>
                  <dt className="font-bold tracking-[0.04em] text-[max(8px,3.2cqw)] leading-none text-[var(--card-ink-2)]">
                    {s.label}
                  </dt>
                  <dd className="font-editorial font-black tabular-nums text-[7cqw] leading-none mt-[1cqw]">{s.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-[4cqw] text-center text-[max(8px,2.8cqw)] leading-[1.3] text-[var(--card-ink-2)]">
              All competitions: club matches only, nothing is ranked.
            </p>
          </div>
        )}
      </div>

      <div className="absolute inset-x-[14cqw] top-[112.5cqw] text-center tabular-nums text-[max(8px,2.8cqw)] leading-[1.3]">
        {player.form5 && player.form5.matches > 0 && (
          <div className="truncate">
            <span className="font-bold">Last {player.form5.matches}</span>{' '}
            {[
              // A keeper's last five are read by rating alone.
              player.roleGroup !== 'GK' && `${player.form5.goals}G ${player.form5.assists}A`,
              player.form5.avgRating !== null && `${player.form5.avgRating.toFixed(2)} rating`,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        )}
        <div className="truncate text-[var(--card-ink-2)]">
          {player.minutes.toLocaleString('en-US')} min · {player.matchesPlayed}{' '}
          {player.matchesPlayed === 1 ? 'game' : 'games'}
        </div>
      </div>
      <FlipIcon
        aria-hidden="true"
        className="absolute left-1/2 -translate-x-1/2 top-[126.5cqw] size-[3.2cqw] min-w-[9px] min-h-[9px] opacity-55"
        strokeWidth={2.4}
      />
    </ShieldFace>
  ) : null;

  const statsText = full
    ? ` ${card.face.map((s) => `${s.name} ${s.value}`).join(', ')}.`
    : '';
  const label = `${player.name}, ${GROUP_NAME[player.roleGroup]}, ${formatShortClubName(player.squad)}. ${
    RARITY_LABEL[card.rarity]
  } card${card.archetype ? `, ${card.archetype}` : ''}.${statsText}`;

  return (
    <div
      ref={tilt.ref}
      className={`season-card ${className}`}
      data-density={density}
      data-rarity={card.rarity}
      style={{ '--sheen-phase': sheenPhase(`${player.id}`) } as CSSProperties}
    >
      <ShieldDefs id={id} panelBottom={panelBottom} />
      <span aria-hidden="true" className="card-shadow">
        <span style={{ clipPath: `url(#${id}-outer)` }} />
      </span>
      <div
        className={`card-flip ${
          canFlip ? 'cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-[6cqw]' : ''
        }`}
        {...tilt.handlers}
        {...(canFlip
          ? {
              role: 'button',
              tabIndex: 0,
              'aria-pressed': flipped,
              'aria-label': `${label} ${flipped ? 'Showing the back. Turn to the front.' : 'Turn over for the stats behind each number.'}`,
              onClick: toggle,
              onKeyDown,
            }
          : { role: 'img', 'aria-label': label })}
      >
        <div className="card-tilt">
          <div className="card-flip-inner aspect-[5/7] w-full" data-flipped={flipped}>
            {front}
            {back}
          </div>
        </div>
      </div>
    </div>
  );
}
