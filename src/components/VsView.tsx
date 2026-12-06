import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Share, X } from 'lucide-react';
import {
  buildVsRows,
  type ExportCardPayload,
  type VsComparisonRow,
  type VsRadarAxis,
} from '../lib/cardRenderer';
import { formatShortClubName } from '../lib/csvAdapter';
import { posterFields, resultHeadline } from '../lib/poster';
import { computePercentileRank, getMetricValue } from '../lib/statsEngine';
import { getRoleBenchmarks } from '../services/playerRepository';
import type {
  MetricDefinition,
  Player,
  RoleBenchmark,
  RoleGroup,
  StatMode,
} from '../types/player';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';
import { CopyLinkButton, PosterCutout, useCountUp } from './Poster';
import { RadarPlot, type RadarAxisPoint } from './RadarPlot';

interface VsViewProps {
  allPlayers: Player[];
  playerA: Player;
  playerB: Player | null;
  minMinutes: number;
  metricsById: Record<string, MetricDefinition>;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onOpenProfile: (player: Player) => void;
  onExportCard: (payload: ExportCardPayload) => void;
}

interface VsMatchupProps extends Omit<VsViewProps, 'playerB'> {
  playerB: Player;
}

interface SectionSpec {
  id: string;
  title: string;
  note?: string;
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
  goalsPerShot: 'Goals per shot',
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
  xgot: 'Expected goals on target',
  bigChancesMissed: 'Big chances missed',
  touchesInBox: 'Touches in opposition box',
  dribbles: 'Successful dribbles',
  dribblePct: 'Dribble success',
  keyPasses: 'Chances created',
  bigChancesCreated: 'Big chances created',
  lineBreakingPasses: 'Line-breaking passes',
  passesCompleted: 'Accurate passes',
  passPct: 'Pass accuracy',
  longBalls: 'Accurate long balls',
  tackles: 'Tackles',
  clearances: 'Clearances',
  blocks: 'Blocks',
  recoveries: 'Recoveries',
  defensiveActions: 'Defensive actions',
  possWonFinalThird: 'Possession won in final third',
  goalsPrevented: 'Goals prevented',
  highClaims: 'High claims',
  sweeperActions: 'Sweeper actions',
  rating: 'FotMob rating',
};

const OUTFIELD_SECTIONS: SectionSpec[] = [
  {
    id: 'scoring',
    title: 'Scoring',
    metricIds: ['goals', 'npGoals', 'goalContrib', 'npGoalContrib', 'xg', 'touchesInBox', 'dribbles'],
  },
  {
    id: 'shooting',
    title: 'Shooting',
    metricIds: ['shots', 'shotsOnTarget', 'sotPct', 'goalsPerShot', 'xgot'],
  },
  {
    id: 'creating',
    title: 'Creating',
    metricIds: ['assists', 'xa', 'keyPasses', 'bigChancesCreated', 'passPct', 'crosses', 'foulsDrawn'],
  },
  {
    id: 'defending',
    title: 'Defending',
    metricIds: ['tackles', 'tacklesWon', 'interceptions', 'tklPlusInt', 'clearances', 'recoveries'],
  },
  {
    id: 'discipline',
    title: 'Discipline',
    note: 'Fewer is better.',
    metricIds: ['foulsCommitted', 'yellowCards', 'redCards'],
  },
  {
    id: 'teamContext',
    title: 'Team context',
    note: 'Influenced by team strength.',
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
    metricIds: ['goalsConceded', 'goalsPrevented', 'cleanSheets', 'csPct'],
  },
  {
    id: 'discipline',
    title: 'Discipline',
    note: 'Fewer is better.',
    metricIds: ['foulsCommitted', 'yellowCards', 'redCards'],
  },
  {
    id: 'teamContext',
    title: 'Team context',
    note: 'Influenced by team strength.',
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

function VsMatchupView({
  allPlayers,
  playerA,
  playerB,
  minMinutes,
  metricsById,
  onSelectPlayerA,
  onSelectPlayerB,
  onOpenProfile,
  onExportCard,
}: VsMatchupProps) {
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

  // Always compute peer rankings using per-90 rates for dual profile overlay radar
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
    const radarIds = isGKMatchup ? GK_RADAR_AXIS_IDS : OUTFIELD_RADAR_AXIS_IDS;

    for (const id of radarIds) {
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
  }, [isGKMatchup, metricsById, playerA, playerB, benchmarkA, benchmarkB]);

  const rows = useMemo(
    () =>
      buildVsRows(playerA, playerB, orderedMetrics, mode, {
        plainLabels: PLAIN_METRIC_LABELS,
      }),
    [playerA, playerB, orderedMetrics, mode]
  );

  // Scoreline for the masthead: how many compared stats each side leads.
  const tally = useMemo(() => {
    let a = 0;
    let b = 0;
    for (const r of rows) {
      if (r.winner === 'A') a += 1;
      else if (r.winner === 'B') b += 1;
    }
    return { a, b };
  }, [rows]);

  const result = useMemo(
    () => resultHeadline(playerA.lastName, playerB.lastName, tally.a, tally.b, rows.length),
    [playerA.lastName, playerB.lastName, tally, rows.length]
  );
  const [fieldA, fieldB] = useMemo(
    () => posterFields(playerA.squad, playerB.squad),
    [playerA.squad, playerB.squad]
  );
  const matchupKey = `${playerA.id}|${playerB.id}|${mode}`;
  const shownA = useCountUp(tally.a, matchupKey);
  const shownB = useCountUp(tally.b, matchupKey);

  const openShare = () =>
    onExportCard({
      kind: 'vs',
      playerA,
      playerB,
      rows,
      radarAxes: exportRadarAxes,
      mode,
      minMinutes,
    });

  const rowsByMetricId = useMemo(() => {
    const map: Record<string, VsComparisonRow> = {};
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
          .filter((r): r is VsComparisonRow => Boolean(r)),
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

  const exportRadarAxes: VsRadarAxis[] = useMemo(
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

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* The poster: two club colour fields, two cut-outs, the scoreline between them */}
      <div className="relative bg-canvas border border-line rounded-2xl min-w-0">
        <div className="relative h-[300px] min-[430px]:h-[330px] sm:h-[400px] lg:h-[460px] overflow-hidden rounded-t-2xl">
          <div
            aria-hidden="true"
            className="absolute inset-y-0 left-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] [clip-path:polygon(0_0,100%_0,calc(100%-40px)_100%,0_100%)] sm:[clip-path:polygon(0_0,100%_0,calc(100%-72px)_100%,0_100%)]"
            style={{ backgroundColor: fieldA.fill }}
          >
            <PosterCutout
              player={playerA}
              ink={fieldA.ink}
              from="left"
              className="absolute bottom-[52px] sm:bottom-[64px] left-[42%] -translate-x-1/2 h-[60%] min-[430px]:h-[64%] sm:h-[84%] w-auto max-w-none"
            />
          </div>
          <div
            aria-hidden="true"
            className="absolute inset-y-0 right-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] [clip-path:polygon(40px_0,100%_0,100%_100%,0_100%)] sm:[clip-path:polygon(72px_0,100%_0,100%_100%,0_100%)]"
            style={{ backgroundColor: fieldB.fill }}
          >
            <PosterCutout
              player={playerB}
              ink={fieldB.ink}
              from="right"
              className="absolute bottom-[52px] sm:bottom-[64px] left-[58%] -translate-x-1/2 h-[60%] min-[430px]:h-[64%] sm:h-[84%] w-auto max-w-none"
            />
          </div>

          {/* Black band with the names; the score slab rises out of it */}
          <div className="absolute inset-x-0 bottom-0 h-[76px] sm:h-[100px] bg-canvas" />
          <div className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 px-3 sm:px-6 pb-2.5 sm:pb-4">
            <button
              type="button"
              onClick={() => onOpenProfile(playerA)}
              title={`Open ${playerA.name}'s profile`}
              className="group min-w-0 flex-1 text-left rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name lg:text-hero leading-[0.9] text-white truncate">
                {playerA.lastName}
              </span>
              <span className="mt-1 sm:mt-1.5 flex items-center gap-1.5 text-meta sm:text-xs text-ink-3 min-w-0">
                <span aria-hidden="true" className="size-2 shrink-0 bg-signal" />
                <ClubBadge squad={playerA.squad} size={14} />
                <span className="truncate text-ink-2">{formatShortClubName(playerA.squad)}</span>
                <span className="hidden md:inline tabular-nums whitespace-nowrap">
                  · {playerA.minutes.toLocaleString('en-US')} min
                </span>
              </span>
            </button>

            <div className="shrink-0 -mb-2.5 sm:-mb-4 px-3 sm:px-7 pt-2.5 sm:pt-4 pb-2.5 sm:pb-4 bg-canvas text-center">
              <span className="block label-quiet text-ink-4 whitespace-nowrap">Stats won</span>
              <div
                aria-label={`${playerA.lastName} leads ${tally.a} stats, ${playerB.lastName} leads ${tally.b}`}
                className="font-editorial text-name min-[430px]:text-hero lg:text-score leading-[0.9] flex items-center justify-center gap-1.5 sm:gap-3 select-none tabular-nums text-white"
              >
                <span className={tally.a >= tally.b ? '' : 'opacity-40'}>{shownA}</span>
                <span aria-hidden="true" className="text-ink-4 text-[0.55em]">
                  –
                </span>
                <span className={tally.b >= tally.a ? '' : 'opacity-40'}>{shownB}</span>
              </div>
              <span className="block text-meta text-ink-4 mt-0.5 whitespace-nowrap tabular-nums">
                of {rows.length} stats
              </span>
            </div>

            <button
              type="button"
              onClick={() => onOpenProfile(playerB)}
              title={`Open ${playerB.name}'s profile`}
              className="group min-w-0 flex-1 text-right rounded-md focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name lg:text-hero leading-[0.9] text-white truncate">
                {playerB.lastName}
              </span>
              <span className="mt-1 sm:mt-1.5 flex items-center justify-end gap-1.5 text-meta sm:text-xs text-ink-3 min-w-0">
                <span className="hidden md:inline tabular-nums whitespace-nowrap">
                  {playerB.minutes.toLocaleString('en-US')} min ·
                </span>
                <span className="truncate text-ink-2">{formatShortClubName(playerB.squad)}</span>
                <ClubBadge squad={playerB.squad} size={14} />
                <span aria-hidden="true" className="size-2 shrink-0 bg-rival" />
              </span>
            </button>
          </div>
        </div>

        {/* Player pickers sit on the fields, outside the clipped area so their menus can open */}
        <div className="absolute top-2.5 sm:top-3 left-2.5 sm:left-3 z-10 rounded-lg bg-canvas px-2.5">
          <PlayerCombobox
            ariaLabel="Select first player"
            selected={playerA}
            players={compatiblePool}
            allPlayers={allPlayers}
            isGKMatchup={isGKMatchup}
            onSelect={onSelectPlayerA}
            align="left"
          />
        </div>
        <div className="absolute top-2.5 sm:top-3 right-2.5 sm:right-3 z-10 rounded-lg bg-canvas px-2.5">
          <PlayerCombobox
            ariaLabel="Select second player"
            selected={playerB}
            players={compatiblePool}
            allPlayers={allPlayers}
            isGKMatchup={isGKMatchup}
            onSelect={onSelectPlayerB}
            align="right"
          />
        </div>

        {/* The result, and the two ways to pass it on */}
        <div className="border-t border-line px-4 sm:px-6 py-4 sm:py-5 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div className="min-w-0 text-center md:text-left">
            <p className="font-editorial text-figure min-[430px]:text-name leading-[0.95] text-signal">
              {result.headline}
            </p>
            <p className="mt-1.5 text-body text-ink-3 tabular-nums">
              {result.detail} · {mode === 'per90' ? 'per 90 minutes' : 'season totals'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={openShare}
              className="flex-1 md:flex-initial inline-flex items-center justify-center gap-2 h-11 px-5 text-body font-semibold text-signal-ink bg-ink hover:bg-white rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <Share className="w-4 h-4" strokeWidth={2} />
              Share this result
            </button>
            <CopyLinkButton className="flex-1 md:flex-initial" />
          </div>
        </div>

        {isGKMatchup && (
          <p className="px-4 pb-4 text-xs text-ink-4 text-center">
            Goalkeepers can only be compared with goalkeepers
          </p>
        )}
      </div>

      {/* Main Comparison Card + Dual Radar Overlay (Mobile order: Comparison card -> Radar) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-w-0">
        {/* Head-to-Head Comparison Card */}
        <div className="lg:col-span-7 bg-surface border border-line rounded-2xl py-5 sm:py-6 px-2 sm:px-4 min-w-0">
          {/* Card Header with "?" Popover + Totals / Per 90 Toggle */}
          <div className="px-2 pb-4 border-b border-line flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 sm:gap-2">
              <h2 className="text-title font-medium text-ink">Head-to-head stats</h2>
              <button
                ref={statsInfoButtonRef}
                type="button"
                onClick={() =>
                  setActivePopover((prev) => (prev === 'stats' ? null : 'stats'))
                }
                aria-expanded={activePopover === 'stats'}
                aria-label="How head-to-head comparison works"
                className="group min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1 rounded-md inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
              >
                <span
                  aria-hidden="true"
                  className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
                >
                  ?
                </span>
              </button>
            </div>

            {/* Totals / Per 90 Toggle */}
            <div
              className="inline-flex items-center gap-1 p-1 bg-sunken border border-line rounded-lg h-11 sm:h-9 shrink-0"
              role="group"
              aria-label="Comparison stat display mode"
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

          {/* Grouped Stat Sections (identical non-interactive rows) */}
          <div className="divide-y divide-line">
            {groupedSections.map((sec) => (
              <div key={sec.id} className="py-4 first:pt-3 last:pb-1">
                <div className="px-2 pb-2 flex flex-wrap items-baseline justify-between gap-2">
                  <h3 className="label-quiet text-ink-4">
                    {sec.title}
                  </h3>
                  {sec.note && (
                    <span className="text-xs text-ink-4 text-right ml-auto">{sec.note}</span>
                  )}
                </div>

                <div>
                  {sec.rows.map((row) => {
                    const aWins = row.winner === 'A';
                    const bWins = row.winner === 'B';

                    // Hue is the side (A yellow, B blue); the lead shows as strength.
                    const barColorA = aWins ? 'bg-signal' : 'bg-signal opacity-35';
                    const barColorB = bWins ? 'bg-rival' : 'bg-rival opacity-35';
                    const valColorA = aWins ? 'text-ink font-medium' : 'text-ink-3';
                    const valColorB = bWins ? 'text-ink font-medium' : 'text-ink-3';

                    return (
                      <div
                        key={row.metric.id}
                        className="w-full min-h-[56px] px-1 py-2.5 flex flex-col justify-center gap-1.5 md:min-h-0 md:px-2 md:grid md:grid-cols-[66px_1fr_168px_1fr_66px] md:items-center md:gap-3"
                      >
                        {/* Centered Plain Metric Label (line 1 on mobile, center col on md+) */}
                        <div className="text-center px-1 min-w-0 md:order-3">
                          <div className="text-xs font-medium leading-snug text-ink">
                            {row.plainLabel}
                          </div>
                        </div>

                        {/* Line 2 on mobile: left value, left bar, right bar, right value (md:contents flattens into 5-col grid) */}
                        <div className="flex items-center gap-1.5 w-full md:contents">
                          {/* Player A Value */}
                          <div
                            className={`w-10 md:w-auto shrink-0 text-meta md:text-body tabular-nums md:order-1 ${valColorA}`}
                          >
                            {row.formattedA}
                          </div>

                          {/* Player A Bar (grows right-to-left) */}
                          <div className="flex-1 min-w-[100px] md:min-w-0 flex justify-end md:order-2">
                            <div className="w-full h-2 bg-raised rounded-l-full flex justify-end overflow-hidden">
                              {row.widthA > 0 && (
                                <div
                                  className={`h-full rounded-l-full ${barColorA}`}
                                  style={{ width: `${Math.max(4, row.widthA)}%` }}
                                />
                              )}
                            </div>
                          </div>

                          {/* Player B Bar (grows left-to-right) */}
                          <div className="flex-1 min-w-[100px] md:min-w-0 flex justify-start md:order-4">
                            <div className="w-full h-2 bg-raised rounded-r-full flex justify-start overflow-hidden">
                              {row.widthB > 0 && (
                                <div
                                  className={`h-full rounded-r-full ${barColorB}`}
                                  style={{ width: `${Math.max(4, row.widthB)}%` }}
                                />
                              )}
                            </div>
                          </div>

                          {/* Player B Value */}
                          <div
                            className={`w-10 md:w-auto shrink-0 text-right text-meta md:text-body tabular-nums md:order-5 ${valColorB}`}
                          >
                            {row.formattedB}
                          </div>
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
            <div className="mx-2 mt-3 pt-3 border-t border-line text-xs text-ink-3">
              Different positions: {playerA.lastName} ({ROLE_SINGULAR[playerA.roleGroup]}) vs{' '}
              {playerB.lastName} ({ROLE_SINGULAR[playerB.roleGroup]}).
            </div>
          )}
        </div>

        {/* Dual Profile Overlay Radar */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 bg-surface border border-line rounded-2xl p-4 sm:p-6 flex flex-col justify-between min-w-0">
          <div className="pb-3 border-b border-line mb-3 flex items-center justify-between gap-3">
            <h2 className="text-title font-medium text-ink">Dual profile overlay</h2>
            <button
              ref={radarInfoButtonRef}
              type="button"
              onClick={() =>
                setActivePopover((prev) => (prev === 'radar' ? null : 'radar'))
              }
              aria-expanded={activePopover === 'radar'}
              aria-label="Explain dual profile overlay"
              className="group min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 -my-2 -mr-2 sm:my-0 sm:-mr-1 p-1 rounded-md inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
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

      {/* Portal Popover / Mobile Centered Modal for "?" Explanations */}
      {activePopover &&
        typeof document !== 'undefined' &&
        createPortal(
          isMobileViewport ? (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/70"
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
                className="w-full max-w-[90vw] sm:max-w-sm rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
              >
                <div className="flex items-start justify-between gap-3 mb-2.5">
                  <h3 className="text-body font-semibold text-ink">
                    {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActivePopover(null)}
                    aria-label="Close explanation"
                    className="w-11 h-11 sm:w-7 sm:h-7 -mt-2 -mr-2 sm:-mt-1 sm:-mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                  >
                    <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
                  </button>
                </div>
                {activePopover === 'radar' ? (
                  <>
                    <p className="text-xs leading-relaxed text-ink-2">
                      The overlay puts both players&apos; profiles on one chart so you can see
                      where each is stronger.
                    </p>
                    <p className="text-xs leading-relaxed text-ink-2 mt-2">
                      Each axis shows a per-90 percentile: how a player&apos;s rate compares with
                      other players in his own position across Europe&apos;s top 5 leagues. Per-90
                      rates keep playing time from distorting the shape, so this chart doesn&apos;t
                      change with the Totals / Per 90 toggle.
                    </p>
                    <p className="text-xs leading-relaxed text-ink-2 mt-2">
                      The wider a player&apos;s outline, the stronger he is across more areas.
                      Where the two outlines separate shows where one clearly leads.
                    </p>
                  </>
                ) : (
                  <p className="text-xs leading-relaxed text-ink-2">
                    Bars compare the two players&apos; displayed values head to head, and the
                    better performer of each stat gets the yellow bar. For fouls and cards, a lower
                    number is better. Team stats are influenced by team strength.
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
              className="fixed z-50 rounded-2xl bg-overlay border border-line-strong p-5 shadow-[0_18px_42px_rgba(0,0,0,0.68)] text-left"
            >
              <div className="flex items-start justify-between gap-3 mb-2.5">
                <h3 className="text-body font-semibold text-ink">
                  {activePopover === 'radar' ? 'Dual profile overlay' : 'How to read this'}
                </h3>
                <button
                  type="button"
                  onClick={() => setActivePopover(null)}
                  aria-label="Close explanation"
                  className="w-7 h-7 -mt-1 -mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
              {activePopover === 'radar' ? (
                <>
                  <p className="text-xs leading-relaxed text-ink-2">
                    The overlay puts both players&apos; profiles on one chart so you can see where
                    each is stronger.
                  </p>
                  <p className="text-xs leading-relaxed text-ink-2 mt-2">
                    Each axis shows a per-90 percentile: how a player&apos;s rate compares with
                    other players in his own position across Europe&apos;s top 5 leagues. Per-90
                    rates keep playing time from distorting the shape, so this chart doesn&apos;t
                    change with the Totals / Per 90 toggle.
                  </p>
                  <p className="text-xs leading-relaxed text-ink-2 mt-2">
                    The wider a player&apos;s outline, the stronger he is across more areas. Where
                    the two outlines separate shows where one clearly leads.
                  </p>
                </>
              ) : (
                <p className="text-xs leading-relaxed text-ink-2">
                  Bars compare the two players&apos; displayed values head to head, and the better
                  performer of each stat gets the yellow bar. For fouls and cards, a lower number is
                  better. Team stats are influenced by team strength.
                </p>
              )}
            </div>
          ),
          document.body
        )}
    </section>
  );
}

export function VsView(props: VsViewProps) {
  if (!props.playerB) {
    return (
      <VsOpponentPicker
        allPlayers={props.allPlayers}
        playerA={props.playerA}
        onSelectPlayerA={props.onSelectPlayerA}
        onSelectPlayerB={props.onSelectPlayerB}
        onOpenProfile={props.onOpenProfile}
      />
    );
  }

  return <VsMatchupView {...props} playerB={props.playerB} />;
}

/**
 * Half-filled VS state: player A is locked in, slot B waits for a pick.
 * Reached from the profile Compare action and from a cleared opponent.
 */
function VsOpponentPicker({
  allPlayers,
  playerA,
  onSelectPlayerA,
  onSelectPlayerB,
  onOpenProfile,
}: {
  allPlayers: Player[];
  playerA: Player;
  onSelectPlayerA: (player: Player) => void;
  onSelectPlayerB: (player: Player) => void;
  onOpenProfile: (player: Player) => void;
}) {
  const isGK = playerA.roleGroup === 'GK';
  const compatiblePool = useMemo(
    () => allPlayers.filter((p) => (isGK ? p.roleGroup === 'GK' : p.roleGroup !== 'GK')),
    [allPlayers, isGK]
  );
  const opponentPool = useMemo(
    () => compatiblePool.filter((p) => p.id !== playerA.id),
    [compatiblePool, playerA.id]
  );
  const minutesA = useMemo(() => getMinutesBreakdown(playerA), [playerA]);

  return (
    <section aria-label="VS Head-to-Head Comparison" className="space-y-6 min-w-0">
      {/* Dual Player Selector: A filled, B open */}
      <div className="bg-surface border border-line rounded-2xl p-4 sm:p-6 min-w-0">
        <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-2.5 sm:gap-4 md:gap-5 items-start md:items-center">
          {/* Player A Selector & Identity */}
          <div className="min-w-0 space-y-2.5 sm:space-y-3">
            <PlayerCombobox
              ariaLabel="Select first player"
              selected={playerA}
              players={compatiblePool}
              allPlayers={allPlayers}
              isGKMatchup={isGK}
              onSelect={onSelectPlayerA}
              align="left"
            />
            <div className="pt-0.5 sm:pt-1 min-w-0">
              <button
                type="button"
                onClick={() => onOpenProfile(playerA)}
                className="text-left group focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 rounded-md max-w-full"
              >
                <div className="flex mb-2 sm:mb-3">
                  <PlayerAvatar player={playerA} size={56} className="sm:hidden" />
                  <span className="hidden sm:contents"><PlayerAvatar player={playerA} size={88} /></span>
                </div>
                <div className="label-quiet text-ink-3 truncate mb-0.5">
                  {playerA.firstName || ' '}
                </div>
                <div className="font-editorial text-title min-[430px]:text-figure md:text-name text-ink group-hover:text-white transition-colors duration-150 leading-[0.95] break-words">
                  {playerA.lastName}
                </div>
              </button>
              <div className="text-meta sm:text-xs text-ink-3 mt-1.5 sm:mt-2 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                <ClubBadge squad={playerA.squad} size={16} />
                <span className="text-ink font-medium">
                  {formatShortClubName(playerA.squad)}
                </span>
                <span className="hidden sm:inline">·</span>
                <span className="hidden sm:inline">{playerA.league}</span>
                <span>·</span>
                <span className="">{playerA.roleGroup}</span>
              </div>

              <div className="mt-2.5 sm:mt-3 w-full md:max-w-[240px]">
                <div className="text-meta text-ink-4 tabular-nums truncate">
                  {playerA.minutes.toLocaleString('en-US')} /{' '}
                  {minutesA.totalPossible.toLocaleString('en-US')} min
                </div>
                <div className="mt-1.5 w-full h-1.5 bg-raised rounded-full overflow-hidden">
                  <div
                    className="h-full bg-neutral-bar rounded-full"
                    style={{ width: `${minutesA.fillPct}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Static VS Mark */}
          <div className="flex items-center justify-center self-center pt-6 md:pt-0 px-0.5">
            <div
              aria-hidden="true"
              className="font-editorial text-figure sm:text-name leading-none text-ink-3 select-none text-center"
            >
              VS
            </div>
          </div>

          {/* Player B Empty Slot */}
          <div className="min-w-0 space-y-2.5 sm:space-y-3 text-right">
            <PlayerCombobox
              ariaLabel="Select second player"
              selected={null}
              placeholder="Select player"
              players={opponentPool}
              allPlayers={allPlayers}
              isGKMatchup={isGK}
              onSelect={onSelectPlayerB}
              align="right"
            />
            <div className="pt-0.5 sm:pt-1 min-w-0">
              <p className="font-editorial text-figure sm:text-name text-ink-4 leading-tight">
                Opponent
              </p>
              <p className="text-meta sm:text-xs text-ink-4 mt-1.5 sm:mt-2 leading-relaxed">
                Choose a {ROLE_SINGULAR[playerA.roleGroup]} to compare.
              </p>
            </div>
          </div>
        </div>

        {isGK && (
          <p className="mt-4 pt-3 border-t border-line-soft text-xs text-ink-4 text-center">
            Goalkeepers can only be compared with goalkeepers
          </p>
        )}
      </div>

      {/* Prompt until the matchup is complete */}
      <div className="bg-surface border border-line rounded-2xl px-6 py-12 sm:py-16 text-center">
        <p className="text-body font-medium text-ink">Choose an opponent</p>
        <p className="text-xs text-ink-3 mt-1.5 max-w-sm mx-auto leading-relaxed">
          Pick a second player above to unlock the head-to-head stats, the radar overlay and
          the shareable card.
        </p>
      </div>
    </section>
  );
}

interface PlayerComboboxProps {
  ariaLabel: string;
  selected: Player | null;
  players: Player[];
  allPlayers: Player[];
  isGKMatchup: boolean;
  onSelect: (player: Player) => void;
  align: 'left' | 'right';
  placeholder?: string;
}

function PlayerCombobox({
  ariaLabel,
  selected,
  players,
  allPlayers,
  isGKMatchup,
  onSelect,
  align,
  placeholder = 'Select player',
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
    <div ref={containerRef} className="relative min-w-0">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`h-11 sm:h-8 flex items-center gap-1.5 rounded-lg text-xs transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
          selected
            ? `text-ink-3 hover:text-ink ${align === 'right' ? 'ml-auto' : ''}`
            : 'w-full justify-between px-3 bg-sunken border border-dashed border-line-strong hover:border-line-hover text-ink-3'
        }`}
        aria-expanded={open}
        aria-label={ariaLabel}
      >
        <span className="font-medium truncate min-w-0 text-left">
          {selected ? 'Change player' : placeholder}
        </span>
        <ChevronDown className="w-4 h-4 shrink-0" strokeWidth={1.5} />
      </button>

      {open && (
        <div
          className={`absolute z-40 mt-1.5 w-[min(280px,calc(100vw-4rem))] sm:w-full sm:min-w-[280px] bg-surface border border-line rounded-xl shadow-[0_8px_24px_rgba(0,0,0,0.45)] overflow-hidden text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          <div className="flex items-center gap-2 px-3 py-2.5 border-b border-line">
            <Search className="w-4 h-4 text-ink-4 shrink-0" strokeWidth={1.5} />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isGKMatchup ? 'Filter goalkeepers' : 'Filter outfield players'}
              className="w-full bg-transparent text-base sm:text-xs text-ink placeholder-ink-4 focus:outline-none"
            />
          </div>
          <div className="max-h-64 overflow-y-auto divide-y divide-line-soft">
            {filtered.length === 0 ? (
              <div className="px-3 py-6 text-center text-xs text-ink-3">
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
                    className={`w-full min-h-[48px] sm:min-h-0 px-3 py-2.5 flex items-center gap-2.5 text-left hover:bg-raised transition-colors duration-150 ${
                      p.id === selected?.id ? 'bg-raised' : ''
                    }`}
                  >
                    <PlayerAvatar player={p} size={30} />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-medium text-ink truncate">{p.name}</span>
                      <span className="block text-xs text-ink-3 truncate">
                        {formatShortClubName(p.squad)} · {p.roleGroup}
                      </span>
                    </span>
                  </button>
                ))}
                {(isGKMatchup || hiddenGKMatch) && (
                  <div className="px-3 py-2 text-meta text-ink-4 bg-sunken">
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
