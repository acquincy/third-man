import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Download, Scale, Search, X } from 'lucide-react';
import type {
  DossierHeadlineStat,
  DossierRadarAxis,
  ExportCardPayload,
} from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/csvAdapter';
import {
  computePercentileRank,
  formatMetricValue,
  getMetricValue,
  getPercentileTier,
} from '../lib/statsEngine';
import { getRoleBenchmarks } from '../services/playerRepository';
import type {
  MetricDefinition,
  MetricEvaluation,
  PercentileProfile,
  Player,
  RoleBenchmark,
  RoleGroup,
  StatMode,
} from '../types/player';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';

interface DossierViewProps {
  player: Player;
  minMinutes: number;
  metricsById: Record<string, MetricDefinition>;
  hasXG?: boolean;
  hasXA?: boolean;
  onBackToIndex: () => void;
  onComparePlayer: (player: Player, opponent?: Player) => void;
  onOpenSearch: () => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

const TIER_STYLES = {
  elite: {
    bar: 'bg-[#10B981]',
    badge: 'bg-[#10B981] text-[#081C15]',
  },
  average: {
    bar: 'bg-[#F59E0B]',
    badge: 'bg-[#F59E0B] text-[#1A1205]',
  },
  below: {
    bar: 'bg-[#E5484D]',
    badge: 'bg-[#E5484D] text-white',
  },
  none: {
    bar: 'bg-[#2E2E34]',
    badge: 'bg-[#232327] text-[#9898A0]',
  },
};

const NEUTRAL_IMPACT_STYLE = {
  bar: 'bg-[#52525B]',
  badge: 'bg-[#232327] text-[#C8C8CE] border border-white/[0.08]',
};

const PLAIN_METRIC_LABELS: Record<string, string> = {
  goals: 'Goals',
  npGoals: 'Non-penalty goals',
  npGoalContrib: 'Goals + assists (no pens)',
  assists: 'Assists',
  crosses: 'Crosses',
  foulsDrawn: 'Fouls drawn',
  shots: 'Shots',
  shotsOnTarget: 'Shots on target',
  sotPct: 'Shot accuracy',
  shotConversion: 'Shot conversion',
  tacklesWon: 'Tackles won',
  interceptions: 'Interceptions',
  tklPlusInt: 'Tackles + interceptions',
  plusMinus90: 'Team goal diff / 90',
  onOff: 'On-off net / 90',
  ppm: 'Points per match',
  foulsCommitted: 'Fouls committed',
  savePct: 'Save percentage',
  saves: 'Saves',
  cleanSheets: 'Clean sheets',
  csPct: 'Clean sheet %',
  goalsConceded: 'Goals conceded',
  sota: 'Shots faced',
  pkSaves: 'Penalty saves',
};

function getPlainMetricLabel(metric: MetricDefinition): string {
  return PLAIN_METRIC_LABELS[metric.id] ?? metric.label;
}

const ROLE_PEER_PLURAL: Record<RoleGroup, string> = {
  FWD: 'forwards',
  'WNG/AM': 'wingers/attacking mids',
  MID: 'midfielders',
  DEF: 'defenders',
  GK: 'goalkeepers',
};

interface CategorySpec {
  id: string;
  title: string;
  note?: string;
  neutral?: boolean;
  metricIds: string[];
}

const OUTFIELD_CATEGORIES: Record<string, CategorySpec> = {
  scoring: {
    id: 'scoring',
    title: 'Scoring',
    metricIds: ['goals', 'npGoals', 'npGoalContrib'],
  },
  creating: {
    id: 'creating',
    title: 'Creating',
    metricIds: ['assists', 'crosses', 'foulsDrawn'],
  },
  shooting: {
    id: 'shooting',
    title: 'Shooting',
    metricIds: ['shots', 'shotsOnTarget', 'sotPct', 'shotConversion'],
  },
  defending: {
    id: 'defending',
    title: 'Defending',
    metricIds: ['tacklesWon', 'interceptions', 'tklPlusInt'],
  },
  impact: {
    id: 'impact',
    title: 'Team impact',
    note: 'Influenced by team strength.',
    neutral: true,
    metricIds: ['plusMinus90', 'onOff'],
  },
};

const GK_CATEGORIES: CategorySpec[] = [
  {
    id: 'shotStopping',
    title: 'Shot-stopping',
    metricIds: ['savePct', 'saves', 'sota', 'pkSaves'],
  },
  {
    id: 'prevention',
    title: 'Clean sheets & conceded',
    metricIds: ['cleanSheets', 'csPct', 'goalsConceded'],
  },
  {
    id: 'impact',
    title: 'Team impact',
    note: 'Influenced by team strength.',
    neutral: true,
    metricIds: ['plusMinus90', 'ppm'],
  },
];

const ROLE_CATEGORY_ORDER: Record<Exclude<RoleGroup, 'GK'>, string[]> = {
  FWD: ['scoring', 'shooting', 'creating', 'impact'],
  'WNG/AM': ['scoring', 'creating', 'shooting', 'defending', 'impact'],
  MID: ['creating', 'defending', 'scoring', 'impact'],
  DEF: ['defending', 'creating', 'impact'],
};

// Distinct, non-duplicate axes per role (no Non-pen goals or Goals/shot)
const RADAR_AXES_BY_ROLE: Record<RoleGroup, string[]> = {
  FWD: ['goals', 'shots', 'sotPct', 'assists', 'crosses', 'foulsDrawn', 'tklPlusInt'],
  'WNG/AM': ['goals', 'shots', 'sotPct', 'assists', 'crosses', 'foulsDrawn', 'tklPlusInt'],
  MID: ['goals', 'assists', 'shots', 'crosses', 'foulsDrawn', 'tacklesWon', 'interceptions'],
  DEF: ['tacklesWon', 'interceptions', 'foulsCommitted', 'crosses', 'shots', 'assists', 'plusMinus90'],
  GK: ['savePct', 'saves', 'cleanSheets', 'goalsConceded', 'sota', 'ppm'],
};

const RADAR_AXIS_LABELS: Record<string, string> = {
  goals: 'Goals',
  shots: 'Shots',
  sotPct: 'Shot accuracy',
  assists: 'Assists',
  crosses: 'Crosses',
  foulsDrawn: 'Fouls drawn',
  tklPlusInt: 'Tackles + int',
  tacklesWon: 'Tackles won',
  interceptions: 'Interceptions',
  foulsCommitted: 'Fouls committed',
  plusMinus90: 'Team GD / 90',
  savePct: 'Save %',
  saves: 'Saves',
  cleanSheets: 'Clean sheets',
  goalsConceded: 'Goals conceded',
  sota: 'Shots faced',
  ppm: 'Points / match',
};

export function DossierView({
  player,
  minMinutes,
  metricsById,
  onBackToIndex,
  onComparePlayer,
  onOpenSearch,
  onExportCard,
}: DossierViewProps) {
  const [mode, setMode] = useState<StatMode>('total');
  const [per90Benchmark, setPer90Benchmark] = useState<RoleBenchmark | null>(null);
  const [loading, setLoading] = useState(true);
  const [hoveredMetricId, setHoveredMetricId] = useState<string | null>(null);
  const [tappedMetricId, setTappedMetricId] = useState<string | null>(null);
  const [rankInfoOpen, setRankInfoOpen] = useState(false);
  const [shapeInfoOpen, setShapeInfoOpen] = useState(false);
  const performanceCardRef = useRef<HTMLDivElement | null>(null);
  const rankInfoRef = useRef<HTMLDivElement | null>(null);
  const shapeInfoRef = useRef<HTMLDivElement | null>(null);

  const benchmarkMinMinutes = Math.max(minMinutes, 450);

  useEffect(() => {
    setHoveredMetricId(null);
    setTappedMetricId(null);
    setRankInfoOpen(false);
    setShapeInfoOpen(false);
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

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getRoleBenchmarks(player.roleGroup, benchmarkMinMinutes, 'per90')
      .then((benchmark) => {
        if (cancelled) return;
        setPer90Benchmark(benchmark);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [player, benchmarkMinMinutes]);

  const offPitchMinutes = useMemo(() => {
    const minPct = player.metrics['Min%'];
    if (minPct === null || minPct === undefined || minPct <= 0 || minPct >= 100) return 0;
    return player.minutes * (100 / minPct - 1);
  }, [player]);

  const hasMeaningfulOffPitchSample = offPitchMinutes >= 270;

  const categories = useMemo(() => {
    if (player.roleGroup === 'GK') return GK_CATEGORIES;
    return ROLE_CATEGORY_ORDER[player.roleGroup].map((id) => OUTFIELD_CATEGORIES[id]);
  }, [player.roleGroup]);

  const evaluateMetric = (metric: MetricDefinition): MetricEvaluation => {
    const displayedValue = getMetricValue(player, metric, mode);
    const formattedValue = formatMetricValue(displayedValue, metric, mode);
    const per90Value = getMetricValue(player, metric, 'per90');
    const dist = per90Benchmark?.distributions[metric.id] || [];
    const percentile = per90Benchmark
      ? computePercentileRank(per90Value, dist, metric.lowerIsBetter)
      : null;

    return {
      metric,
      value: displayedValue,
      formattedValue,
      percentile,
      peerMedian: per90Benchmark?.medians[metric.id] ?? null,
      peerCount: dist.length,
      tier: getPercentileTier(percentile),
    };
  };

  // Build category cards: hide On-off net / 90 unless off-pitch sample >= 270 min; sort by percentile
  const categoryEvaluations = useMemo(() => {
    return categories.map((cat) => {
      const rows = cat.metricIds
        .filter((id) => (id === 'onOff' ? hasMeaningfulOffPitchSample : true))
        .map((id) => metricsById[id])
        .filter((m): m is MetricDefinition => Boolean(m))
        .map((metric) => evaluateMetric(metric))
        .sort((a, b) => {
          if (a.percentile === null && b.percentile === null) return 0;
          if (a.percentile === null) return 1;
          if (b.percentile === null) return -1;
          return b.percentile - a.percentile;
        });

      return { ...cat, rows };
    });
  }, [categories, metricsById, player, mode, per90Benchmark, hasMeaningfulOffPitchSample]);

  // Shape profile radar (distinct axes by role, per-90 percentiles)
  const radarPoints: RadarAxisPoint[] = useMemo(() => {
    const ids = RADAR_AXES_BY_ROLE[player.roleGroup];
    return ids
      .map((id) => metricsById[id])
      .filter((m): m is MetricDefinition => Boolean(m))
      .map((metric) => {
        const ev = evaluateMetric(metric);
        return {
          id: metric.id,
          shortLabel: metric.shortLabel,
          label: RADAR_AXIS_LABELS[metric.id] ?? getPlainMetricLabel(metric),
          pctA: ev.percentile,
          valA: ev.formattedValue,
        };
      });
  }, [player, metricsById, mode, per90Benchmark]);

  // Three compact headline strip cards (always season totals)
  const headlineStats: DossierHeadlineStat[] = useMemo(() => {
    const gls = Math.round(player.metrics['Gls'] ?? 0).toLocaleString('en-US');
    const ast = Math.round(player.metrics['Ast'] ?? 0).toLocaleString('en-US');

    let thirdLabel = 'Shots';
    let thirdVal = Math.round(player.metrics['Sh'] ?? 0).toLocaleString('en-US');
    if (player.roleGroup === 'DEF' || player.roleGroup === 'MID') {
      thirdLabel = 'Tackles + interceptions';
      const rec = (player.metrics['TklW'] ?? 0) + (player.metrics['Int'] ?? 0);
      thirdVal = Math.round(rec).toLocaleString('en-US');
    } else if (player.roleGroup === 'GK') {
      thirdLabel = 'Saves';
      thirdVal = Math.round(player.metrics['Saves'] ?? 0).toLocaleString('en-US');
    }

    return [
      { label: 'Goals', value: gls },
      { label: 'Assists', value: ast },
      { label: thirdLabel, value: thirdVal },
    ];
  }, [player]);

  const exportProfile: PercentileProfile | null = useMemo(() => {
    if (!per90Benchmark) return null;
    const allEvaluations = categoryEvaluations.flatMap((c) => c.rows);
    const validPcts = allEvaluations
      .map((e) => e.percentile)
      .filter((p): p is number => p !== null);
    const avg =
      validPcts.length > 0
        ? Math.round(validPcts.reduce((s, p) => s + p, 0) / validPcts.length)
        : null;

    return {
      player,
      roleGroup: player.roleGroup,
      mode,
      minMinutes: benchmarkMinMinutes,
      peerCount: per90Benchmark.peerCount,
      meetsThreshold: player.minutes >= benchmarkMinMinutes,
      evaluations: allEvaluations,
      averagePercentile: avg,
    };
  }, [per90Benchmark, categoryEvaluations, player, mode, benchmarkMinMinutes]);

  const exportRadarAxes: DossierRadarAxis[] = useMemo(() => {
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

  const initials = useMemo(() => {
    const first = player.firstName?.[0] || player.name[0] || '';
    const last = player.lastName?.[0] || '';
    return `${first}${last}`.toUpperCase();
  }, [player.firstName, player.lastName, player.name]);

  return (
    <section aria-label={`Player Dossier for ${player.name}`} className="space-y-6">
      {/* Top Utility Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToIndex}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#9898A0] hover:text-[#EDEDED] transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 rounded-lg px-1 py-1"
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} />
          Back to Index
        </button>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onOpenSearch}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#9898A0] hover:text-[#EDEDED] bg-[#19191C] border border-white/[0.08] hover:border-white/[0.16] rounded-lg transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
          >
            <Search className="w-4 h-4" strokeWidth={1.5} />
            Switch Player
          </button>
          <button
            type="button"
            onClick={() => onComparePlayer(player)}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#EDEDED] bg-[#19191C] hover:bg-[#232327] border border-white/[0.08] hover:border-white/[0.16] rounded-lg transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
          >
            <Scale className="w-4 h-4 text-[#10B981]" strokeWidth={1.5} />
            Compare Player
          </button>
          <button
            type="button"
            disabled={!exportProfile}
            onClick={() => {
              if (!exportProfile) return;
              onExportCard({
                kind: 'dossier',
                profile: exportProfile,
                headlineStats,
                radarAxes: exportRadarAxes,
              });
            }}
            className="inline-flex items-center gap-1.5 h-9 px-4 text-xs font-medium text-[#111113] bg-[#EDEDED] hover:bg-white rounded-lg transition-colors duration-150 disabled:opacity-40 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
          >
            <Download className="w-4 h-4" strokeWidth={1.5} />
            Export Card
          </button>
        </div>
      </div>

      {/* Main Grid: Mobile = Header + Cards -> Radar -> Season performance; Desktop = Left col (Header + Cards + Season performance) beside sticky Radar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-x-6 gap-y-5 items-start">
        <div className="lg:col-span-7 lg:col-start-1 lg:row-start-1 flex flex-col gap-4">
          {/* 1. Player Bio Header */}
          <div className="bg-[#19191C] border border-white/[0.08] rounded-2xl p-6 sm:p-7">
            <div className="flex items-start sm:items-center gap-5 min-w-0">
              <div
                className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-[#232327] border border-white/[0.1] flex items-center justify-center shrink-0 font-editorial text-xl sm:text-2xl font-medium text-[#EDEDED]"
                aria-hidden="true"
              >
                {initials}
              </div>

              <div className="min-w-0">
                {player.firstName && (
                  <div className="text-sm text-[#9898A0] font-medium mb-0.5">
                    {player.firstName}
                  </div>
                )}
                <h1 className="font-editorial text-3xl sm:text-[42px] font-medium tracking-[-0.02em] text-[#EDEDED] leading-[1.06]">
                  {player.lastName}
                </h1>

                <div className="flex flex-wrap items-center gap-2 text-xs text-[#9898A0] mt-3">
                  <span className="text-[#EDEDED] font-medium">
                    {formatShortClubName(player.squad)}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{player.league}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[#EDEDED]">
                    {player.rawPos} ({player.roleGroup})
                  </span>
                  {player.age !== null && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">Age {player.age}</span>
                    </>
                  )}
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{player.nationCode}</span>
                </div>

                {/* Single plain playing-time line */}
                <p className="font-mono text-xs text-[#7E7E85] tabular-nums mt-2">
                  {player.matchesPlayed} {player.matchesPlayed === 1 ? 'match' : 'matches'} played ·{' '}
                  {player.starts} {player.starts === 1 ? 'start' : 'starts'}
                </p>
              </div>
            </div>
          </div>

          {/* 2. Compact Headline Strip: Three fixed ~96px cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {headlineStats.map((stat) => (
              <div
                key={stat.label}
                className="h-24 bg-[#19191C] border border-white/[0.08] rounded-2xl px-5 py-3.5 flex flex-col justify-between"
              >
                <span className="text-xs text-[#9898A0] font-medium truncate">{stat.label}</span>
                <span className="font-mono text-[28px] font-medium text-[#EDEDED] tabular-nums leading-none">
                  {stat.value}
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* 3. Shape Profile Radar (Sticky below nav on desktop, 2nd block on mobile) */}
        <div className="lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-20 bg-[#19191C] border border-white/[0.08] rounded-2xl p-6 flex flex-col justify-between">
          <div className="pb-3 border-b border-white/[0.08] mb-2 flex items-start justify-between gap-3">
            <div>
              <h2 className="text-sm font-medium text-[#EDEDED]">Shape profile</h2>
              <p className="text-xs text-[#9898A0] mt-1">
                Stats compared to other {ROLE_PEER_PLURAL[player.roleGroup]}
              </p>
            </div>

            <div ref={shapeInfoRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => setShapeInfoOpen((prev) => !prev)}
                aria-expanded={shapeInfoOpen}
                aria-label="Explain shape profile"
                className="group p-1 -mr-1 rounded-md inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              >
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-[#7E7E85] group-hover:bg-[#EDEDED] text-[#111113] text-[10px] font-bold inline-flex items-center justify-center leading-none transition-colors duration-150"
                >
                  ?
                </span>
              </button>

              {shapeInfoOpen && (
                <div
                  role="dialog"
                  aria-label="Shape profile explanation"
                  className="absolute right-0 top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] rounded-2xl bg-[#202024] border border-white/[0.12] p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
                >
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <h3 className="text-sm font-semibold text-[#EDEDED]">Shape profile</h3>
                    <button
                      type="button"
                      onClick={() => setShapeInfoOpen(false)}
                      aria-label="Close shape profile explanation"
                      className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-white/[0.12] bg-[#19191C] hover:bg-[#2A2A30] text-[#9898A0] hover:text-[#EDEDED] inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    The shape profile highlights a player&apos;s statistical strengths and
                    weaknesses compared with similar players.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    Each stat is adjusted to a per-90 basis and covers matches from the 2026/27
                    season so far.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    Players are compared with positional peers across Europe&apos;s top 5 leagues
                    and placed into a percentile ranking. For example, a player in the 90th
                    percentile for Goals scores more per 90 than 90% of players in his position.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    The brightest axes mark the player&apos;s three strongest areas.
                  </p>
                </div>
              )}
            </div>
          </div>
          {loading && !per90Benchmark ? (
            <div className="h-[320px] flex items-center justify-center text-xs text-[#7E7E85]">
              Computing role rankings…
            </div>
          ) : (
            <RadarPlot
              points={radarPoints}
              nameA={player.lastName}
              size={340}
              highlightTopAxes={3}
              usePlainLabels
              interactive={false}
              showLegend={false}
            />
          )}
        </div>

        {/* 4. Single FotMob-style Season Performance Card */}
        <section
          ref={performanceCardRef}
          aria-label="Season performance"
          className="lg:col-span-7 lg:col-start-1 lg:row-start-2 bg-[#19191C] border border-white/[0.08] rounded-2xl py-5 sm:py-6 px-3 sm:px-3.5"
        >
          {/* Card Header */}
          <div className="px-2 sm:px-2.5 pb-4 border-b border-white/[0.08]">
            <h2 className="text-base font-medium text-[#EDEDED]">Season performance</h2>

            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="font-mono text-xs text-[#9898A0] tabular-nums">
                {player.minutes.toLocaleString('en-US')} min
              </span>

              {/* Local Totals / Per 90 Toggle (swaps displayed values only) */}
              <div
                className="inline-flex items-center gap-1 p-1 bg-[#111113] border border-white/[0.08] rounded-lg h-9"
                role="group"
                aria-label="Season performance stat display mode"
              >
                <button
                  type="button"
                  onClick={() => setMode('total')}
                  className={`px-3 h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 ${
                    mode === 'total'
                      ? 'bg-[#232327] text-[#EDEDED] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-[#9898A0] hover:text-[#EDEDED]'
                  }`}
                >
                  Totals
                </button>
                <button
                  type="button"
                  onClick={() => setMode('per90')}
                  className={`px-3 h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 ${
                    mode === 'per90'
                      ? 'bg-[#232327] text-[#EDEDED] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                      : 'text-[#9898A0] hover:text-[#EDEDED]'
                  }`}
                >
                  Per 90
                </button>
              </div>
            </div>
          </div>

          {/* Rank column header + info popover */}
          <div className="px-2 sm:px-2.5 pt-3 flex items-center justify-end">
            <div ref={rankInfoRef} className="relative w-28 sm:w-44 flex justify-end">
              <button
                type="button"
                onClick={() => setRankInfoOpen((prev) => !prev)}
                aria-expanded={rankInfoOpen}
                aria-label="How to read the bars"
                className="group inline-flex items-center gap-1.5 text-xs font-medium text-[#9898A0] hover:text-[#EDEDED] transition-colors duration-150 py-0.5 px-1 rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              >
                <span>Rank</span>
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-[#7E7E85] group-hover:bg-[#EDEDED] text-[#111113] text-[10px] font-bold inline-flex items-center justify-center leading-none transition-colors duration-150"
                >
                  ?
                </span>
              </button>

              {rankInfoOpen && (
                <div
                  role="dialog"
                  aria-label="How to read the bars"
                  className="absolute right-0 top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] rounded-2xl bg-[#202024] border border-white/[0.12] p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
                >
                  <div className="flex items-start justify-between gap-3 mb-2.5">
                    <h3 className="text-sm font-semibold text-[#EDEDED]">How to read the bars</h3>
                    <button
                      type="button"
                      onClick={() => setRankInfoOpen(false)}
                      aria-label="Close rank explanation"
                      className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-white/[0.12] bg-[#19191C] hover:bg-[#2A2A30] text-[#9898A0] hover:text-[#EDEDED] inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
                    >
                      <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    Each bar shows how a player ranks against other{' '}
                    {ROLE_PEER_PLURAL[player.roleGroup]} in Europe&apos;s top 5 leagues. A longer
                    bar is better, and the tick in the middle marks the average player.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    Green means a top performer, amber is average, and red trails peers.
                  </p>
                  <p className="text-[11px] leading-relaxed text-[#9898A0] mt-2.5">
                    Rankings use per-90 rates, so playing time doesn&apos;t skew them, even when
                    you&apos;re viewing season totals.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Single-column Category Sections */}
          <div className="divide-y divide-white/[0.08]">
            {categoryEvaluations.map((cat) => (
              <div key={cat.id} className="pt-3 pb-3 first:pt-1.5 last:pb-1">
                <div className="px-2 sm:px-2.5 mb-1.5">
                  <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#9898A0]">
                    {cat.title}
                  </h3>
                  {cat.note && (
                    <p className="text-xs text-[#7E7E85] mt-0.5">{cat.note}</p>
                  )}
                </div>

                <div>
                  {loading && !per90Benchmark
                    ? cat.metricIds
                        .filter((id) => (id === 'onOff' ? hasMeaningfulOffPitchSample : true))
                        .map((id) => (
                          <div key={id} className="px-2 sm:px-2.5 py-3">
                            <div className="h-4 bg-[#232327] rounded-md" />
                          </div>
                        ))
                    : cat.rows.map((ev) => {
                        const style = cat.neutral ? NEUTRAL_IMPACT_STYLE : TIER_STYLES[ev.tier];
                        const pct = ev.percentile ?? 0;
                        const plainLabel = getPlainMetricLabel(ev.metric);
                        const isActive =
                          tappedMetricId === ev.metric.id || hoveredMetricId === ev.metric.id;
                        const pctLabel = ev.percentile !== null ? `${ev.percentile}%` : '—';

                        return (
                          <button
                            key={ev.metric.id}
                            type="button"
                            data-perf-row="true"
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
                            className={`w-full min-h-[44px] px-2 sm:px-2.5 py-2.5 rounded-lg flex items-center gap-3 text-left transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 ${
                              isActive ? 'bg-[#232327]/85' : 'hover:bg-[#232327]/60'
                            }`}
                          >
                            {/* Plain label on the left */}
                            <span
                              title={`${ev.metric.shortLabel} · ${ev.metric.description}`}
                              className="flex-1 min-w-0 text-[13px] text-[#EDEDED] truncate"
                            >
                              {plainLabel}
                            </span>

                            {/* Value in mono right-aligned next to the bar */}
                            <span className="font-mono text-[13px] font-medium text-[#EDEDED] tabular-nums text-right shrink-0 w-16 sm:w-20">
                              {ev.formattedValue}
                            </span>

                            {/* Thin percentile bar with 50th tick + percentage-only tooltip on bar hover/tap */}
                            <div
                              className="relative w-28 sm:w-44 shrink-0 py-2 -my-2 flex items-center"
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
                                  className="pointer-events-none absolute bottom-full left-1/2 -translate-x-1/2 mb-1 z-30 whitespace-nowrap rounded-md bg-[#111113] border border-white/[0.14] px-2 py-0.5 font-mono text-[11px] font-medium text-[#EDEDED] tabular-nums shadow-[0_6px_18px_rgba(0,0,0,0.55)]"
                                >
                                  {pctLabel}
                                </div>
                              )}
                              <div className="relative w-full h-1.5 bg-[#232327] rounded-full overflow-hidden">
                                <div
                                  className="absolute top-0 bottom-0 left-1/2 w-px bg-white/[0.25] z-10"
                                  aria-hidden="true"
                                />
                                {ev.percentile !== null && (
                                  <div
                                    className={`h-full rounded-full ${style.bar} transition-[width] duration-200`}
                                    style={{ width: `${Math.max(4, pct)}%` }}
                                  />
                                )}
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
    </section>
  );
}
