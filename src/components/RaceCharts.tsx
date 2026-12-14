import { useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { median } from '../lib/halfway';
import { formatShortClubName } from '../lib/clubs';
import { metricValue } from '../lib/metrics';
import { metric, npGoals, npShots, npxg } from '../lib/stats';
import type { Player, ScopeKind } from '../types/player';
import { ClubBadge } from './ClubBadge';
import {
  BallIcon,
  BootIcon,
  CheckIcon,
  CrosshairIcon,
  GloveIcon,
  PlusIcon,
  ScatterChartIcon,
  SparkIcon,
  StarIcon,
  TackleIcon,
  type IconComponent,
} from './icons';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';

export type RaceChartId = 'npg' | 'xa' | 'npxg' | 'prevented' | 'winners' | 'u21' | 'ga';
export type HomeChartTab = RaceChartId | 'scatter';

interface RaceRow {
  player: Player;
  /** Drives bar length; higher is always better so the longest bar is first. */
  total: number;
  /** One or two stacked parts that sum to `total`. */
  parts: number[];
  valueText: string;
  detail: string;
  /** Shown in the card that appears when the row is hovered. */
  stats: Array<{ label: string; value: string }>;
}

interface RaceChartDef {
  id: RaceChartId;
  /** The board's name on its tab. */
  tab: string;
  icon: IconComponent;
  title: string;
  /** What the board counts, for the "?" beside its title. */
  about: string;
  /** Names of the stacked parts; omitted for single-measure charts. */
  legend?: [string, string];
  /** Every qualifying player, best first; the chart shows the top ten. */
  build: (players: Player[]) => RaceRow[];
}

const TOP_N = 10;
const outfield = (players: Player[]) => players.filter((p) => p.roleGroup !== 'GK');
const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const one = (n: number) => n.toFixed(1);
const signed = (n: number) => `${n > 0 ? '+' : ''}${n.toFixed(1)}`;
const plural = (n: number, word: string) => `${fmt(n)} ${word}${n === 1 ? '' : 's'}`;

function rank(rows: RaceRow[]): RaceRow[] {
  return rows.sort((a, b) => {
    if (b.total !== a.total) return b.total - a.total;
    if (b.parts[0] !== a.parts[0]) return b.parts[0] - a.parts[0];
    return a.player.minutes - b.player.minutes;
  });
}

/**
 * Goals and assists, stacked. Penalties are left out where the competition's numbers say how
 * many there were; all-competitions totals do not, so there every goal counts.
 */
function goalsAndAssists(players: Player[]): RaceRow[] {
  return rank(
    outfield(players)
      .map((player) => {
        const g = npGoals(player.line) ?? player.line.goals;
        const a = player.line.assists;
        return {
          player,
          total: g + a,
          parts: [g, a],
          valueText: fmt(g + a),
          detail: `${plural(g, 'goal')} · ${plural(a, 'assist')}`,
          stats: [
            { label: 'Gls', value: fmt(g) },
            { label: 'Ast', value: fmt(a) },
            { label: 'Min', value: fmt(player.minutes) },
          ],
        };
      })
      .filter((r) => r.total > 0)
  );
}

const TKL_INT_PADJ = metric('tklIntPadj');

export const RACE_CHARTS: Record<RaceChartId, RaceChartDef> = {
  npg: {
    id: 'npg',
    tab: 'Goals',
    icon: BallIcon,
    title: 'Non-penalty goals',
    about:
      'Goals scored, with penalties left out. Outfield players only.',
    build: (players) =>
      rank(
        outfield(players)
          .map((player) => {
            const g = npGoals(player.line);
            if (g === null || g <= 0) return null;
            const x = npxg(player.line);
            const pens = player.line.penGoals ?? 0;
            return {
              player,
              total: g,
              parts: [g],
              valueText: fmt(g),
              detail: pens > 0 ? `${plural(player.line.goals, 'goal')}, ${fmt(pens)} from the spot` : plural(g, 'goal'),
              stats: [
                { label: 'npG', value: fmt(g) },
                { label: 'npxG', value: x !== null ? one(x) : '–' },
                { label: 'Min', value: fmt(player.minutes) },
              ],
            };
          })
          .filter((r): r is RaceRow => r !== null)
      ),
  },
  xa: {
    id: 'xa',
    tab: 'Creators',
    icon: SparkIcon,
    title: 'Expected assists',
    about:
      'Expected assists (xA): the quality of the chances a player sets up, added together, whether or not they were scored.',
    build: (players) =>
      rank(
        outfield(players)
          .map((player) => {
            const xa = player.line.xa;
            if (xa === null || xa <= 0) return null;
            return {
              player,
              total: xa,
              parts: [xa],
              valueText: one(xa),
              detail: `${plural(player.line.assists, 'assist')} from ${one(xa)} expected`,
              stats: [
                { label: 'xA', value: one(xa) },
                { label: 'Ast', value: fmt(player.line.assists) },
                { label: 'Min', value: fmt(player.minutes) },
              ],
            };
          })
          .filter((r): r is RaceRow => r !== null)
      ),
  },
  npxg: {
    id: 'npxg',
    tab: 'Chances',
    icon: CrosshairIcon,
    title: 'Non-penalty expected goals',
    about:
      "Expected goals (xG) adds up how likely each of a player's shots was to go in. Penalties are left out.",
    build: (players) =>
      rank(
        outfield(players)
          .map((player) => {
            const x = npxg(player.line);
            if (x === null || x <= 0) return null;
            const g = npGoals(player.line);
            const shots = npShots(player.line);
            return {
              player,
              total: x,
              parts: [x],
              valueText: one(x),
              detail: g !== null ? `${plural(g, 'non-penalty goal')} from ${one(x)} expected` : `${one(x)} expected goals`,
              stats: [
                { label: 'npxG', value: one(x) },
                { label: 'npG', value: g !== null ? fmt(g) : '–' },
                { label: 'Sh', value: shots !== null ? fmt(shots) : '–' },
              ],
            };
          })
          .filter((r): r is RaceRow => r !== null)
      ),
  },
  prevented: {
    id: 'prevented',
    tab: 'Shot-stoppers',
    icon: GloveIcon,
    title: 'Goals prevented',
    about:
      'Goalkeepers only. Goals prevented compares goals conceded with the quality of the shots on target faced; above zero means fewer goals let in than those shots were worth.',
    build: (players) =>
      rank(
        players
          .filter((p) => p.roleGroup === 'GK')
          .map((player) => {
            const gp = player.line.goalsPrevented;
            if (gp === null || gp <= 0) return null;
            const savePct = player.line.savePct;
            const conceded = player.line.goalsConceded;
            return {
              player,
              total: gp,
              parts: [gp],
              valueText: signed(gp),
              detail:
                savePct !== null
                  ? `Saves ${Math.round(savePct)}% of shots on target${conceded !== null ? ` · ${fmt(conceded)} conceded` : ''}`
                  : `${signed(gp)} goals prevented`,
              stats: [
                { label: 'Prevented', value: signed(gp) },
                { label: 'Save%', value: savePct !== null ? `${Math.round(savePct)}%` : '–' },
                { label: 'Conceded', value: conceded !== null ? fmt(conceded) : '–' },
              ],
            };
          })
          .filter((r): r is RaceRow => r !== null)
      ),
  },
  winners: {
    id: 'winners',
    tab: 'Ball-winners',
    icon: TackleIcon,
    title: 'Tackles + interceptions per 90',
    about:
      'Tackles plus interceptions per 90 minutes, adjusted for team possession: a side that rarely has the ball gives its players more tackles to make. Players over the minutes bar only.',
    build: (players) =>
      rank(
        outfield(players)
          .filter((p) => p.qualified)
          .map((player) => {
            const v = metricValue(player, TKL_INT_PADJ, 'per90');
            if (v === null || v <= 0) return null;
            const t = player.line.tackles ?? 0;
            const i = player.line.interceptions ?? 0;
            return {
              player,
              total: v,
              parts: [v],
              valueText: v.toFixed(2),
              detail: `${plural(t, 'tackle')} · ${plural(i, 'interception')} in ${fmt(player.minutes)} minutes`,
              stats: [
                { label: 'Tkl', value: fmt(t) },
                { label: 'Int', value: fmt(i) },
                { label: 'Min', value: fmt(player.minutes) },
              ],
            };
          })
          .filter((r): r is RaceRow => r !== null)
      ),
  },
  u21: {
    id: 'u21',
    tab: 'Wonderkids',
    icon: StarIcon,
    title: '21 and under',
    about:
      'Goals plus assists for players aged 21 or younger. Penalties are left out of the goals where the competition records them.',
    legend: ['Goals', 'Assists'],
    build: (players) => goalsAndAssists(players.filter((p) => p.age !== null && p.age <= 21)),
  },
  ga: {
    id: 'ga',
    tab: 'Goals + assists',
    icon: BootIcon,
    title: 'Goals + assists',
    about:
      'Goals plus assists. Penalties are left out of the goals where the competition records them; all-competitions totals do not, so there every goal counts.',
    legend: ['Goals', 'Assists'],
    build: goalsAndAssists,
  },
};

/**
 * Boards that read all-competitions totals under All competitions. Those totals carry goals,
 * assists and ratings only, so every other board (and the scatter) reads League + Champions
 * League combined there.
 */
export const ALL_COMPS_BOARDS: readonly HomeChartTab[] = ['ga', 'u21'];

/** The boards for a kind of competition, the scatter first. */
export function chartTabsFor(scope: ScopeKind): HomeChartTab[] {
  return scope === 'all'
    ? ['scatter', 'ga', 'npg', 'xa', 'npxg', 'prevented', 'winners', 'u21']
    : ['scatter', 'npg', 'xa', 'npxg', 'prevented', 'winners', 'u21'];
}


/** The element IndexView renders the chosen board into, and the tab that labels it. */
export const CHART_PANEL_ID = 'leaderboard-panel';
export const chartTabDomId = (tab: HomeChartTab) => `leaderboard-tab-${tab}`;

const tabMeta = (id: HomeChartTab): { label: string; Icon: IconComponent } =>
  id === 'scatter'
    ? { label: 'Scatter', Icon: ScatterChartIcon }
    : { label: RACE_CHARTS[id].tab, Icon: RACE_CHARTS[id].icon };

/**
 * The boards as one group of named tabs. Left and right arrows, Home and End move between
 * them; only the chosen tab is in the page's tab order.
 */
export function ChartTabBar({
  active,
  tabs,
  onChange,
}: {
  active: HomeChartTab;
  tabs: HomeChartTab[];
  onChange: (tab: HomeChartTab) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const at = tabs.indexOf(active);
    let next = -1;
    if (event.key === 'ArrowRight') next = (at + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (at - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    if (next < 0) return;
    event.preventDefault();
    const id = tabs[next];
    onChange(id);
    listRef.current?.querySelector<HTMLButtonElement>(`#${chartTabDomId(id)}`)?.focus();
  };

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="Leaderboards"
      aria-orientation="horizontal"
      onKeyDown={onKeyDown}
      className="tabs chart-tabs"
    >
      {tabs.map((id) => {
        const { label, Icon } = tabMeta(id);
        const isActive = active === id;
        return (
          <button
            key={id}
            id={chartTabDomId(id)}
            type="button"
            role="tab"
            aria-selected={isActive}
            aria-controls={CHART_PANEL_ID}
            tabIndex={isActive ? 0 : -1}
            onClick={() => onChange(id)}
            className="tab"
          >
            <Icon />
            {label}
          </button>
        );
      })}
    </div>
  );
}

// Parts of one bar share a colour and differ by strength, so hue stays
// free to mean one thing: yellow is the leading row.
const PART_OPACITY = [1, 0.45];

interface RaceChartProps {
  chart: RaceChartId;
  players: Player[];
  compareTray: Player[];
  onOpenProfile: (player: Player) => void;
  onToggleCompare: (player: Player) => void;
  loading?: boolean;
}

/**
 * A ranked top-10 bar chart: rank, player, one bar, one number. The longest bar is always the
 * best, and stacked charts show how the total is made up.
 */
export function RaceChart({
  chart,
  players,
  compareTray,
  onOpenProfile,
  onToggleCompare,
  loading = false,
}: RaceChartProps) {
  const def = RACE_CHARTS[chart];
  const field = useMemo(() => def.build(players), [def, players]);
  const rows = useMemo(() => field.slice(0, TOP_N), [field]);
  const max = rows.length > 0 ? Math.max(...rows.map((r) => r.total)) : 1;
  // Halfway line: the median of everyone who qualifies, not just the ten shown.
  const fieldMedianPct =
    field.length > TOP_N ? (median(field.map((r) => r.total)) / max) * 100 : null;
  const selected = useMemo(() => new Set(compareTray.map((p) => p.id)), [compareTray]);
  // The stats card trails the cursor, as it does on the scatter's dots.
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const hoveredRow = hover ? rows.find((r) => r.player.id === hover.id) ?? null : null;
  const Icon = def.icon;

  return (
    <div className="panel race-chart min-w-0">
      <div className="race-head">
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="section-title section-title-sm flex items-center gap-2 min-w-0">
            <Icon size={18} className="text-ink-3 shrink-0" />
            <span className="min-w-0">{def.title}</span>
          </h3>
          <InfoPopover title={def.title} align="left">
            <p>{def.about}</p>
            <p>
              The ten highest are shown, best first.
              {def.legend &&
                ` The solid part of a bar is ${def.legend[0].toLowerCase()}, the faint part ${def.legend[1].toLowerCase()}.`}
              {fieldMedianPct !== null &&
                ' The dashed line is the median of every player who qualifies, not only these ten.'}
            </p>
          </InfoPopover>
        </div>

        {def.legend && (
          <div className="race-legend" aria-hidden="true">
            {def.legend.map((name, i) => (
              <span key={name} className="inline-flex items-center gap-1.5">
                <span className="race-legend-key" style={{ opacity: PART_OPACITY[i] }} />
                {name}
              </span>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="px-4 sm:px-6 py-16 text-center text-meta text-ink-4">Loading players…</div>
      ) : rows.length === 0 ? (
        <div className="px-4 sm:px-6 py-16 text-center text-body text-ink-3">
          No players with the current filters
        </div>
      ) : (
        <ol className="race-rows">
          {rows.map((row, index) => {
            const isSelected = selected.has(row.player.id);
            const widthPct = Math.max(3, (row.total / max) * 100);
            // A unit ("54 min") is set small beside the figure so it never wraps.
            const unit = row.valueText.match(/^(\S+) (\D+)$/);
            return (
              <li
                key={row.player.id}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') {
                    setHover({ id: row.player.id, x: e.clientX, y: e.clientY });
                  }
                }}
                onPointerLeave={() => setHover(null)}
                className={`race-row group ${index === 0 ? 'race-row-lead' : ''}`}
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(row.player)}
                  aria-label={`${index + 1}. ${row.player.name}, ${formatShortClubName(row.player.squad)}. ${row.detail}. Open profile`}
                  className="race-player"
                >
                  <span className="race-rank">{index + 1}</span>
                  <PlayerAvatar player={row.player} size={32} />
                  <span className="min-w-0">
                    <span className="block text-body font-semibold leading-tight text-ink group-hover:text-white truncate">
                      {row.player.name}
                    </span>
                    <span className="flex items-center gap-1 text-meta text-ink-4 mt-0.5 min-w-0">
                      <ClubBadge squad={row.player.squad} size={11} />
                      <span className="truncate">{formatShortClubName(row.player.squad)}</span>
                    </span>
                  </span>
                </button>

                <div aria-hidden="true" className="race-track">
                  <div className="race-bar" style={{ transform: `scaleX(${widthPct / 100})` }}>
                    {row.parts.map((part, i) =>
                      part > 0 ? (
                        <span
                          key={i}
                          className="h-full bg-current"
                          style={{ flexGrow: part, flexBasis: 0, opacity: PART_OPACITY[i] }}
                        />
                      ) : null
                    )}
                  </div>
                  {fieldMedianPct !== null && (
                    <span className="halfway-line race-median" style={{ left: `${fieldMedianPct}%` }} />
                  )}
                </div>

                <span className="race-value">
                  {unit ? (
                    <>
                      {unit[1]}
                      <span className="font-sans text-meta font-medium text-ink-4 ml-1">{unit[2]}</span>
                    </>
                  ) : (
                    row.valueText
                  )}
                </span>

                <button
                  type="button"
                  onClick={() => onToggleCompare(row.player)}
                  aria-pressed={isSelected}
                  aria-label={
                    isSelected
                      ? `Remove ${row.player.name} from comparison`
                      : `Add ${row.player.name} to comparison`
                  }
                  title={isSelected ? 'Remove from comparison' : 'Add to comparison'}
                  className={`btn btn-ghost btn-icon btn-sm ${isSelected ? 'text-signal' : ''}`}
                >
                  {isSelected ? <CheckIcon /> : <PlusIcon />}
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {hover && hoveredRow && (
        <div
          aria-hidden="true"
          style={{
            left: hover.x > window.innerWidth - 260 ? hover.x - 238 : hover.x + 14,
            top: Math.max(8, Math.min(window.innerHeight - 130, hover.y + 14)),
          }}
          className="chart-tip pointer-events-none fixed z-50 w-56"
        >
          <div className="flex items-center gap-2.5">
            <PlayerAvatar player={hoveredRow.player} size={40} />
            <div className="min-w-0 flex-1">
              <div className="text-body font-semibold text-ink truncate">{hoveredRow.player.name}</div>
              <div className="text-meta text-ink-3 truncate">
                {formatShortClubName(hoveredRow.player.squad)} · {hoveredRow.player.roleGroup}
              </div>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-line grid grid-cols-3 gap-2 text-meta tabular-nums">
            {hoveredRow.stats.map((stat, i) => (
              <div key={stat.label} className={i === 2 ? 'text-right' : undefined}>
                <div className="text-ink-4">{stat.label}</div>
                <div className={i === 2 ? 'text-ink-3' : 'text-ink font-medium'}>{stat.value}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
