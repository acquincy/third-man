import { Fragment, useMemo, useState } from 'react';
import { ChartScatter, Check, Plus } from 'lucide-react';
import { median } from '../lib/halfway';
import { formatShortClubName } from '../lib/clubs';
import { metricValue } from '../lib/metrics';
import { metric, npGoals, npShots, npxg } from '../lib/stats';
import type { Player, ScopeKind } from '../types/player';
import { ClubBadge } from './ClubBadge';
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
  tab: string;
  title: string;
  question: string;
  /** Names of the stacked parts; omitted for single-measure charts. */
  legend?: [string, string];
  qualifier?: string;
  /** Every qualifying player, best first; the chart shows the top ten. */
  build: (players: Player[]) => RaceRow[];
  headline: (rows: RaceRow[]) => string;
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
    title: 'Non-penalty goals',
    question: 'Who scores the most without the help of the penalty spot?',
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
    headline: (rows) => {
      const [first, second] = rows;
      if (!first) return '';
      if (!second) return `${first.player.name} has ${first.valueText} non-penalty goals.`;
      const gap = Math.round(first.total - second.total);
      return gap > 0
        ? `${first.player.name} has ${first.valueText} non-penalty goals, ${gap} more than ${second.player.name}.`
        : `${first.player.name} and ${second.player.name} are level on ${first.valueText} non-penalty goals.`;
    },
  },
  xa: {
    id: 'xa',
    tab: 'Creators',
    title: 'Expected assists',
    question: 'Whose passes should have led to the most goals?',
    qualifier: 'Expected assists (xA) counts the quality of the chances a player sets up, whether or not they are scored.',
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
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} has set up chances worth ${rows[0].valueText} goals, and has ${plural(rows[0].player.line.assists, 'assist')} to show for it.`
        : '',
  },
  npxg: {
    id: 'npxg',
    tab: 'Chances',
    title: 'Non-penalty expected goals',
    question: 'Who gets on the end of the best chances?',
    qualifier: 'Expected goals (xG) adds up how likely each shot was to go in. Penalties are left out.',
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
    headline: (rows) => {
      const first = rows[0];
      if (!first) return '';
      const g = npGoals(first.player.line);
      return g !== null
        ? `${first.player.name} has had chances worth ${first.valueText} goals and scored ${fmt(g)} of them.`
        : `${first.player.name} has had chances worth ${first.valueText} goals.`;
    },
  },
  prevented: {
    id: 'prevented',
    tab: 'Shot-stoppers',
    title: 'Goals prevented',
    question: 'Which goalkeeper has saved the most goals a keeper would normally concede?',
    qualifier:
      'Goalkeepers only. Goals prevented compares goals conceded with the quality of the shots on target faced.',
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
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} has conceded ${one(rows[0].total)} fewer goals than the shots faced were worth.`
        : '',
  },
  winners: {
    id: 'winners',
    tab: 'Ball-winners',
    title: 'Tackles + interceptions per 90',
    question: 'Who wins the ball back most often, allowing for how much their team has it?',
    qualifier:
      'Per 90 minutes, adjusted for team possession: a side that rarely has the ball gives its players more tackles to make. Players over the minutes bar only.',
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
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} makes ${rows[0].valueText} possession-adjusted tackles and interceptions every 90 minutes.`
        : '',
  },
  u21: {
    id: 'u21',
    tab: 'Wonderkids',
    title: 'Best 21 and under',
    question: 'Which young players are already delivering goals and assists?',
    legend: ['Goals', 'Assists'],
    qualifier: 'Aged 21 or younger. Penalties are left out of the goals where the competition records them.',
    build: (players) => goalsAndAssists(players.filter((p) => p.age !== null && p.age <= 21)),
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name}${
            rows[0].player.age !== null ? `, ${Math.floor(rows[0].player.age)},` : ''
          } leads the youngsters with ${rows[0].valueText} goals and assists.`
        : '',
  },
  ga: {
    id: 'ga',
    tab: 'Goals + assists',
    title: 'Goals + assists',
    question: 'Who is directly producing the most goals?',
    legend: ['Goals', 'Assists'],
    build: goalsAndAssists,
    headline: (rows) => {
      const [first, second] = rows;
      if (!first) return '';
      const gap = second ? Math.round(first.total - second.total) : 0;
      return gap > 0 && second
        ? `${first.player.name} has ${first.valueText} goals and assists, ${gap} more than ${second.player.name}.`
        : `${first.player.name} has ${first.valueText} goals and assists.`;
    },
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

export function ChartTabBar({
  active,
  tabs,
  onChange,
}: {
  active: HomeChartTab;
  tabs: HomeChartTab[];
  onChange: (tab: HomeChartTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Leaderboard"
      className="flex items-center gap-5 sm:gap-6 border-b border-line overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {tabs.map((id, i) => {
        const label = id === 'scatter' ? 'Scatter' : RACE_CHARTS[id].tab;
        const isActive = active === id;
        return (
          <Fragment key={id}>
            {/* The scatter is a different kind of view, so a rule sets it apart from the boards */}
            {id === 'scatter' && i > 0 && (
              <span aria-hidden="true" className="w-px h-4 bg-line-strong shrink-0" />
            )}
            <button
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onChange(id)}
              aria-label={id === 'scatter' ? 'Scatter chart' : undefined}
              title={id === 'scatter' ? 'Scatter chart' : undefined}
              className={
                id === 'scatter'
                  ? `inline-flex items-center h-11 sm:h-10 -mb-px px-1 border-b-2 shrink-0 transition-[color,filter,border-color] duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-t-sm ${
                      isActive
                        ? 'border-signal text-signal drop-shadow-[0_0_6px_rgba(245,215,0,0.75)]'
                        : 'border-transparent text-signal/55 hover:text-signal hover:drop-shadow-[0_0_6px_rgba(245,215,0,0.75)]'
                    }`
                  : `inline-flex items-center h-11 sm:h-10 -mb-px border-b-2 text-body font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-t-sm ${
                      isActive
                        ? 'border-ink text-ink'
                        : 'border-transparent text-ink-3 hover:text-ink'
                    }`
              }
            >
              {id === 'scatter' ? (
                <ChartScatter className="w-[18px] h-[18px]" strokeWidth={2} aria-hidden="true" />
              ) : (
                label
              )}
            </button>
            {id === 'scatter' && i < tabs.length - 1 && (
              <span aria-hidden="true" className="w-px h-4 bg-line-strong shrink-0" />
            )}
          </Fragment>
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
 * A ranked top-10 bar chart with a one-line takeaway above it. Longest bar is
 * always the best, every bar carries its number, and stacked charts show how
 * the total is made up.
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
  const headline = def.headline(rows);
  // The stats card trails the cursor, as it does on the scatter's dots.
  const [hover, setHover] = useState<{ id: string; x: number; y: number } | null>(null);
  const hoveredRow = hover ? rows.find((r) => r.player.id === hover.id) ?? null : null;

  return (
    <div
      role="tabpanel"
      aria-label={def.title}
      className="bg-surface border border-line rounded-2xl overflow-hidden min-w-0"
    >
      <div className="px-4 sm:px-6 pt-5 pb-4 border-b border-line">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0">
            <h3 className="text-title font-medium text-ink">
              {def.title}
            </h3>
            <p className="text-body text-ink-3 mt-1.5">{def.question}</p>
          </div>

          {def.legend && (
            <div className="flex items-center gap-4 text-xs text-ink-2 shrink-0 pt-1">
              {def.legend.map((name, i) => (
                <span key={name} className="inline-flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className="w-2.5 h-2.5 rounded-[3px] bg-ink-2"
                    style={{ opacity: PART_OPACITY[i] }}
                  />
                  {name}
                </span>
              ))}
            </div>
          )}
        </div>

        {headline && !loading && (
          <p className="mt-4 pl-3 border-l-2 border-signal text-lead sm:text-lead font-semibold text-ink leading-snug">
            {headline}
          </p>
        )}
      </div>

      {loading ? (
        <div className="px-4 sm:px-6 py-16 text-center text-xs text-ink-4">Loading players…</div>
      ) : rows.length === 0 ? (
        <div className="px-4 sm:px-6 py-16 text-center text-body text-ink-3">
          No players meet this chart&apos;s minimum with the current filters.
        </div>
      ) : (
        <ol className="px-2 sm:px-4 py-2">
          {rows.map((row, index) => {
            const isSelected = selected.has(row.player.id);
            const widthPct = Math.max(3, (row.total / max) * 100);
            return (
              <li
                key={row.player.id}
                onPointerMove={(e) => {
                  if (e.pointerType === 'mouse') {
                    setHover({ id: row.player.id, x: e.clientX, y: e.clientY });
                  }
                }}
                onPointerLeave={() => setHover(null)}
                className="group flex flex-wrap sm:flex-nowrap items-center gap-x-2.5 sm:gap-x-3 gap-y-1.5 px-2 py-2 sm:py-1.5 rounded-lg hover:bg-raised/70 transition-colors duration-150"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile(row.player)}
                  aria-label={`${row.player.name}, ${formatShortClubName(row.player.squad)}. ${row.detail}. Open profile`}
                  className="flex items-center gap-2.5 min-w-0 flex-1 sm:flex-none sm:w-70 min-h-10 text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <span className="text-meta text-ink-4 tabular-nums w-5 shrink-0">
                    {index + 1}
                  </span>
                  <PlayerAvatar player={row.player} size={32} />
                  <span className="min-w-0">
                    <span
                      className={`block text-ink group-hover:text-white truncate ${
                        index === 0
                          ? 'font-editorial text-title leading-none'
                          : 'text-body font-semibold leading-tight'
                      }`}
                    >
                      {row.player.name}
                    </span>
                    <span className="flex items-center gap-1 text-meta text-ink-4 mt-0.5 min-w-0">
                      <ClubBadge squad={row.player.squad} size={11} />
                      <span className="truncate">{formatShortClubName(row.player.squad)}</span>
                    </span>
                  </span>
                </button>

                <div
                  aria-hidden="true"
                  className="order-last sm:order-none basis-full sm:basis-0 sm:flex-1 pl-18 sm:pl-0 min-w-0"
                >
                  <div className="relative">
                    <div
                      className={`flex w-full origin-left transition-transform duration-300 ease-out motion-reduce:transition-none ${
                        index === 0 ? 'h-5 text-signal' : 'h-3.5 text-ink-3'
                      }`}
                      style={{ transform: `scaleX(${widthPct / 100})` }}
                    >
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
                      <span
                        className="halfway-line absolute -inset-y-1 sm:-inset-y-4 w-0 pointer-events-none"
                        style={{ left: `${fieldMedianPct}%` }}
                      />
                    )}
                  </div>
                </div>

                <span
                  className={`font-editorial leading-none text-ink w-14 sm:w-20 text-right whitespace-nowrap shrink-0 ${
                    index === 0 ? 'text-figure sm:text-name' : 'text-title'
                  }`}
                >
                  {(() => {
                    // A unit ("54 min") is set small beside the figure so it never wraps.
                    const unit = row.valueText.match(/^(\S+) (\D+)$/);
                    if (!unit) return row.valueText;
                    return (
                      <>
                        {unit[1]}
                        <span className="font-sans text-meta font-medium text-ink-3 ml-1">
                          {unit[2]}
                        </span>
                      </>
                    );
                  })()}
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
                  className={`w-10 h-10 sm:w-8 sm:h-8 inline-flex items-center justify-center rounded-lg border shrink-0 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                    isSelected
                      ? 'bg-raised border-line-strong text-signal'
                      : 'border-line text-ink-3 hover:text-ink hover:border-line-strong'
                  }`}
                >
                  {isSelected ? (
                    <Check className="w-4 h-4" strokeWidth={2} />
                  ) : (
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                  )}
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
            left:
              hover.x > window.innerWidth - 260 ? hover.x - 238 : hover.x + 14,
            top: Math.max(8, Math.min(window.innerHeight - 150, hover.y + 14)),
          }}
          className="pointer-events-none fixed z-50 w-56 px-3 py-2.5 bg-sunken border border-line-strong rounded-xl shadow-[0_10px_28px_rgba(0,0,0,0.6)]"
        >
          <div className="flex items-center gap-2.5">
            <PlayerAvatar player={hoveredRow.player} size={40} />
            <div className="min-w-0 flex-1">
              <div className="text-xs font-medium text-ink truncate">{hoveredRow.player.name}</div>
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
          <div className="mt-1.5 text-meta text-signal">Click name for profile</div>
        </div>
      )}

      {(fieldMedianPct !== null || def.qualifier) && (
        <div className="px-4 sm:px-6 py-3 border-t border-line-soft text-xs text-ink-4">
          {fieldMedianPct !== null && (
            <>
              <span aria-hidden="true" className="halfway-key mr-1.5" />
              Median line for all {def.qualifier ? 'qualifying ' : ''}players.{' '}
            </>
          )}
          {def.qualifier}
        </div>
      )}
    </div>
  );
}
