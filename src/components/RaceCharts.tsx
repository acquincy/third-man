import { Fragment, useMemo, useState } from 'react';
import { ChartScatter, Check, Plus } from 'lucide-react';
import { median } from '../lib/halfway';
import { formatShortClubName } from '../lib/clubs';
import { npGoals, npShots } from '../lib/stats';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';

export type RaceChartId = 'ga' | 'rate' | 'clinical' | 'u21' | 'winners' | 'keepers';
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

function rank(rows: RaceRow[]): RaceRow[] {
  return rows
    .sort((a, b) => {
      if (b.total !== a.total) return b.total - a.total;
      if (b.parts[0] !== a.parts[0]) return b.parts[0] - a.parts[0];
      return a.player.minutes - b.player.minutes;
    });
}

function goalsAndAssists(players: Player[]): RaceRow[] {
  return rank(
    outfield(players)
      .map((player) => {
        const g = player.line.goals;
        const a = player.line.assists;
        return {
          player,
          total: g + a,
          parts: [g, a],
          valueText: fmt(g + a),
          detail: `${fmt(g)} ${g === 1 ? 'goal' : 'goals'} · ${fmt(a)} ${a === 1 ? 'assist' : 'assists'}`,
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

function gapSentence(rows: RaceRow[], lead: string): string {
  const [first, second] = rows;
  if (!first) return '';
  if (!second) return `${first.player.name} ${lead}.`;
  const gap = Math.round(first.total - second.total);
  if (gap <= 0) return `${first.player.name} ${lead}, level with ${second.player.name}.`;
  return `${first.player.name} ${lead}, ${gap} more than ${second.player.name}.`;
}

export const RACE_CHARTS: Record<RaceChartId, RaceChartDef> = {
  ga: {
    id: 'ga',
    tab: 'Goals + assists',
    title: 'Goals + assists',
    question: 'Who is directly producing the most goals?',
    legend: ['Goals', 'Assists'],
    build: goalsAndAssists,
    headline: (rows) =>
      rows[0] ? gapSentence(rows, `has ${rows[0].valueText} goals and assists`) : '',
  },
  rate: {
    id: 'rate',
    tab: 'Deadliest',
    title: 'Minutes per goal',
    question: 'Who scores most often for the time they get on the pitch?',
    qualifier: 'Players with 4+ goals. Longer bar = scores more often.',
    build: (players) =>
      rank(
        outfield(players)
          .filter((p) => p.line.goals >= 4 && p.minutes >= 360)
          .map((player) => {
            const g = player.line.goals;
            const per90 = (g / player.minutes) * 90;
            return {
              player,
              total: per90,
              parts: [per90],
              valueText: `${Math.round(player.minutes / g)} min`,
              detail: `${fmt(g)} goals in ${fmt(player.minutes)} minutes`,
              stats: [
                { label: 'Gls', value: fmt(g) },
                { label: 'Min', value: fmt(player.minutes) },
                { label: 'Min/goal', value: String(Math.round(player.minutes / g)) },
              ],
            };
          })
      ),
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} scores a goal every ${rows[0].valueText.replace(' min', '')} minutes, the fastest rate here.`
        : '',
  },
  clinical: {
    id: 'clinical',
    tab: 'Most clinical',
    title: 'Shots turned into goals',
    question: 'Who needs the fewest shots to score?',
    qualifier: 'Players with 15+ shots and 3+ goals. Penalties are left out of both.',
    build: (players) =>
      rank(
        outfield(players)
          .filter((p) => (npShots(p.line) ?? 0) >= 15 && (npGoals(p.line) ?? 0) >= 3)
          .map((player) => {
            const g = npGoals(player.line) ?? 0;
            const sh = npShots(player.line) ?? 0;
            const pct = (g / sh) * 100;
            return {
              player,
              total: pct,
              parts: [pct],
              valueText: `${Math.round(pct)}%`,
              detail: `${fmt(g)} goals from ${fmt(sh)} shots`,
              stats: [
                { label: 'Gls', value: fmt(g) },
                { label: 'Sh', value: fmt(sh) },
                { label: 'Conv', value: `${Math.round(pct)}%` },
              ],
            };
          })
      ),
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} turns ${rows[0].valueText} of shots into goals (${rows[0].detail}).`
        : '',
  },
  u21: {
    id: 'u21',
    tab: 'Wonderkids',
    title: 'Best 21 and under',
    question: 'Which young players are already delivering goals and assists?',
    legend: ['Goals', 'Assists'],
    qualifier: 'Aged 21 or younger.',
    build: (players) => goalsAndAssists(players.filter((p) => p.age !== null && p.age <= 21)),
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name}${
            rows[0].player.age !== null ? `, ${Math.floor(rows[0].player.age)},` : ''
          } leads the youngsters with ${rows[0].valueText} goals and assists.`
        : '',
  },
  winners: {
    id: 'winners',
    tab: 'Ball winners',
    title: 'Tackles + interceptions',
    question: 'Who wins the ball back the most?',
    legend: ['Tackles', 'Interceptions'],
    build: (players) =>
      rank(
        outfield(players)
          .map((player) => {
            const t = player.line.tackles ?? 0;
            const i = player.line.interceptions ?? 0;
            return {
              player,
              total: t + i,
              parts: [t, i],
              valueText: fmt(t + i),
              detail: `${fmt(t)} tackles · ${fmt(i)} interceptions`,
              stats: [
                { label: 'Tkl', value: fmt(t) },
                { label: 'Int', value: fmt(i) },
                { label: 'Min', value: fmt(player.minutes) },
              ],
            };
          })
          .filter((r) => r.total > 0)
      ),
    headline: (rows) =>
      rows[0] ? `${rows[0].player.name} has won the ball back ${rows[0].valueText} times.` : '',
  },
  keepers: {
    id: 'keepers',
    tab: 'Shot stoppers',
    title: 'Clean sheets',
    question: 'Which goalkeeper shuts teams out most often?',
    qualifier: 'Goalkeepers only. Ties split by save percentage.',
    build: (players) =>
      players
        .filter((p) => p.roleGroup === 'GK' && p.line.cleanSheets !== null)
        .map((player) => {
          const cs = player.line.cleanSheets ?? 0;
          const savePct = player.line.savePct;
          const saves = player.line.saves ?? 0;
          return {
            player,
            total: cs,
            parts: [cs],
            valueText: fmt(cs),
            detail:
              savePct != null
                ? `Saves ${Math.round(savePct)}% of shots faced · ${fmt(saves)} saves`
                : `${fmt(saves)} saves`,
            stats: [
              { label: 'CS', value: fmt(cs) },
              { label: 'Save%', value: savePct != null ? `${Math.round(savePct)}%` : '–' },
              { label: 'Saves', value: fmt(saves) },
            ],
          };
        })
        .filter((r) => r.total > 0)
        .sort((a, b) => {
          if (b.total !== a.total) return b.total - a.total;
          return (b.player.line.savePct ?? 0) - (a.player.line.savePct ?? 0);
        }),
    headline: (rows) =>
      rows[0]
        ? `${rows[0].player.name} has kept ${rows[0].valueText} clean ${
            rows[0].total === 1 ? 'sheet' : 'sheets'
          }, the most here.`
        : '',
  },
};

const TAB_ORDER: Array<{ id: HomeChartTab; label: string }> = [
  ...(['ga', 'rate', 'clinical', 'u21', 'winners', 'keepers'] as const).map((id) => ({
    id,
    label: RACE_CHARTS[id].tab,
  })),
  { id: 'scatter', label: 'Scatter' },
];

export function ChartTabBar({
  active,
  onChange,
}: {
  active: HomeChartTab;
  onChange: (tab: HomeChartTab) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Chart"
      className="flex items-center gap-5 sm:gap-6 border-b border-line overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TAB_ORDER.map(({ id, label }) => {
        const isActive = active === id;
        return (
          <Fragment key={id}>
            {/* The scatter is a different kind of view, so it sits apart */}
            {id === 'scatter' && (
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
