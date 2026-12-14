import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { formatShortClubName } from '../lib/clubs';
import { HOT_FORM, type FormLeader, type FormWindowLine, type InFormBoardData } from '../lib/homeFeed';
import type { Player } from '../types/player';
import { ClubBadge, CREST } from './ClubBadge';
import { ArrowRightIcon, BallIcon, CrosshairIcon, FlameIcon, TrendDownIcon, TrendUpIcon, statIcons, type IconComponent } from './icons';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';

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
const pct = (value: number, max: number) => `${Math.min(100, Math.max(0, (value / max) * 100))}%`;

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

function Stat({ icon: StatIcon, label, value }: { icon: IconComponent; label: string; value: string }) {
  return (
    <div className="inform-stat">
      <dt>
        <StatIcon size={13} />
        {label}
      </dt>
      <dd className="fig">{value}</dd>
    </div>
  );
}

const WINDOW_COLS: Array<{ label: string; icon: IconComponent }> = [
  { label: 'Games', icon: statIcons.games },
  { label: 'Minutes', icon: statIcons.minutes },
  { label: 'Goals', icon: statIcons.goals },
  { label: 'Assists', icon: statIcons.assists },
  { label: 'Average rating', icon: statIcons.rating },
  { label: 'Goals and assists per 90', icon: statIcons.form },
];

function WindowRow({ label, line, tone }: { label: string; line: FormWindowLine; tone: 'now' | 'before' }) {
  const per90 = line.minutes > 0 ? rate(((line.goals + line.assists) / line.minutes) * 90) : '–';
  return (
    <tr className={tone === 'now' ? 'inform-window-now' : undefined}>
      <th scope="row">{label}</th>
      <td>{line.matches}</td>
      <td>{whole(line.minutes)}</td>
      <td>{line.goals}</td>
      <td>{line.assists}</td>
      <td>{decimal(line.rating, 2)}</td>
      <td>{per90}</td>
    </tr>
  );
}

/** The hover card: the player's season in their default competition, then the form windows. */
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
  const { player, prev, change } = leader;
  const flat = change !== null && isFlat(change);
  const rise = change !== null && !flat && change > 0;
  const dip = change !== null && !flat && change < 0;
  const { cardRef, pos } = useCardPosition(anchor, active.x);
  const line = player.line;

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
      <div className="inform-card-head">
        <PlayerAvatar player={player} size={36} />
        <div className="min-w-0">
          <p className="inform-card-name">{player.name}</p>
          <p className="inform-card-meta">
            <ClubBadge squad={player.squad} size={CREST.inline} />
            <span className="truncate">{formatShortClubName(player.squad)}</span>
            {player.pos?.label && <span className="shrink-0">· {player.pos.label}</span>}
          </p>
        </div>
      </div>

      {line && (
        <>
          <p className="section-kicker inform-card-label">Season · {player.compLabel}</p>
          <dl className="inform-stats">
            <Stat icon={statIcons.games} label="Games" value={whole(line.apps)} />
            <Stat icon={statIcons.minutes} label="Minutes" value={whole(line.minutes)} />
            <Stat icon={statIcons.goals} label="Goals" value={whole(line.goals)} />
            <Stat icon={statIcons.assists} label="Assists" value={whole(line.assists)} />
            {line.xg !== null && <Stat icon={CrosshairIcon} label="xG" value={decimal(line.xg)} />}
            {line.xa !== null && <Stat icon={statIcons.creation} label="xA" value={decimal(line.xa)} />}
            {line.shots !== null && <Stat icon={statIcons.shots} label="Shots" value={whole(line.shots)} />}
            {line.rating !== null && <Stat icon={statIcons.rating} label="Rating" value={decimal(line.rating, 2)} />}
          </dl>
        </>
      )}

      <p className="section-kicker inform-card-label">Form · club matches</p>
      <table className="inform-window">
        <thead>
          <tr>
            <td />
            {WINDOW_COLS.map(({ label, icon: ColIcon }) => (
              <th key={label} scope="col">
                <ColIcon size={13} title={label} />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowRow label={windowLabel} line={leader} tone="now" />
          {prev && <WindowRow label={beforeLabel} line={prev} tone="before" />}
        </tbody>
        {change !== null && (
          <tfoot>
            <tr>
              <th scope="row" colSpan={5}>
                Change per 90
              </th>
              <td colSpan={2} className={rise ? 'inform-window-rise' : undefined}>
                {rise && <TrendUpIcon size={13} />}
                {dip && <TrendDownIcon size={13} />}
                {flat ? '0.00' : signed(change)}
              </td>
            </tr>
          </tfoot>
        )}
      </table>

      {active.touch && (
        <button type="button" className="btn btn-secondary btn-sm inform-card-open" onClick={() => onOpenProfile(player)}>
          Profile
          <ArrowRightIcon />
        </button>
      )}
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
  const { leaders, window: span, scaleMax } = board;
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
  const ticks = Array.from({ length: Math.floor(scaleMax) + 1 }, (_, i) => i);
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
            share one scale, and the greenest bar is the leader.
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

      <div className="panel panel-pad inform" style={{ '--inform-scale': scaleMax } as CSSProperties}>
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
            const share = scaleMax > 0 ? per90 / scaleMax : 0;
            const prevShare = prevPer90 !== null && scaleMax > 0 ? prevPer90 / scaleMax : null;
            const notch = prevShare !== null && prevShare > 0.01 ? (prevShare <= share ? 'in' : 'out') : null;
            const rowStyle = {
              '--now': pct(per90, scaleMax),
              '--step': leaders.length > 1 ? index / (leaders.length - 1) : 0,
              '--i': index,
              ...(prevPer90 !== null ? { '--prev': pct(prevPer90, scaleMax) } : null),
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
                style={{ left: pct(t, scaleMax) }}
                data-edge={t === 0 ? 'start' : t === scaleMax ? 'end' : undefined}
              >
                {t}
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
