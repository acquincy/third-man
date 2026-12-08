import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Share, X } from 'lucide-react';
import type {
  ExportCardPayload,
  ProfileHeadlineStat,
  ProfileRadarAxis,
} from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/clubs';
import {
  DISPLAY_METRICS,
  GROUP_NAME,
  formatMetric,
  isFact,
  metricLabel,
  metricValue,
  profileSections,
  radarLabel,
} from '../lib/metrics';
import {
  HEADLINE_BY_GROUP,
  METRICS_BY_ID,
  RADAR_BY_GROUP,
  formatValue,
  percentileIn,
  tierFor,
  type CompKey,
  type MetricDef,
} from '../lib/stats';
import {
  canRankAgainstBig5,
  compLabelOf,
  getCompareSuggestions,
  peerLabelFor,
  peerLeaguePhrase,
  poolFor,
  roleScoreOf,
  scopeKindOf,
  viewIn,
  type PoolChoice,
} from '../services/playerRepository';
import type { MetricEvaluation, PercentileProfile, Player, StatMode } from '../types/player';
import { getMinutesBreakdown } from '../lib/minutes';
import { buildClaim, posterField } from '../lib/poster';
import { ClubBadge } from './ClubBadge';
import { FormStrip } from './FormStrip';
import { PlayerAvatar } from './PlayerAvatar';
import { CopyLinkButton, PosterCrest, PosterCutout } from './Poster';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';
import { Segmented } from './Segmented';
import { VsEmblemIcon } from './VsEmblemIcon';

interface ProfileViewProps {
  /** The player's default view. */
  player: Player;
  /** The competition on screen. */
  comp: CompKey;
  onSelectComp: (comp: CompKey) => void;
  onOpenProfile: (player: Player) => void;
  onComparePlayer: (player: Player, opponent?: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

/**
 * Percentile bar colour, by tier: yellow for elite (90+), off-white for strong (70–89), grey
 * for average (30–69) and red for weak (under 30).
 */
function percentileBarClass(percentile: number | null): string {
  switch (tierFor(percentile)) {
    case 'elite':
      return 'bg-signal';
    case 'strong':
      return 'bg-ink-2';
    case 'average':
      return 'bg-neutral-bar';
    case 'weak':
      return 'bg-low';
    default:
      return 'bg-bar';
  }
}

function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

export function ProfileView({
  player: basePlayer,
  comp,
  onSelectComp,
  onOpenProfile,
  onComparePlayer,
  onExportCard,
}: ProfileViewProps) {
  // Everything below reads the player in the chosen competition.
  const player = useMemo(() => viewIn(basePlayer, comp) ?? basePlayer, [basePlayer, comp]);
  const scopeKind = scopeKindOf(player.comp);
  /** All competitions has goals, assists and ratings only, so nothing there is ranked. */
  const ranked = scopeKind !== 'all';
  const minutesWord = scopeKind === 'ucl' ? 'Champions League' : 'league';

  // Counts read most naturally as season totals; rankings are always per 90 either way.
  const [mode, setMode] = useState<StatMode>('total');
  // Players outside the big five are ranked in their own league unless asked otherwise.
  const [against, setAgainst] = useState<PoolChoice>('own');
  const poolToggle = canRankAgainstBig5(player);
  const poolChoice: PoolChoice = poolToggle ? against : 'own';
  const [compareOpen, setCompareOpen] = useState(false);
  const [hoveredMetricId, setHoveredMetricId] = useState<string | null>(null);
  const [tappedMetricId, setTappedMetricId] = useState<string | null>(null);
  const [rankInfoOpen, setRankInfoOpen] = useState(false);
  const [shapeInfoOpen, setShapeInfoOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const performanceCardRef = useRef<HTMLDivElement | null>(null);
  const rankInfoRef = useRef<HTMLDivElement | null>(null);
  const shapeInfoRef = useRef<HTMLDivElement | null>(null);

  // The player's peers: their position, in the big five, their own league or the Champions League.
  const pool = useMemo(() => poolFor(player, poolChoice), [player, poolChoice]);
  const peerLabel = useMemo(() => peerLabelFor(player, pool, poolChoice), [player, pool, poolChoice]);
  const comparePeers = useMemo(
    () => getCompareSuggestions(ranked ? player : basePlayer),
    [player, basePlayer, ranked]
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setIsMobileViewport(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    setHoveredMetricId(null);
    setTappedMetricId(null);
    setRankInfoOpen(false);
    setShapeInfoOpen(false);
    setCompareOpen(false);
    setAgainst('own');
  }, [player.id]);

  useEffect(() => {
    if (!tappedMetricId) return;
    const handleOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (performanceCardRef.current && !performanceCardRef.current.contains(target)) {
        setTappedMetricId(null);
        return;
      }
      if (!target.closest('[data-perf-row="true"]')) {
        setTappedMetricId(null);
      }
    };
    document.addEventListener('pointerdown', handleOutsidePointerDown);
    return () => document.removeEventListener('pointerdown', handleOutsidePointerDown);
  }, [tappedMetricId]);

  useEffect(() => {
    if (!rankInfoOpen) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (rankInfoRef.current && target && !rankInfoRef.current.contains(target)) {
        setRankInfoOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setRankInfoOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [rankInfoOpen]);

  useEffect(() => {
    if (!shapeInfoOpen) return;
    const handleOutside = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (shapeInfoRef.current && target && !shapeInfoRef.current.contains(target)) {
        setShapeInfoOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShapeInfoOpen(false);
    };
    document.addEventListener('pointerdown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [shapeInfoOpen]);

  const evaluateMetric = (def: MetricDef): MetricEvaluation => {
    const value = metricValue(player, def, mode);
    // Plain facts (shots, cards, saves) are shown but never ranked.
    const percentile = isFact(def) ? null : percentileIn(pool, def.id, player.ctx);
    return {
      metric: def,
      value,
      formattedValue: formatMetric(value, def, mode),
      percentile,
      peerMedian: pool.medians[def.id] ?? null,
      peerCount: pool.distributions[def.id]?.length ?? 0,
      tier: tierFor(percentile),
    };
  };

  // Fixed section and row order; a row is left out only when FotMob has no number for it.
  const categoryEvaluations = useMemo(() => {
    return profileSections(player.roleGroup)
      .map((cat) => ({
        ...cat,
        rows: cat.metricIds
          .map((id) => DISPLAY_METRICS[id])
          .filter((def): def is MetricDef => Boolean(def))
          .map((def) => evaluateMetric(def))
          .filter((ev) => ev.value !== null && Number.isFinite(ev.value)),
      }))
      .filter((cat) => cat.rows.length > 0);
  }, [player, mode, pool]);

  // Shape profile radar: the position's radar axes from the catalog, as per-90 percentiles.
  const radarPoints: RadarAxisPoint[] = useMemo(() => {
    const points = RADAR_BY_GROUP[player.roleGroup].map((id) => {
      const def = METRICS_BY_ID[id];
      const ev = evaluateMetric(def);
      return {
        id,
        shortLabel: def.short,
        label: radarLabel(def),
        pctA: ev.percentile,
        valA: ev.formattedValue,
      };
    });
    // FotMob publishes fewer Champions League stats; an axis with nothing to plot is dropped.
    const plotted = points.filter((pt) => pt.pctA !== null);
    return scopeKind === 'ucl' && plotted.length >= 3 ? plotted : points;
  }, [player, mode, pool, scopeKind]);

  // The three stats this position is judged on first, with their percentiles. All competitions
  // has no such stats, so it leads with what the match log does carry.
  const headline = useMemo(() => {
    if (!ranked) {
      const { line } = player;
      const rating = { label: 'Average rating', value: formatValue(line.rating, 'decimal2'), percentile: null };
      const plain = (label: string, n: number) => ({ label, value: n.toLocaleString('en-US'), percentile: null });
      return player.roleGroup === 'GK'
        ? [plain('Player of the match', player.allx?.potm ?? 0), plain('Yellow cards', line.yellow), rating]
        : [plain('Goals', line.goals), plain('Assists', line.assists), rating];
    }
    // The position's headline stats; where FotMob has no number for one (the Champions League
    // has no aerials, for instance) the next radar stat with a number steps in.
    const preferred = HEADLINE_BY_GROUP[player.roleGroup];
    const candidates = [...new Set([...preferred, ...RADAR_BY_GROUP[player.roleGroup]])];
    const withValue = candidates.filter((id) => metricValue(player, METRICS_BY_ID[id], 'total') !== null);
    const ids = [...new Set([...withValue, ...preferred])].slice(0, preferred.length);
    return ids.map((id) => {
      const def = METRICS_BY_ID[id];
      const value = metricValue(player, def, 'total');
      return {
        label: metricLabel(def, 'total'),
        value: formatMetric(value, def, 'total'),
        percentile: percentileIn(pool, id, player.ctx),
      };
    });
  }, [player, pool, ranked]);
  const headlineStats: ProfileHeadlineStat[] = headline.map(({ label, value }) => ({ label, value }));
  const headlinePercentiles = headline.map((h) => h.percentile);

  const exportProfile: PercentileProfile = useMemo(
    () => ({
      player,
      roleGroup: player.roleGroup,
      mode,
      minMinutes: player.minMinutes,
      peerCount: pool.size,
      peerLabel,
      meetsThreshold: player.qualified,
      evaluations: categoryEvaluations.flatMap((c) => c.rows),
      averagePercentile: roleScoreOf(player),
    }),
    [categoryEvaluations, player, mode, pool, peerLabel]
  );

  const exportRadarAxes: ProfileRadarAxis[] = useMemo(() => {
    const topIds = new Set(
      [...radarPoints]
        .filter((p) => p.pctA !== null)
        .sort((a, b) => (b.pctA ?? 0) - (a.pctA ?? 0))
        .slice(0, 3)
        .map((p) => p.id)
    );
    return radarPoints.map((pt) => ({
      label: pt.label,
      shortLabel: pt.shortLabel,
      pct: pt.pctA,
      value: pt.valA,
      isTop: topIds.has(pt.id),
    }));
  }, [radarPoints]);

  const field = useMemo(() => posterField(player.squad), [player.squad]);

  const shapePopoverContent = (
    <>
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <h3 className="text-body font-semibold text-ink">Shape profile</h3>
        <button
          type="button"
          onClick={() => setShapeInfoOpen(false)}
          aria-label="Close shape profile explanation"
          className="w-11 h-11 sm:w-7 sm:h-7 -mt-2 -mr-2 sm:-mt-1 sm:-mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
        >
          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
        </button>
      </div>
      <p className="text-xs leading-relaxed text-ink-2">
        The shape profile highlights a player&apos;s statistical strengths and weaknesses compared
        with similar players.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        Each stat is adjusted to a per-90 basis and covers matches from the 2026/27 season so far.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        Players are compared with positional peers across {peerLeaguePhrase(player, poolChoice)} and placed
        into a percentile ranking. For example, a player in the 90th percentile for non-penalty
        goals scores more per 90 than 90% of players in his position. Peers need at least{' '}
        {player.minMinutes.toLocaleString('en-US')} {minutesWord} minutes to count.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        The brightest axes mark the player&apos;s three strongest areas.
      </p>
    </>
  );

  const rankPopoverContent = (
    <>
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <h3 className="text-body font-semibold text-ink">How to read the bars</h3>
        <button
          type="button"
          onClick={() => setRankInfoOpen(false)}
          aria-label="Close rank explanation"
          className="w-11 h-11 sm:w-7 sm:h-7 -mt-2 -mr-2 sm:-mt-1 sm:-mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
        >
          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
        </button>
      </div>
      <p className="text-xs leading-relaxed text-ink-2">
        Each bar shows how a player ranks against other {peerLabel}. Bars grow from the dashed
        halfway line, which marks the median player: right is above, left is below.
      </p>
      <p className="text-xs leading-relaxed text-ink-2 mt-2">
        Yellow is elite (90th percentile and up), white is strong (70th to 89th), grey is average
        and red is weak (below the 30th). Shots, saves and cards are plain counts with no ranking.
      </p>
      <p className="text-meta leading-relaxed text-ink-3 mt-2.5">
        Rankings use per-90 rates, so playing time doesn&apos;t skew them, even when you&apos;re
        viewing season totals.
      </p>
    </>
  );

  // The player's best real ranking, as the headline of the page and of the card.
  const minutes = useMemo(() => getMinutesBreakdown(player), [player]);
  const claim = useMemo(
    () => buildClaim(categoryEvaluations.flatMap((c) => c.rows), peerLabel, player.qualified),
    [categoryEvaluations, peerLabel, player.qualified]
  );

  // Share is the primary action; Compare leads to VS with the opponent slot open.
  const heroActions = (
    <>
      {ranked && (
      <button
        type="button"
        onClick={() => {
          onExportCard({
            kind: 'profile',
            profile: exportProfile,
            headlineStats,
            radarAxes: exportRadarAxes,
            claim,
          });
        }}
        aria-label="Share card"
        title="Share card"
        className="inline-flex items-center justify-center size-11 shrink-0 text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 disabled:opacity-40 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      >
        <Share className="w-[18px] h-[18px]" strokeWidth={2} />
      </button>
      )}

      <button
        type="button"
        onClick={() => onComparePlayer(player)}
        className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 h-11 px-4 text-body font-medium text-ink bg-surface hover:bg-raised border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      >
        <VsEmblemIcon width={26} height={15} className="shrink-0" />
        <span>Compare</span>
      </button>

      <CopyLinkButton />
    </>
  );

  return (
    <section aria-label={`Player Profile for ${player.name}`} className="space-y-5 sm:space-y-6 min-w-0">
      {/* Main Grid: Mobile = Header+Cards -> Radar -> Season performance -> Peers; Desktop = Left (Header+Cards, Season performance), Right (Radar, Peers) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-6 gap-y-5 items-start min-w-0">
        {/* Left Desktop Column Wrapper (dissolved on < lg via display:contents) */}
        <div className="contents lg:col-span-7 lg:flex lg:flex-col lg:gap-5 min-w-0">
          {/* 1 + 2. Header Card & Headline Cards */}
          <div className="order-1 flex flex-col gap-4 min-w-0">
            {/* 1. Player Bio Header: club-colour edge, kit badge, scoreboard name */}
            <div className="relative bg-canvas border border-line rounded-2xl overflow-hidden min-w-0">
              {/* The poster: surname fills the club colour field and fades out behind the crest; the player stands in front */}
              <div
                className="relative isolate h-[250px] sm:h-[330px] overflow-hidden [container-type:inline-size]"
                style={{ backgroundColor: field.fill, color: field.ink }}
              >
                {player.firstName && (
                  <div className="absolute top-4 sm:top-5 left-4 sm:left-7 text-lead font-semibold">
                    {player.firstName}
                  </div>
                )}
                <h1
                  className="absolute left-4 sm:left-7 top-10 sm:top-12 font-editorial leading-[0.84] whitespace-nowrap"
                  style={{
                    // Solid at the left, thinning out as it runs under the crest
                    maskImage: 'linear-gradient(to right, #000 38%, rgba(0,0,0,0.12) 92%)',
                    WebkitMaskImage: 'linear-gradient(to right, #000 38%, rgba(0,0,0,0.12) 92%)',
                    fontSize: `min(200px, calc((100cqw - 3.5rem) / ${(
                      Math.max(player.lastName.length, 4) * 0.5
                    ).toFixed(2)}))`,
                  }}
                >
                  {player.lastName}
                </h1>
                <PosterCrest
                  squad={player.squad}
                  className="absolute bottom-[6%] sm:bottom-[8%] right-[0%] sm:right-[3%] h-[86%] sm:h-[86%] w-auto"
                />
                <PosterCutout
                  player={player}
                  ink={field.ink}
                  from="right"
                  className="absolute bottom-0 right-[3%] sm:right-[6%] h-[58%] sm:h-[64%] w-auto max-w-none"
                />
              </div>

              <div className="px-4 sm:px-7 pt-4 sm:pt-5 pb-5 sm:pb-6 min-w-0">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-body text-ink-3 tabular-nums">
                  <span className="inline-flex items-center gap-1.5 text-ink font-semibold">
                    <ClubBadge squad={player.squad} size={16} />
                    {formatShortClubName(player.squad)}
                  </span>
                  <span aria-hidden="true" className="text-ink-4">·</span>
                  <span>{player.league}</span>
                  <span aria-hidden="true" className="text-ink-4">·</span>
                  <span>
                    {player.pos.label || GROUP_NAME[player.roleGroup]}
                    {player.age !== null && ` · ${player.age}`}
                    {` · ${player.nationCode}`}
                  </span>
                </div>

                {/* Competition: league, Champions League or everything */}
                {player.scopes.length > 1 && (
                  <div className="mt-3.5">
                    <Segmented
                      ariaLabel="Competition"
                      value={player.comp}
                      onChange={onSelectComp}
                      options={player.scopes.map((key) => ({
                        value: key,
                        label: key === 'all' ? 'All comps' : compLabelOf(key),
                      }))}
                    />
                  </div>
                )}

                {/* Availability: games, and minutes out of those the club has played */}
                <div className="mt-4 sm:mt-5 flex flex-col sm:flex-row items-start sm:items-end gap-3 sm:gap-10 min-w-0 font-editorial leading-[0.86] tabular-nums whitespace-nowrap">
                  <div className="shrink-0 flex items-baseline gap-2">
                    <span className="text-hero sm:text-score text-signal">{player.matchesPlayed}</span>
                    <span className="text-title sm:text-figure text-ink-4 uppercase">
                      {player.matchesPlayed === 1 ? 'Game' : 'Games'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2">
                      <span className="text-hero sm:text-score text-signal">
                        {player.minutes.toLocaleString('en-US')}
                      </span>
                      <span className="text-title sm:text-figure text-ink-4 uppercase">
                        {ranked ? `/ ${minutes.totalPossible.toLocaleString('en-US')} Minutes` : 'Minutes'}
                      </span>
                    </div>
                    {/* The club's possible minutes are only known per competition */}
                    {ranked && (
                      <div
                        role="img"
                        aria-label={`${player.minutes.toLocaleString('en-US')} of ${minutes.totalPossible.toLocaleString('en-US')} possible minutes`}
                        className="mt-2.5 h-1.5 bg-raised rounded-full overflow-hidden"
                      >
                        <div className="h-full bg-signal rounded-full" style={{ width: `${minutes.fillPct}%` }} />
                      </div>
                    )}
                  </div>
                </div>

                <div className="mt-4 sm:mt-5 flex flex-wrap items-center gap-2">{heroActions}</div>
              </div>

              {/* Headline strip: three figures split by hairlines */}
              <div className="grid grid-cols-3 divide-x divide-line border-t border-line">
                {headlineStats.map((stat, i) => (
                  <div key={stat.label} className="px-4 py-4 sm:px-7 sm:py-5 min-w-0">
                    <div className="label-quiet text-ink-3 truncate">{stat.label}</div>
                    <div className="font-editorial text-figure sm:text-name text-ink mt-2">
                      {stat.value}
                    </div>
                    {headlinePercentiles[i] !== null && (
                      <div className="text-meta text-ink-4 tabular-nums mt-1.5">
                        {ordinal(headlinePercentiles[i]!)} percentile
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Form: recent matches from the match log */}
          <div className="order-3 min-w-0">
            <FormStrip player={player} />
          </div>

          {/* 4. Single Season Performance Card (All available stats regardless of role) */}
          <section
            ref={performanceCardRef}
            aria-label="Season performance"
            className="order-4 bg-surface border border-line rounded-2xl py-5 sm:py-6 px-3 sm:px-3.5 min-w-0"
          >
            {/* Card Header */}
            <div className="px-2 sm:px-2.5 pb-4 border-b border-line">
              <h2 className="text-title font-medium text-ink">Season performance</h2>
              <p className="text-xs text-ink-3 mt-1">
                {player.compLabel}, 2026/27 season
              </p>
              {!ranked && (
                <p className="text-xs text-ink-4 mt-2 leading-relaxed">
                  Club matches only
                  {player.allx && Object.keys(player.allx.byComp).length > 0 && (
                    <>
                      :{' '}
                      {Object.entries(player.allx.byComp)
                        .sort((a, b) => b[1] - a[1])
                        .map(([name, n]) => `${name} ${n}`)
                        .join(' · ')}
                    </>
                  )}
                  . FotMob&apos;s match logs carry goals, assists, cards and ratings, so nothing here is
                  ranked.
                  {player.allx?.truncated && ' The log is capped, so early-season matches may be missing.'}
                </p>
              )}

              <div className="mt-3 flex items-center justify-between gap-3">
                <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-3 tabular-nums">
                  {player.minutes.toLocaleString('en-US')} min
                  {!player.qualified && (
                    <span
                      title={`Rankings settle at ${player.minMinutes.toLocaleString('en-US')} ${minutesWord} minutes`}
                      className="inline-flex items-center h-5 px-2 rounded-full border border-line-strong text-meta font-medium text-ink-2"
                    >
                      Early read · low sample
                    </span>
                  )}
                </span>

                {/* Local Totals / Per 90 Toggle (swaps displayed values only) */}
                <div
                  className="inline-flex items-center gap-1 p-1 bg-sunken border border-line rounded-lg h-11 sm:h-9"
                  role="group"
                  aria-label="Season performance stat display mode"
                >
                  <button
                    type="button"
                    onClick={() => setMode('total')}
                    className={`px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                      mode === 'total'
                        ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    Totals
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('per90')}
                    className={`px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                      mode === 'per90'
                        ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'text-ink-3 hover:text-ink'
                    }`}
                  >
                    Per 90
                  </button>
                </div>
              </div>
            </div>

            {/* Who the bars rank against, for players outside the big five */}
            {poolToggle && (
              <div className="px-2 sm:px-2.5 pt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                <span className="text-xs text-ink-3">Ranked against</span>
                <Segmented
                  ariaLabel="Ranked against"
                  value={poolChoice}
                  onChange={setAgainst}
                  options={[
                    { value: 'own', label: player.league },
                    { value: 'big5', label: 'Big 5 leagues' },
                  ]}
                />
              </div>
            )}

            {/* Rank column header + info popover */}
            <div className={`px-2 sm:px-2.5 pt-2 sm:pt-3 items-center justify-end ${ranked ? 'flex' : 'hidden'}`}>
              <div ref={rankInfoRef} className="relative sm:w-44 flex justify-end">
                <span
                  aria-hidden="true"
                  className="hidden md:block absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-meta text-ink-4"
                >
                  Median
                </span>
                <button
                  type="button"
                  onClick={() => setRankInfoOpen((prev) => !prev)}
                  aria-expanded={rankInfoOpen}
                  aria-label="How to read the bars"
                  className="group inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-0 text-xs font-medium text-ink-3 hover:text-ink transition-colors duration-150 py-0.5 px-1.5 -mr-1.5 sm:mr-0 sm:px-1 rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <span>Rank</span>
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
                  >
                    ?
                  </span>
                </button>

                {rankInfoOpen && !isMobileViewport && (
                  <div
                    role="dialog"
                    aria-label="How to read the bars"
                    className="absolute right-0 top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
                  >
                    {rankPopoverContent}
                  </div>
                )}
              </div>
            </div>

            {/* Single-column Category Sections */}
            <div className="divide-y divide-line">
              {categoryEvaluations.map((cat) => (
                <div key={cat.id} className="pt-3 pb-3 first:pt-1.5 last:pb-1">
                  <div className="px-2 sm:px-2.5 mb-1.5">
                    <h3 className="label-quiet text-ink-3">
                      {cat.title}
                    </h3>
                    {cat.note && (
                      <p className="text-xs text-ink-4 mt-0.5">{cat.note}</p>
                    )}
                  </div>

                  <div>
                    {cat.rows.map((ev) => {
                          const useNeutral = cat.neutral || isFact(ev.metric);
                          const barClass = useNeutral ? 'bg-neutral-bar' : percentileBarClass(ev.percentile);
                          const hasRanking = ev.percentile !== null;
                          const pct = ev.percentile ?? 0;
                          const plainLabel = metricLabel(ev.metric, mode);
                          const isActive =
                            hasRanking &&
                            (tappedMetricId === ev.metric.id || hoveredMetricId === ev.metric.id);

                          if (!hasRanking) {
                            return (
                              <div
                                key={ev.metric.id}
                                className="w-full min-h-[56px] sm:min-h-[44px] px-2 sm:px-2.5 py-3 sm:py-2.5 rounded-lg flex flex-col justify-center sm:flex-row sm:items-center gap-2 sm:gap-3 text-left"
                              >
                                <div className="flex items-start justify-between gap-3 w-full sm:contents">
                                  <span
                                    title={`${ev.metric.short} · ${ev.metric.description}`}
                                    className="flex-1 min-w-0 text-body leading-snug text-ink sm:truncate"
                                  >
                                    {plainLabel}
                                  </span>
                                  <span className="text-body font-medium text-ink tabular-nums text-right shrink-0 sm:w-20">
                                    {ev.formattedValue}
                                  </span>
                                </div>
                                <div className="relative w-full sm:w-28 md:w-44 shrink-0 py-1.5 -my-1.5 sm:py-2 sm:-my-2 flex items-center">
                                  <span
                                    aria-hidden="true"
                                    className="halfway-line absolute left-1/2 -inset-y-0.5 sm:-inset-y-3 w-0 z-10 pointer-events-none"
                                  />
                                  <div className="relative w-full h-2 sm:h-1.5 bg-raised rounded-full overflow-hidden">
                                  </div>
                                </div>
                              </div>
                            );
                          }

                          return (
                            <button
                              key={ev.metric.id}
                              type="button"
                              data-perf-row="true"
                              aria-label={`${plainLabel}: ${ev.formattedValue}, ${pct}th percentile`}
                              onFocus={() => setHoveredMetricId(ev.metric.id)}
                              onBlur={() =>
                                setHoveredMetricId((prev) =>
                                  prev === ev.metric.id ? null : prev
                                )
                              }
                              onClick={() =>
                                setTappedMetricId((prev) =>
                                  prev === ev.metric.id ? null : ev.metric.id
                                )
                              }
                              className={`w-full min-h-[56px] sm:min-h-[44px] px-2 sm:px-2.5 py-3 sm:py-2.5 rounded-lg flex flex-col justify-center sm:flex-row sm:items-center gap-2 sm:gap-3 text-left transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                                isActive ? 'bg-raised/85' : 'hover:bg-raised/60'
                              }`}
                            >
                              <div className="flex items-start justify-between gap-3 w-full sm:contents">
                                {/* Plain label on the left (full wrap on mobile, truncate on desktop) */}
                                <span
                                  title={`${ev.metric.short} · ${ev.metric.description}`}
                                  className="flex-1 min-w-0 text-body leading-snug text-ink sm:truncate"
                                >
                                  {plainLabel}
                                </span>

                                {/* Value in mono right-aligned */}
                                <span className="text-body font-medium text-ink tabular-nums text-right shrink-0 sm:w-20">
                                  {ev.formattedValue}
                                </span>
                              </div>

                              {/* Thin percentile bar with 50th tick + percentage-only tooltip on hover/tap */}
                              <div
                                className="relative w-full sm:w-28 md:w-44 shrink-0 py-1.5 -my-1.5 sm:py-2 sm:-my-2 flex items-center"
                                onPointerEnter={(e) => {
                                  if (e.pointerType !== 'touch') {
                                    setHoveredMetricId(ev.metric.id);
                                  }
                                }}
                                onPointerLeave={(e) => {
                                  if (e.pointerType !== 'touch') {
                                    setHoveredMetricId((prev) =>
                                      prev === ev.metric.id ? null : prev
                                    );
                                  }
                                }}
                              >
                                {isActive && (
                                  <div
                                    role="tooltip"
                                    className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-30 whitespace-nowrap rounded-md bg-sunken border border-line-strong px-2 py-0.5 text-meta font-medium text-ink tabular-nums shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
                                  >
                                    {`${ev.percentile}%`}
                                  </div>
                                )}
                                <span
                                  aria-hidden="true"
                                  className="halfway-line absolute left-1/2 -inset-y-0.5 sm:-inset-y-3 w-0 z-10 pointer-events-none"
                                />
                                <div className="relative w-full h-2 sm:h-1.5 bg-raised rounded-full overflow-hidden">
                                  <div
                                    className={`absolute top-0 bottom-0 ${barClass}`}
                                    style={
                                      pct >= 50
                                        ? { left: '50%', width: `${Math.max(0, pct - 50)}%` }
                                        : { right: '50%', width: `${Math.max(0, 50 - pct)}%` }
                                    }
                                  />
                                  <div
                                    className="absolute top-0 bottom-0 w-0.5 bg-ink z-20"
                                    style={{ left: `calc(${pct}% - 1px)` }}
                                    aria-hidden="true"
                                  />
                                </div>
                              </div>
                            </button>
                          );
                        })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* Right Desktop Column Wrapper (dissolved on < lg via display:contents) */}
        <div className="contents lg:col-span-5 lg:flex lg:flex-col lg:gap-5 lg:sticky lg:top-20 lg:self-start min-w-0">
          {/* 3. Shape Profile Radar */}
          {ranked && (
          <div className="order-2 bg-surface border border-line rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-w-0">
            <div className="pb-3 border-b border-line mb-2 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-title font-medium text-ink">Shape profile</h2>
                <p className="text-xs text-ink-3 mt-1">
                  Stats compared to other {peerLabel}
                </p>
              </div>

              <div ref={shapeInfoRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => setShapeInfoOpen((prev) => !prev)}
                  aria-expanded={shapeInfoOpen}
                  aria-label="Explain shape profile"
                  className="group min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -mt-2 -mr-2 sm:mt-0 sm:-mr-1 p-1 rounded-md inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <span
                    aria-hidden="true"
                    className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
                  >
                    ?
                  </span>
                </button>

                {shapeInfoOpen && !isMobileViewport && (
                  <div
                    role="dialog"
                    aria-label="Shape profile explanation"
                    className="absolute right-0 top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
                  >
                    {shapePopoverContent}
                  </div>
                )}
              </div>
            </div>
            <RadarPlot
              points={radarPoints}
              nameA={player.lastName}
              size={340}
              highlightTopAxes={3}
              usePlainLabels
              interactive={false}
              showLegend={false}
            />
          </div>
          )}

          {/* 5. Compare Against Drop Column */}
          {comparePeers.length > 0 && (
              <div className="order-5 bg-surface border border-line rounded-2xl overflow-hidden min-w-0">
                <button
                  type="button"
                  onClick={() => setCompareOpen((prev) => !prev)}
                  aria-expanded={compareOpen}
                  aria-controls="compare-against-column"
                  className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-overlay/70 transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal/60"
                >
                  <h2 className="text-title font-medium text-ink">Compare against</h2>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="px-2 py-0.5 rounded-full bg-sunken border border-line text-meta font-medium text-ink-3 tabular-nums">
                      {comparePeers.length}
                    </span>
                    <ChevronDown
                      className={`w-4 h-4 transition-transform duration-200 ${
                        compareOpen ? 'rotate-180 text-ink' : 'text-ink-3'
                      }`}
                      strokeWidth={1.75}
                    />
                  </div>
                </button>

                {compareOpen && (
                  <div
                    id="compare-against-column"
                    className="border-t border-line divide-y divide-line-soft px-5 sm:px-6"
                  >
                    {comparePeers.map((peer) => (
                      <div
                        key={peer.id}
                        className="py-2.5 flex items-center justify-between gap-3 min-h-[56px]"
                      >
                        <button
                          type="button"
                          onClick={() => onOpenProfile(peer)}
                          className="flex-1 min-w-0 py-1 text-left group flex items-center gap-2.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-md"
                        >
                          <PlayerAvatar player={peer} size={34} />
                          <div className="flex-1 text-body leading-snug flex items-center gap-1.5 min-w-0">
                            <span className="font-medium text-ink group-hover:text-white transition-colors truncate">
                              {peer.name}
                            </span>
                            <span
                              className="hidden sm:inline text-ink-4 shrink-0"
                              aria-hidden="true"
                            >
                              ·
                            </span>
                            <span className="hidden sm:block text-ink-3 truncate">
                              {formatShortClubName(peer.squad)}
                            </span>
                            <span className="ml-auto sm:ml-1 px-1.5 py-0.5 rounded bg-sunken border border-line text-meta text-ink-3 shrink-0">
                              {peer.roleGroup}
                            </span>
                          </div>
                        </button>

                        <button
                          type="button"
                          onClick={() => onComparePlayer(player, peer)}
                          className="min-h-[44px] sm:min-h-9 px-3 text-xs font-medium text-ink bg-raised hover:bg-hover border border-line hover:border-line-hover hover:text-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                        >
                          Compare
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
        </div>
      </div>

      {/* Mobile (< 640px) Centered Modal Portal for "?" Popovers */}
      {isMobileViewport &&
        (shapeInfoOpen || rankInfoOpen) &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/70"
            onClick={() => {
              setShapeInfoOpen(false);
              setRankInfoOpen(false);
            }}
            role="dialog"
            aria-modal="true"
            aria-label={shapeInfoOpen ? 'Shape profile explanation' : 'How to read the bars'}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[90vw] sm:max-w-sm rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
            >
              {shapeInfoOpen ? shapePopoverContent : rankPopoverContent}
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}
