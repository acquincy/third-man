import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeftRight, ChevronDown, Download, Search, X } from 'lucide-react';
import {
  buildVerdictRows,
  type ExportCardPayload,
  type VerdictComparisonRow,
  type VerdictRadarAxis,
} from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/csvAdapter';
import { computePercentileRank, getMetricValue } from '../lib/statsEngine';
import { getRoleBenchmarks } from '../services/playerRepository';
import type {
  CuratedMatchup,
  MetricDefinition,
  Player,
  RoleBenchmark,
  RoleGroup,
  StatMode,
} from '../types/player';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';

interface VerdictViewProps {
  allPlayers: Player[];
  playerA: Player;
  playerB: Player;
  matchups: CuratedMatchup[];
  minMinutes: number;
  metricsById: Record<string, MetricDefinition>;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onSwapPlayers: () => void;
  onOpenDossier: (player: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

interface SectionSpec {
  id: string;
  title: string;
  note?: string;
  neutral?: boolean;
  metricIds: string[];
}

const PLAIN_METRIC_LABELS: Record<string, string> = {
  goals: 'Goals',
  npGoals: 'Non-penalty goals',
  goalContrib: 'Goals + assists',
  npGoalContrib: 'Goals + assists (no pens)',
  xg: 'Expected goals',
  shots: 'Shots',
  shotsOnTarget: 'Shots on target',
  sotPct: 'Shot accuracy',
  shotConversion: 'Shot conversion',
  assists: 'Assists',
  crosses: 'Crosses',
  foulsDrawn: 'Fouls drawn',
  xa: 'Expected assists',
  tacklesWon: 'Tackles won',
  interceptions: 'Interceptions',
  tklPlusInt: 'Tackles + interceptions',
  foulsCommitted: 'Fouls committed',
  yellowCards: 'Yellow cards',
  redCards: 'Red cards',
  plusMinus90: 'Team goal diff / 90',
  ppm: 'Points per match',
  onOff: 'On-off net / 90',
  savePct: 'Save percentage',
  saves: 'Saves',
  sota: 'Shots faced',
  pkSaves: 'Penalty saves',
  goalsConceded: 'Goals conceded',
  cleanSheets: 'Clean sheets',
  csPct: 'Clean sheet %',
};

const OVERLAPPING_COMPOSITE_IDS = new Set([
  'npGoals',
  'goalContrib',
  'npGoalContrib',
  'tklPlusInt',
]);

const TEAM_CONTEXT_IDS = new Set(['plusMinus90', 'ppm', 'onOff']);
const DISCIPLINE_IDS = new Set(['foulsCommitted', 'yellowCards', 'redCards']);
const NEUTRAL_ROW_IDS = new Set([...TEAM_CONTEXT_IDS, ...DISCIPLINE_IDS]);

const OUTFIELD_SECTIONS: SectionSpec[] = [
  {
    id: 'scoring',
    title: 'Scoring',
    metricIds: ['goals', 'npGoals', 'goalContrib', 'npGoalContrib', 'xg'],
  },
  {
    id: 'shooting',
    title: 'Shooting',
    metricIds: ['shots', 'shotsOnTarget', 'sotPct', 'shotConversion'],
  },
  {
    id: 'creating',
    title: 'Creating',
    metricIds: ['assists', 'crosses', 'foulsDrawn', 'xa'],
  },
  {
    id: 'defending',
    title: 'Defending',
    metricIds: ['tacklesWon', 'interceptions', 'tklPlusInt'],
  },
  {
    id: 'discipline',
    title: 'Discipline',
    metricIds: ['foulsCommitted', 'yellowCards', 'redCards'],
  },
  {
    id: 'teamContext',
    title: 'Team context',
    note: 'Influenced by team strength.',
    neutral: true,
    metricIds: ['plusMinus90', 'ppm', 'onOff'],
  },
];

const GK_SECTIONS: SectionSpec[] = [
  {
    id: 'shotStopping',
    title: 'Shot-stopping',
    metricIds: ['savePct', 'saves', 'sota', 'pkSaves'],
  },
  {
    id: 'goalPrevention',
    title: 'Goal prevention',
    metricIds: ['goalsConceded', 'cleanSheets', 'csPct'],
  },
  {
    id: 'discipline',
    title: 'Discipline',
    metricIds: ['foulsCommitted', 'yellowCards', 'redCards'],
  },
  {
    id: 'teamContext',
    title: 'Team context',
    note: 'Influenced by team strength.',
    neutral: true,
    metricIds: ['plusMinus90', 'ppm', 'onOff'],
  },
];

const OUTFIELD_RADAR_AXIS_IDS = [
  'goals',
  'assists',
  'shots',
  'shotsOnTarget',
  'shotConversion',
  'crosses',
  'foulsDrawn',
  'tklPlusInt',
];

const GK_RADAR_AXIS_IDS = [
  'savePct',
  'saves',
  'cleanSheets',
  'csPct',
  'goalsConceded',
  'sota',
  'pkSaves',
];

const ROLE_SINGULAR: Record<RoleGroup, string> = {
  FWD: 'forward',
  'WNG/AM': 'winger/attacking mid',
  MID: 'midfielder',
  DEF: 'defender',
  GK: 'goalkeeper',
};

const POPOVER_VIEWPORT_MARGIN = 16;

function getOffPitchMinutes(player: Player): number {
  const minPct = player.metrics['Min%'];
  if (minPct === null || minPct === undefined || minPct <= 0 || minPct >= 100) return 0;
  return player.minutes * (100 / minPct - 1);
}

function getMinutesBreakdown(player: Player): { totalPossible: number; fillPct: number } {
  const minPct = player.metrics['Min%'];
  if (minPct !== null && minPct !== undefined && Number.isFinite(minPct) && minPct > 0) {
    const derivedTeamMinutes =
      player.minutes > 0
        ? Math.max(player.minutes, Math.round(player.minutes / (minPct / 100) / 90) * 90)
        : Math.max(0, player.matchesPlayed * 90);
    return {
      totalPossible: derivedTeamMinutes,
      fillPct: Math.min(100, Math.max(0, minPct)),
    };
  }
  const fallbackTotal = Math.max(player.minutes, player.matchesPlayed * 90);
  const fillPct = fallbackTotal > 0 ? Math.min(100, (player.minutes / fallbackTotal) * 100) : 0;
  return { totalPossible: fallbackTotal, fillPct };
}

export function VerdictView({
  allPlayers,
  playerA,
  playerB,
  matchups,
  minMinutes,
  metricsById,
  onSelectPlayerA,
  onSelectPlayerB,
  onSwapPlayers,
  onOpenDossier,
  onExportCard,
}: VerdictViewProps) {
  const [mode, setMode] = useState<StatMode>('total');
  const [benchmarkA, setBenchmarkA] = useState<RoleBenchmark | null>(null);
  const [benchmarkB, setBenchmarkB] = useState<RoleBenchmark | null>(null);
  const [activePopover, setActivePopover] = useState<'stats' | 'radar' | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const [popoverCoords, setPopoverCoords] = useState<{ top: number; left: number; width: number }>({
    top: 16,
    left: 16,
    width: 352,
  });

  const statsInfoButtonRef = useRef<HTMLButtonElement>(null);
  const radarInfoButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  const isGKMatchup = playerA.roleGroup === 'GK' && playerB.roleGroup === 'GK';
  const isMismatchedFamily = (playerA.roleGroup === 'GK') !== (playerB.roleGroup === 'GK');

  // Auto-correct mismatched GK vs outfield pairs if arrived via stale state
  useEffect(() => {
    if (!isMismatchedFamily || allPlayers.length === 0) return;
    const isAGK = playerA.roleGroup === 'GK';
    const compatible =
      allPlayers.find(
        (p) => p.id !== playerA.id && (isAGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK') && p.minutes >= 450
      ) ||
      allPlayers.find(
        (p) => p.id !== playerA.id && (isAGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')
      );
    if (compatible) {
      onSelectPlayerB(compatible);
    }
  }, [isMismatchedFamily, playerA, allPlayers, onSelectPlayerB]);

  const benchmarkMinMinutes = Math.max(minMinutes, 450);

  // Always compute peer rankings using per-90 rates for radar & export card
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      getRoleBenchmarks(playerA.roleGroup, benchmarkMinMinutes, 'per90'),
      getRoleBenchmarks(playerB.roleGroup, benchmarkMinMinutes, 'per90'),
    ]).then(([bmA, bmB]) => {
      if (cancelled) return;
      setBenchmarkA(bmA);
      setBenchmarkB(bmB);
    });
    return () => {
      cancelled = true;
    };
  }, [playerA.roleGroup, playerB.roleGroup, benchmarkMinMinutes]);

  const updatePopoverPlacement = useCallback(() => {
    if (typeof window === 'undefined') return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const mobile = vw < 640;
    setIsMobileViewport(mobile);

    const anchorEl =
      activePopover === 'stats'
        ? statsInfoButtonRef.current
        : activePopover === 'radar'
          ? radarInfoButtonRef.current
          : null;

    if (mobile || !anchorEl) return;

    const btnRect = anchorEl.getBoundingClientRect();
    const width = Math.min(352, vw - POPOVER_VIEWPORT_MARGIN * 2);
    const popHeight = popoverRef.current?.offsetHeight ?? 200;

    const idealLeft = btnRect.left;
    const clampedLeft = Math.max(
      POPOVER_VIEWPORT_MARGIN,
      Math.min(vw - width - POPOVER_VIEWPORT_MARGIN, idealLeft)
    );

    const idealTop = btnRect.bottom + 8;
    const clampedTop = Math.max(
      POPOVER_VIEWPORT_MARGIN,
      Math.min(vh - popHeight - POPOVER_VIEWPORT_MARGIN, idealTop)
    );

    setPopoverCoords({ top: clampedTop, left: clampedLeft, width });
  }, [activePopover]);

  useLayoutEffect(() => {
    if (!activePopover) return;
    updatePopoverPlacement();
    const raf = requestAnimationFrame(updatePopoverPlacement);
    return () => cancelAnimationFrame(raf);
  }, [activePopover, updatePopoverPlacement]);

  useEffect(() => {
    if (!activePopover) return;
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        statsInfoButtonRef.current?.contains(target) ||
        radarInfoButtonRef.current?.contains(target) ||
        popoverRef.current?.contains(target)
      ) {
        return;
      }
      setActivePopover(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActivePopover(null);
      }
    };
    window.addEventListener('resize', updatePopoverPlacement);
    window.addEventListener('scroll', updatePopoverPlacement, true);
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePopoverPlacement);
      window.removeEventListener('scroll', updatePopoverPlacement, true);
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activePopover, updatePopoverPlacement]);

  const sections = isGKMatchup ? GK_SECTIONS : OUTFIELD_SECTIONS;

  const hasBothOffPitchSamples = useMemo(
    () => getOffPitchMinutes(playerA) >= 270 && getOffPitchMinutes(playerB) >= 270,
    [playerA, playerB]
  );

  const orderedMetrics = useMemo(() => {
    const list: MetricDefinition[] = [];
    for (const sec of sections) {
      for (const id of sec.metricIds) {
        if (id === 'onOff' && !hasBothOffPitchSamples) continue;
        const m = metricsById[id];
        if (m) list.push(m);
      }
    }
    return list;
  }, [sections, metricsById, hasBothOffPitchSamples]);

  const { pctMapA, pctMapB } = useMemo(() => {
    const mapA: Record<string, number | null> = {};
    const mapB: Record<string, number | null> = {};
    const neededIds = new Set<string>([
      ...orderedMetrics.map((m) => m.id),
      ...(isGKMatchup ? GK_RADAR_AXIS_IDS : OUTFIELD_RADAR_AXIS_IDS),
    ]);

    for (const id of neededIds) {
      const metric = metricsById[id];
      if (!metric) continue;
      const per90A = getMetricValue(playerA, metric, 'per90');
      const per90B = getMetricValue(playerB, metric, 'per90');
      mapA[id] = benchmarkA
        ? computePercentileRank(per90A, benchmarkA.distributions[id] || [], metric.lowerIsBetter)
        : null;
      mapB[id] = benchmarkB
        ? computePercentileRank(per90B, benchmarkB.distributions[id] || [], metric.lowerIsBetter)
        : null;
    }

    return { pctMapA: mapA, pctMapB: mapB };
  }, [orderedMetrics, isGKMatchup, metricsById, playerA, playerB, benchmarkA, benchmarkB]);

  const { rows, winsA, winsB, ties } = useMemo(
    () =>
      buildVerdictRows(playerA, playerB, orderedMetrics, pctMapA, pctMapB, mode, {
        uncountedIds: OVERLAPPING_COMPOSITE_IDS,
        neutralIds: NEUTRAL_ROW_IDS,
        plainLabels: PLAIN_METRIC_LABELS,
      }),
    [playerA, playerB, orderedMetrics, pctMapA, pctMapB, mode]
  );

  const rowsByMetricId = useMemo(() => {
    const map: Record<string, VerdictComparisonRow> = {};
    for (const r of rows) {
      map[r.metric.id] = r;
    }
    return map;
  }, [rows]);

  const groupedSections = useMemo(() => {
    return sections
      .map((sec) => ({
        ...sec,
        rows: sec.metricIds
          .map((id) => rowsByMetricId[id])
          .filter((r): r is VerdictComparisonRow => Boolean(r)),
      }))
      .filter((sec) => sec.rows.length > 0);
  }, [sections, rowsByMetricId]);

  // Radar axes: always per-90 percentiles vs each player's own role group
  const radarPoints: RadarAxisPoint[] = useMemo(() => {
    const axisIds = isGKMatchup ? GK_RADAR_AXIS_IDS : OUTFIELD_RADAR_AXIS_IDS;
    return axisIds
      .map((id) => metricsById[id])
      .filter((m): m is MetricDefinition => Boolean(m))
      .map((metric) => ({
        id: metric.id,
        shortLabel: metric.shortLabel,
        label: PLAIN_METRIC_LABELS[metric.id] ?? metric.label,
        pctA: pctMapA[metric.id] ?? null,
        valA: '',
        pctB: pctMapB[metric.id] ?? null,
        valB: '',
      }));
  }, [isGKMatchup, metricsById, pctMapA, pctMapB]);

  const exportRadarAxes: VerdictRadarAxis[] = useMemo(
    () =>
      radarPoints.map((pt) => ({
        label: pt.label,
        pctA: pt.pctA,
        pctB: pt.pctB ?? null,
      })),
    [radarPoints]
  );

  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGKMatchup ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGKMatchup]
  );

  const minutesA = useMemo(() => getMinutesBreakdown(playerA), [playerA]);
  const minutesB = useMemo(() => getMinutesBreakdown(playerB), [playerB]);

  const handleApplyPreset = (m: CuratedMatchup) => {
    const foundA = allPlayers.find((p) => p.id === m.playerAId);
    const foundB = allPlayers.find((p) => p.id === m.playerBId);
    if (foundA) onSelectPlayerA(foundA);
    if (foundB) onSelectPlayerB(foundB);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <section aria-label="1v1 Head-to-Head Verdict" className="space-y-6">
      {/* Top Bar: Header + Export Action */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
        <div>
          <h1 className="font-editorial text-3xl sm:text-[34px] font-medium tracking-[-0.02em] text-[#EDEDED] leading-[1.15]">
            1v1 Verdict
          </h1>
          <p className="text-[13px] text-[#9898A0] mt-1.5">
            Head-to-head comparison · {mode === 'per90' ? 'Per 90' : 'Season totals'}
          </p>
        </div>

        <button
          type="button"
          onClick={() =>
            onExportCard({
              kind: 'verdict',
              playerA,
              playerB,
              rows,
              radarAxes: exportRadarAxes,
              winsA,
              winsB,
              ties,
              mode,
              minMinutes,
            })
          }
          className="inline-flex items-center justify-center gap-1.5 h-9 px-4 text-xs font-medium text-[#111113] bg-[#EDEDED] hover:bg-white rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 self-start sm:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
        >
          <Download className="w-4 h-4" strokeWidth={1.5} />
          Export Card
        </button>
      </div>

      {/* Dual Player Selector & Matchup Masthead */}
      <div className="bg-[#19191C] border border-white/[0.08] rounded-2xl p-5 sm:p-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
          {/* Player A Selector & Identity */}
          <div className="md:col-span-4 space-y-3">
            <PlayerCombobox
              ariaLabel="Select first player"
              selected={playerA}
              players={compatiblePool}
              allPlayers={allPlayers}
              isGKMatchup={isGKMatchup}
              onSelect={onSelectPlayerA}
              align="left"
            />
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onOpenDossier(playerA)}
                className="text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 rounded-md"
              >
                {playerA.firstName && (
                  <div className="text-xs text-[#9898A0]">{playerA.firstName}</div>
                )}
                <div className="font-editorial text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-[#EDEDED] group-hover:text-[#10B981] transition-colors duration-150 leading-tight">
                  {playerA.lastName}
                </div>
              </button>
              <div className="text-xs text-[#9898A0] mt-2 flex flex-wrap items-center gap-1.5">
                <span className="text-[#EDEDED] font-medium">
                  {formatShortClubName(playerA.squad)}
                </span>
                <span>·</span>
                <span>{playerA.league}</span>
                <span>·</span>
                <span className="font-mono">{playerA.roleGroup}</span>
              </div>

              {/* Minutes Played Bar (Left-aligned) */}
              <div className="mt-3 max-w-[240px]">
                <div className="font-mono text-[11px] text-[#7E7E85] tabular-nums">
                  {playerA.minutes.toLocaleString('en-US')} /{' '}
                  {minutesA.totalPossible.toLocaleString('en-US')} min
                </div>
                <div className="mt-1.5 w-full h-1.5 bg-[#232327] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#10B981] rounded-full"
                    style={{ width: `${minutesA.fillPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Center Score & Swap */}
          <div className="md:col-span-4 flex flex-col items-center justify-center gap-2.5 py-4 md:py-0 border-y md:border-y-0 border-white/[0.08]">
            <button
              type="button"
              onClick={onSwapPlayers}
              className="p-2 text-[#9898A0] hover:text-[#EDEDED] bg-[#232327] border border-white/[0.08] hover:border-white/[0.16] rounded-lg transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              title="Swap players"
              aria-label="Swap players"
            >
              <ArrowLeftRight className="w-4 h-4" strokeWidth={1.5} />
            </button>

            <div className="text-center">
              <div className="font-mono text-3xl sm:text-[32px] font-medium tabular-nums whitespace-nowrap leading-none">
                <span className={winsA > winsB ? 'text-[#10B981]' : 'text-[#EDEDED]'}>
                  {winsA}
                </span>
                <span className="text-[#6E6E77] mx-2">–</span>
                <span className={winsB > winsA ? 'text-[#10B981]' : 'text-[#EDEDED]'}>
                  {winsB}
                </span>
              </div>
              {ties > 0 && (
                <div className="font-mono text-xs text-[#7E7E85] tabular-nums mt-1.5">
                  {ties} {ties === 1 ? 'draw' : 'draws'}
                </div>
              )}
            </div>
          </div>

          {/* Player B Selector & Identity */}
          <div className="md:col-span-4 space-y-3 md:text-right">
            <PlayerCombobox
              ariaLabel="Select second player"
              selected={playerB}
              players={compatiblePool}
              allPlayers={allPlayers}
              isGKMatchup={isGKMatchup}
              onSelect={onSelectPlayerB}
              align="right"
            />
            <div className="pt-1">
              <button
                type="button"
                onClick={() => onOpenDossier(playerB)}
                className="text-left md:text-right group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 rounded-md"
              >
                {playerB.firstName && (
                  <div className="text-xs text-[#9898A0]">{playerB.firstName}</div>
                )}
                <div className="font-editorial text-3xl sm:text-4xl font-medium tracking-[-0.02em] text-[#EDEDED] group-hover:text-[#10B981] transition-colors duration-150 leading-tight">
                  {playerB.lastName}
                </div>
              </button>
              <div className="text-xs text-[#9898A0] mt-2 flex flex-wrap items-center md:justify-end gap-1.5">
                <span className="text-[#EDEDED] font-medium">
                  {formatShortClubName(playerB.squad)}
                </span>
                <span>·</span>
                <span>{playerB.league}</span>
                <span>·</span>
                <span className="font-mono">{playerB.roleGroup}</span>
              </div>

              {/* Minutes Played Bar (Right-aligned on md+) */}
              <div className="mt-3 max-w-[240px] md:ml-auto text-left md:text-right">
                <div className="font-mono text-[11px] text-[#7E7E85] tabular-nums">
                  {playerB.minutes.toLocaleString('en-US')} /{' '}
                  {minutesB.totalPossible.toLocaleString('en-US')} min
                </div>
                <div className="mt-1.5 w-full h-1.5 bg-[#232327] rounded-full overflow-hidden flex justify-start md:justify-end">
                  <div
                    className="h-full bg-[#10B981] rounded-full"
                    style={{ width: `${minutesB.fillPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>

        {isGKMatchup && (
          <p className="mt-4 pt-3 border-t border-white/[0.06] text-xs text-[#7E7E85] text-center">
            Goalkeepers can only be compared with goalkeepers
          </p>
        )}
      </div>

      {/* Main Comparison Card + Dual Radar Overlay (Mobile order: Comparison card -> Radar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Head-to-Head Comparison Card */}
        <div className="lg:col-span-7 bg-[#19191C] border border-white/[0.08] rounded-2xl py-5 sm:py-6 px-3 sm:px-4">
          {/* Card Header with "?" Popover + Totals / Per 90 Toggle */}
          <div className="px-2 pb-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <h2 className="text-base font-medium text-[#EDEDED]">Head-to-head stats</h2>
              <button
                ref={statsInfoButtonRef}
                type="button"
                onClick={() =>
                  setActivePopover((prev) => (prev === 'stats' ? null : 'stats'))
                }
                aria-expanded={activePopover === 'stats'}
                aria-label="How head-to-head comparison works"
                className="group p-1 rounded-md inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
              >
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-[#7E7E85] group-hover:bg-[#EDEDED] text-[#111113] text-[10px] font-bold inline-flex items-center justify-center leading-none transition-colors duration-150"
                >
                  ?
                </span>
              </button>
            </div>

            {/* Totals / Per 90 Toggle */}
            <div
              className="inline-flex items-center gap-1 p-1 bg-[#111113] border border-white/[0.08] rounded-lg h-9 shrink-0"
              role="group"
              aria-label="Comparison stat display mode"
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

          {/* Grouped Stat Sections (non-interactive rows) */}
          <div className="divide-y divide-white/[0.08]">
            {groupedSections.map((sec) => (
              <div key={sec.id} className="py-4 first:pt-3 last:pb-1">
                <div className="px-2 pb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="text-[11px] font-semibold uppercase tracking-[0.06em] text-[#7E7E85]">
                    {sec.title}
                  </h3>
                  {sec.note && <span className="text-xs text-[#7E7E85]">{sec.note}</span>}
                </div>

                <div>
                  {sec.rows.map((row) => {
                    const aWins = !row.neutral && row.winner === 'A';
                    const bWins = !row.neutral && row.winner === 'B';
                    const isTie = !row.neutral && row.winner === 'tie';

                    const barColorA = row.neutral
                      ? 'bg-[#52525B]'
                      : aWins
                        ? 'bg-[#10B981]'
                        : isTie
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#36363D]';
                    const barColorB = row.neutral
                      ? 'bg-[#52525B]'
                      : bWins
                        ? 'bg-[#10B981]'
                        : isTie
                          ? 'bg-[#F59E0B]'
                          : 'bg-[#36363D]';

                    const valColorA = row.neutral
                      ? 'text-[#C8C8CE]'
                      : aWins
                        ? 'text-[#10B981] font-medium'
                        : isTie
                          ? 'text-[#F59E0B]'
                          : 'text-[#C8C8CE]';
                    const valColorB = row.neutral
                      ? 'text-[#C8C8CE]'
                      : bWins
                        ? 'text-[#10B981] font-medium'
                        : isTie
                          ? 'text-[#F59E0B]'
                          : 'text-[#C8C8CE]';

                    return (
                      <div
                        key={row.metric.id}
                        className="w-full px-2 py-2.5 grid grid-cols-[54px_1fr_116px_1fr_54px] sm:grid-cols-[66px_1fr_168px_1fr_66px] items-center gap-2 sm:gap-3"
                      >
                        {/* Player A Value */}
                        <div className={`font-mono text-[13px] sm:text-sm tabular-nums ${valColorA}`}>
                          {row.formattedA}
                        </div>

                        {/* Player A Bar (grows right-to-left) */}
                        <div className="flex justify-end">
                          <div className="w-full h-2 bg-[#232327] rounded-l-full flex justify-end overflow-hidden">
                            {row.widthA > 0 && (
                              <div
                                className={`h-full rounded-l-full ${barColorA} transition-[width] duration-200`}
                                style={{ width: `${Math.max(4, row.widthA)}%` }}
                              />
                            )}
                          </div>
                        </div>

                        {/* Center Plain Metric Label */}
                        <div className="text-center px-1 min-w-0">
                          <div className="text-xs font-medium text-[#EDEDED] leading-snug">
                            {row.plainLabel}
                          </div>
                          {row.metric.lowerIsBetter &&
                            (row.counted || DISCIPLINE_IDS.has(row.metric.id)) && (
                              <div className="text-[11px] text-[#7E7E85] mt-0.5">Fewer wins</div>
                            )}
                          {!row.counted &&
                            (!row.neutral || DISCIPLINE_IDS.has(row.metric.id)) && (
                              <div className="text-[11px] text-[#7E7E85] mt-0.5">not counted</div>
                            )}
                        </div>

                        {/* Player B Bar (grows left-to-right) */}
                        <div className="flex justify-start">
                          <div className="w-full h-2 bg-[#232327] rounded-r-full flex justify-start overflow-hidden">
                            {row.widthB > 0 && (
                              <div
                                className={`h-full rounded-r-full ${barColorB} transition-[width] duration-200`}
                                style={{ width: `${Math.max(4, row.widthB)}%` }}
                              />
                            )}
                          </div>
                        </div>

                        {/* Player B Value */}
                        <div
                          className={`text-right font-mono text-[13px] sm:text-sm tabular-nums ${valColorB}`}
                        >
                          {row.formattedB}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Conditional Cross-Position Footer Note */}
          {playerA.roleGroup !== playerB.roleGroup && (
            <div className="mx-2 mt-3 pt-3 border-t border-white/[0.08] text-xs text-[#9898A0]">
              Different positions: {playerA.lastName} ({ROLE_SINGULAR[playerA.roleGroup]}) vs{' '}
              {playerB.lastName} ({ROLE_SINGULAR[playerB.roleGroup]}).
            </div>
          )}
        </div>

        {/* Dual Profile Overlay Radar */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 bg-[#19191C] border border-white/[0.08] rounded-2xl p-6 flex flex-col justify-between">
          <div className="pb-3 border-b border-white/[0.08] mb-3 flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-[#EDEDED]">Dual profile overlay</h2>
            <button
              ref={radarInfoButtonRef}
              type="button"
              onClick={() =>
                setActivePopover((prev) => (prev === 'radar' ? null : 'radar'))
              }
              aria-expanded={activePopover === 'radar'}
              aria-label="Explain dual profile overlay"
              className="group p-1 -mr-1 rounded-md inline-flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[#7E7E85] group-hover:bg-[#EDEDED] text-[#111113] text-[10px] font-bold inline-flex items-center justify-center leading-none transition-colors duration-150"
              >
                ?
              </span>
            </button>
          </div>

          <RadarPlot
            points={radarPoints}
            nameA={playerA.lastName}
            nameB={playerB.lastName}
            usePlainLabels
            interactive={false}
            showLegend
          />
        </div>
      </div>

      {/* Recommended Matchups at Bottom of Page */}
      {matchups.length > 0 && (
        <div className="pt-2">
          <h2 className="text-xs font-semibold uppercase tracking-[0.06em] text-[#7E7E85] mb-3">
            Recommended matchups
          </h2>
          <div className="flex flex-wrap items-center gap-2">
            {matchups.map((m) => {
              const isActive =
                (playerA.id === m.playerAId && playerB.id === m.playerBId) ||
                (playerA.id === m.playerBId && playerB.id === m.playerAId);
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleApplyPreset(m)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full border transition-colors duration-150 whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60 ${
                    isActive
                      ? 'bg-[#10B981]/14 border-[#10B981]/50 text-[#EDEDED]'
                      : 'bg-[#19191C] border-white/[0.08] text-[#9898A0] hover:text-[#EDEDED] hover:border-white/[0.16]'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Portal Popover / Mobile Centered Modal for "?" Explanations */}
      {activePopover &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobileViewport ? (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0B0B0D]/75 backdrop-blur-sm"
              onClick={() => setActivePopover(null)}
              role="dialog"
              aria-modal="true"
              aria-label={
                activePopover === 'radar'
                  ? 'Dual profile overlay explanation'
                  : 'How head-to-head comparison works'
              }
            >
              <div
                ref={popoverRef}
                onClick={(e) => e.stopPropagation()}
                className="w-full max-w-sm rounded-2xl bg-[#202024] border border-white/[0.12] p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
              >
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <h3 className="text-sm font-semibold text-[#EDEDED]">
                    {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    aria-label="Close explanation"
                    className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-white/[0.12] bg-[#19191C] hover:bg-[#2A2A30] text-[#9898A0] hover:text-[#EDEDED] inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
                  >
                    <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
                {activePopover === 'radar' ? (
                  <>
                    <p className="text-xs leading-relaxed text-[#D4D4D8]">
                      The overlay puts both players&apos; profiles on one chart so you can see
                      where each is stronger.
                    </p>
                    <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                      Each axis shows a per-90 percentile: how a player&apos;s rate compares with
                      other players in his own position across Europe&apos;s top 5 leagues. Per-90
                      rates keep playing time from distorting the shape, so this chart doesn&apos;t
                      change with the Totals / Per 90 toggle.
                    </p>
                    <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                      The wider a player&apos;s outline, the stronger he is across more areas.
                      Where the two outlines separate shows where one clearly leads.
                    </p>
                  </>
                ) : (
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    Bars compare the two players&apos; displayed values head to head, and the
                    winner of each row gets the point. Stats that overlap with others are shown
                    but don&apos;t count toward the score. Discipline and team stats are shown but
                    don&apos;t count toward the score. The radar uses per-90 rankings against
                    same-role peers, so playing time doesn&apos;t distort it.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div
              ref={popoverRef}
              role="dialog"
              aria-label={
                activePopover === 'radar'
                  ? 'Dual profile overlay explanation'
                  : 'How head-to-head comparison works'
              }
              style={{
                top: `${popoverCoords.top}px`,
                left: `${popoverCoords.left}px`,
                width: `${popoverCoords.width}px`,
              }}
              className="fixed z-50 rounded-2xl bg-[#202024] border border-white/[0.12] p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
            >
              <div className="flex items-start justify-between gap-3 mb-2.5">
                <h3 className="text-sm font-semibold text-[#EDEDED]">
                  {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  aria-label="Close explanation"
                  className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-white/[0.12] bg-[#19191C] hover:bg-[#2A2A30] text-[#9898A0] hover:text-[#EDEDED] inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#10B981]/60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
              {activePopover === 'radar' ? (
                <>
                  <p className="text-xs leading-relaxed text-[#D4D4D8]">
                    The overlay puts both players&apos; profiles on one chart so you can see where
                    each is stronger.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    Each axis shows a per-90 percentile: how a player&apos;s rate compares with
                    other players in his own position across Europe&apos;s top 5 leagues. Per-90
                    rates keep playing time from distorting the shape, so this chart doesn&apos;t
                    change with the Totals / Per 90 toggle.
                  </p>
                  <p className="text-xs leading-relaxed text-[#D4D4D8] mt-2">
                    The wider a player&apos;s outline, the stronger he is across more areas. Where
                    the two outlines separate shows where one clearly leads.
                  </p>
                </>
              ) : (
                <p className="text-xs leading-relaxed text-[#D4D4D8]">
                  Bars compare the two players&apos; displayed values head to head, and the winner
                  of each row gets the point. Stats that overlap with others are shown but
                  don&apos;t count toward the score. Discipline and team stats are shown but
                  don&apos;t count toward the score. The radar uses per-90 rankings against
                  same-role peers, so playing time doesn&apos;t distort it.
                </p>
              )}
            </div>
          ),
          document.body
        )}
    </section>
  );
}

interface PlayerComboboxProps {
  ariaLabel: string;
  selected: Player;
  players: Player[];
  allPlayers: Player[];
  isGKMatchup: boolean;
  onSelect: (player: Player) => void;
  align: 'left' | 'right';
}

function PlayerCombobox({
  ariaLabel,
  selected,
  players,
  allPlayers,
  isGKMatchup,
  onSelect,
  align,
}: PlayerComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [open]);

  const trimmedQuery = query.trim().toLowerCase();

  const filtered = useMemo(() => {
    if (!trimmedQuery) {
      return [...players]
        .filter((p) => p.minutes >= 450)
        .sort((a, b) =>
          isGKMatchup
            ? (b.metrics['Saves'] ?? 0) - (a.metrics['Saves'] ?? 0)
            : (b.metrics['G+A'] ?? 0) - (a.metrics['G+A'] ?? 0)
        )
        .slice(0, 12);
    }
    return players
      .filter((p) =>
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
      )
      .sort((a, b) => b.minutes - a.minutes)
      .slice(0, 14);
  }, [players, trimmedQuery, isGKMatchup]);

  const hiddenGKMatch = useMemo(() => {
    if (!trimmedQuery || isGKMatchup) return false;
    return allPlayers.some(
      (p) =>
        p.roleGroup === 'GK' &&
        `${p.name} ${p.squad} ${p.league} ${p.roleGroup}`.toLowerCase().includes(trimmedQuery)
    );
  }, [allPlayers, trimmedQuery, isGKMatchup]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full h-9 flex items-center justify-between gap-2 px-3 bg-[#232327] border border-white/[0.08] hover:border-white/[0.16] rounded-lg text-xs transition-colors duration-150"
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="text-[#EDEDED] font-medium truncate flex-1 text-left">
          {selected.name}
        </span>
        <ChevronDown className="w-4 h-4 text-[#9898A0] shrink-0" strokeWidth={1.5} />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-full min-w-[280px] bg-[#19191C]/95 backdrop-blur-md border border-white/[0.1] rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.45)] overflow-hidden text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-white/[0.08]">
            <Search className="w-4 h-4 text-[#7E7E85] shrink-0" strokeWidth={1.5} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isGKMatchup ? 'Filter goalkeepers' : 'Filter outfield players'}
              className="w-full bg-transparent text-xs text-[#EDEDED] placeholder-[#7E7E85] focus:outline-none"
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-white/[0.06]">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-[#9898A0]">
                {hiddenGKMatch
                  ? 'Goalkeepers can only be compared with goalkeepers'
                  : 'No matching players'}
              </div>
            ) : (
              <>
                {filtered.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelect(p);
                      setOpen(false);
                    }}
                    className={`w-full px-3 py-2.5 text-left hover:bg-[#232327] transition-colors duration-150 ${
                      p.id === selected.id ? 'bg-[#232327]' : ''
                    }`}
                  >
                    <div className="text-xs font-medium text-[#EDEDED] truncate">{p.name}</div>
                    <div className="text-xs text-[#9898A0] truncate">
                      {formatShortClubName(p.squad)} · {p.roleGroup}
                    </div>
                  </button>
                ))}
                {(isGKMatchup || hiddenGKMatch) && (
                  <div className="px-3 py-2 text-[11px] text-[#7E7E85] bg-[#141417]">
                    Goalkeepers can only be compared with goalkeepers
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
