import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { formatShortClubName } from '../lib/clubs';
import { HOT_FORM, type FormLeader, type FormWindowLine, type InFormBoardData } from '../lib/homeFeed';
import type { Player } from '../types/player';
import { ClubBadge, CREST } from './ClubBadge';
import { ArrowRightIcon, BallIcon, CrosshairIcon, FlameIcon, TrendDownIcon, TrendUpIcon, statIcons, type IconComponent } from './icons';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';
import { PlayerPreview } from './PlayerPreview';

interface InFormBoardProps {
  board: InFormBoardData;
  onOpenProfile: (player: Player) => void;
}

/** The open hover card: whose it is, and whether a tap opened it (then it carries a button). */
interface ActiveCard {
  id: string;
  touch: boolean;
  /** Pointer x when a mouse opened it; the card sits under the pointer instead of the name. */
  x: number | null;
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
const rate = (n: number) => n.toFixed(2);
const whole = (n: number) => n.toLocaleString('en-US');
const decimal = (n: number | null, digits = 1) => (n === null ? '–' : n.toFixed(digits));
const signed = (n: number) => `${n < 0 ? '−' : '+'}${Math.abs(n).toFixed(2)}`;
/** A change this small prints as 0.00, so it is neither a rise nor a dip. */
const isFlat = (n: number) => Math.abs(n) < 0.005;
/** Where a figure sits on a scale that runs from lo to hi, as a CSS percentage. */
const pct = (value: number, hi: number, lo = 0) =>
  `${Math.min(100, Math.max(0, ((value - lo) / (hi - lo || 1)) * 100))}%`;

const GAP = 8;
/** A bar at least this share of the scale carries its figure inside its end; a shorter one, just past it. */
const VALUE_INSIDE = 0.4;

/**
 * Where the hover card goes: under its row (above when there is no room below), kept inside the
 * viewport. Fixed positioning in a portal, so no panel or scroller can clip it.
 */
function useCardPosition(anchor: HTMLElement | null, x: number | null) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!anchor || !card) return;
    const place = () => {
      const row = anchor.getBoundingClientRect();
      const { width, height } = card.getBoundingClientRect();
      const vw = document.documentElement.clientWidth;
      const vh = window.innerHeight;
      const who = anchor.querySelector<HTMLElement>('[data-form-who]')?.getBoundingClientRect();
      const wanted = x !== null ? x - width / 2 : (who?.left ?? row.left);
      const left = Math.max(GAP, Math.min(wanted, vw - width - GAP));
      const below = row.bottom + GAP;
      const above = row.top - GAP - height;
      const top = below + height <= vh - GAP || above < GAP ? below : above;
      setPos({ left, top: Math.max(GAP, Math.min(top, Math.max(GAP, vh - height - GAP))) });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [anchor, x]);

  return { cardRef, pos };
}

/** The hover card: the player's season card, and their figures in the form window. */
function FormCard({
  id,
  leader,
  windowLabel,
  beforeLabel,
  anchor,
  active,
  onOpenProfile,
}: {
  id: string;
  leader: FormLeader;
  windowLabel: string;
  beforeLabel: string;
  anchor: HTMLElement | null;
  active: ActiveCard;
  onOpenProfile: (player: Player) => void;
}) {
  const { player, change } = leader;
  const flat = change !== null && isFlat(change);
  const rise = change !== null && !flat && change > 0;
  const dip = change !== null && !flat && change < 0;
  const { cardRef, pos } = useCardPosition(anchor, active.x);

  const style: CSSProperties = pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' };

  return createPortal(
    <div
      ref={cardRef}
      id={id}
      role={active.touch ? 'group' : 'tooltip'}
      aria-label={active.touch ? `${player.name}: season and form` : undefined}
      data-form-card="true"
      className={`inform-card panel-raised ${active.touch ? 'inform-card-touch' : ''}`}
      style={style}
    >
      <PlayerPreview
        player={player}
        stats={[
          { label: 'Goals', value: whole(leader.goals), icon: statIcons.goals },
          { label: 'Assists', value: whole(leader.assists), icon: statIcons.assists },
          { label: 'Minutes', value: whole(leader.minutes), icon: statIcons.minutes },
          { label: 'Rating', value: decimal(leader.rating, 2), icon: statIcons.rating },
          { label: 'G+A / 90', value: rate(leader.per90), icon: statIcons.form, tone: 'lead' },
          ...(change !== null
            ? [
                {
                  label: 'Change',
                  value: flat ? '0.00' : signed(change),
                  icon: dip ? TrendDownIcon : TrendUpIcon,
                  tone: rise ? ('up' as const) : dip ? ('down' as const) : undefined,
                },
              ]
            : []),
        ]}
      >
        {active.touch && (
          <button type="button" className="btn btn-secondary btn-sm inform-card-open" onClick={() => onOpenProfile(player)}>
            Profile
            <ArrowRightIcon />
          </button>
        )}
      </PlayerPreview>
    </div>,
    document.body
  );
}

/**
 * Who is on hot form, as one bar chart: a row per player, name and bar on one line, the bar
 * their goals + assists per 90 in the window with the figure printed on it, a notch where they
 * stood in the window before, all on one scale and stacked as one block.
 * Hovering, focusing or tapping a row opens a card with the player's season; clicking or Enter
 * opens the profile (on touch the first tap opens the card, the second the profile).
 */
export function InFormBoard({ board, onOpenProfile }: InFormBoardProps) {
  const { leaders, window: span } = board;
  const [active, setActive] = useState<ActiveCard | null>(null);
  const rows = useRef(new Map<string, HTMLButtonElement>());
  /** What kind of pointer went down last, so a tap is told from a click and from Enter. */
  const pointer = useRef<string | null>(null);
  const cardId = useId();

  const open = active !== null;
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActive(null);
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest('[data-form-row], [data-form-card]')) return;
      setActive(null);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  if (leaders.length === 0) return null;

  const days30 = span === 'days30';
  const windowLabel = days30 ? 'Last 30 days' : 'Last 5 games';
  const windowWords = days30 ? 'the last 30 days' : 'the last five club games';
  // The scale is cut to the leaders' own range and counted in tenths, so the gap between first
  // and tenth shows in the bars: the shortest bar is about half the length of the longest.
  const rates = leaders.map((l) => l.per90);
  const top = Math.max(...rates);
  const low = Math.min(...rates);
  const lo = Math.max(0, Math.floor((low - Math.max(top - low, 0.2)) * 10) / 10);
  const hi = Math.max(Math.ceil(top * 10 + 0.5) / 10, lo + 0.2);
  const tenths = Math.round((hi - lo) * 10);
  const every = tenths > 16 ? 5 : tenths > 8 ? 2 : 1;
  const ticks: number[] = [];
  for (let i = Math.round(lo * 10) + every; i <= Math.round(hi * 10); i += every) ticks.push(i / 10);
  const activeLeader = active ? leaders.find((l) => l.player.id === active.id) : undefined;

  return (
    <section aria-label="In form" className="min-w-0">
      <header className="section-head">
        <div className="min-w-0">
          <h2 className="section-title inform-title">
            <FlameIcon className="text-hot shrink-0" />
            In form
          </h2>
        </div>
        <InfoPopover title="In form" align="right">
          <p>
            This chart covers {days30 ? 'the last 30 days' : 'the last five games'}. Each bar is goals + assists per
            90 minutes in that time, club matches in every competition. The figure is printed on the bar. All bars
            share one scale, cut to the leaders' range and counted in tenths so the gaps between them show. It does
            not start at zero. The greenest bar is the leader.
          </p>
          {days30 ? (
            <>
              <p>
                The thin notch is the same figure for the 30 days before: on the bar is a rise, past its end is a
                dip. No notch: under {HOT_FORM.minPrevMinutes} minutes in that window.
              </p>
              <p>
                On the chart: big-five outfield players with at least {HOT_FORM.minMatches} games and{' '}
                {HOT_FORM.minMinutes} minutes in the window, and either {HOT_FORM.output} or more goals + assists at{' '}
                {HOT_FORM.outputPer90.toFixed(1)} per 90 or better, or {HOT_FORM.jumpOutput} or more at{' '}
                {HOT_FORM.jumpPer90.toFixed(1)} per 90 that is at least {HOT_FORM.jumpBy.toFixed(1)} per 90 up on the
                window before. The top {HOT_FORM.limit} are shown.
              </p>
            </>
          ) : (
            <p>
              On the chart: big-five outfield players with {HOT_FORM.last5Output} or more goals + assists in their
              last five games ({HOT_FORM.last5Matches} games and {HOT_FORM.last5Minutes} minutes at least, the latest
              within three weeks). The top {HOT_FORM.limit} are shown. This data has no earlier window to compare with.
            </p>
          )}
          <p>Point at a row, focus it or tap it for the club, rating, season figures and the change.</p>
        </InfoPopover>
      </header>

      <div className="panel panel-pad inform" style={{ '--inform-scale': ticks.length ? (hi - lo) / (ticks[0] - lo) : 1 } as CSSProperties}>
        <ol className="inform-chart">
          {leaders.map((leader, index) => {
            const { player, per90, prevPer90, change, goals, assists } = leader;
            const club = formatShortClubName(player.squad);
            const flat = change !== null && isFlat(change);
            const rise = change !== null && !flat && change > 0;
            const isActive = active?.id === player.id;
            const changeWords =
              change === null || flat
                ? ''
                : `, ${rise ? 'up' : 'down'} ${rate(Math.abs(change))} on the 30 days before`;
            const share = (per90 - lo) / (hi - lo);
            const prevShare = prevPer90 !== null ? (prevPer90 - lo) / (hi - lo) : null;
            const notch = prevShare !== null && prevShare > 0.01 ? (prevShare <= share ? 'in' : 'out') : null;
            const rowStyle = {
              '--now': pct(per90, hi, lo),
              '--step': leaders.length > 1 ? index / (leaders.length - 1) : 0,
              '--i': index,
              ...(prevPer90 !== null && prevShare !== null && prevShare > 0.01 ? { '--prev': pct(prevPer90, hi, lo) } : null),
            } as CSSProperties;

            return (
              <li key={player.id}>
                <button
                  type="button"
                  ref={(el) => {
                    if (el) rows.current.set(player.id, el);
                    else rows.current.delete(player.id);
                  }}
                  data-form-row="true"
                  data-active={isActive || undefined}
                  className="inform-row"
                  style={rowStyle}
                  aria-label={`${index + 1}. ${player.name}, ${club}. ${rate(per90)} goals and assists per 90 in ${windowWords}: ${count(
                    goals,
                    'goal'
                  )}, ${count(assists, 'assist')}${changeWords}. Open profile`}
                  aria-describedby={isActive ? cardId : undefined}
                  onPointerDown={(e) => {
                    pointer.current = e.pointerType;
                  }}
                  onPointerEnter={(e) => {
                    if (e.pointerType === 'mouse') setActive({ id: player.id, touch: false, x: e.clientX });
                  }}
                  onPointerLeave={(e) => {
                    if (e.pointerType === 'mouse') setActive((a) => (a?.id === player.id && !a.touch ? null : a));
                  }}
                  onFocus={() => {
                    // A tap focuses the row too; its click decides what the tap does.
                    if (pointer.current === 'touch') return;
                    setActive((a) => (a?.id === player.id ? a : { id: player.id, touch: false, x: null }));
                  }}
                  onBlur={() => setActive((a) => (a?.id === player.id && !a.touch ? null : a))}
                  onClick={() => {
                    const tapped = pointer.current === 'touch';
                    pointer.current = null;
                    if (tapped && !(active?.id === player.id && active.touch)) {
                      setActive({ id: player.id, touch: true, x: null });
                      return;
                    }
                    setActive(null);
                    onOpenProfile(player);
                  }}
                >
                  <span className="inform-label" data-form-who="true">
                    <span className="rank-plate" data-lead={index === 0 || undefined}>{index + 1}</span>
                    <PlayerAvatar player={player} size={24} className="inform-avatar" />
                    <span className="inform-name">{player.name}</span>
                    <span className="inform-crest" aria-hidden="true">
                      <ClubBadge squad={player.squad} size={CREST.row} />
                    </span>
                  </span>

                  <span className="inform-track">
                    <span className="inform-bar" />
                    {notch && <span className="inform-notch" data-side={notch} />}
                    <span
                      className={`inform-value ${index === 0 ? 'fig-hero fig-hero-sm' : 'fig text-body sm:text-lead'}`}
                      data-inside={share >= VALUE_INSIDE || undefined}
                    >
                      {rate(per90)}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        <div className="inform-axis" aria-hidden="true">
          <span className="inform-unit">
            <span className="axis-chip">
              <BallIcon />
              G+A / 90
              <ArrowRightIcon className="axis-chip-dir" />
            </span>
          </span>
          <div className="inform-axis-scale">
            {ticks.map((t) => (
              <span
                key={t}
                className="tick-chip"
                style={{ left: pct(t, hi, lo) }}
                data-edge={t === hi ? 'end' : undefined}
              >
                {t.toFixed(1)}
              </span>
            ))}
          </div>
        </div>
      </div>

      {active && activeLeader && (
        <FormCard
          id={cardId}
          leader={activeLeader}
          windowLabel={days30 ? 'Now' : 'Last 5'}
          beforeLabel="Before"
          anchor={rows.current.get(active.id) ?? null}
          active={active}
          onOpenProfile={(player) => {
            setActive(null);
            onOpenProfile(player);
          }}
        />
      )}
    </section>
  );
}
