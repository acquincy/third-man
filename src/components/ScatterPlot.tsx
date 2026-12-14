import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { formatShortClubName } from '../lib/clubs';
import { GROUP_NAME, metricValue } from '../lib/metrics';
import { metric, npGoals, npShots, npxg, per90, type PosGroup, type StatLine } from '../lib/stats';
import type { Player } from '../types/player';
import { PlayerAvatar } from './PlayerAvatar';
import {
  AerialIcon,
  ArrowRightIcon,
  ArrowUpIcon,
  CloseIcon,
  CrosshairIcon,
  DuelIcon,
  GloveIcon,
  PassIcon,
  PressIcon,
  ScatterChartIcon,
  SearchIcon,
  ShieldIcon,
  SparkIcon,
  TackleIcon,
  TargetIcon,
  VsEmblemIcon,
  WallIcon,
  rowIcons,
  type IconComponent,
} from './icons';
import { InfoPopover } from './InfoPopover';
import { SelectMenu, type SelectOption } from './SelectMenu';

export type ScatterPresetId =
  | 'xg_xa'
  | 'shot_quality'
  | 'mid_pass_dribble'
  | 'mid_create_accuracy'
  | 'mid_win_pass'
  | 'mid_recover_lose'
  | 'def_tackle_intercept'
  | 'def_aerial'
  | 'def_clear_block'
  | 'def_beaten_duels'
  | 'gk_prevented';

type PresetGroup = 'Attack' | 'Midfield' | 'Defence' | 'Goalkeepers';

interface ScatterPresetConfig {
  id: ScatterPresetId;
  /** The section of the picker the chart belongs to. */
  group: PresetGroup;
  /** Name in the picker: what goes across, then what goes up. */
  label: string;
  /** Position groups plotted. */
  positions: readonly PosGroup[];
  /** Who is plotted, for the "?". */
  who: string;
  /** What the plotted players are ranked by when there are more than `limit`. */
  rankLabel: string;
  limit: number;
  /** Axis titles. */
  xLabel: string;
  yLabel: string;
  /** Column heads in a dot's card. */
  xShort: string;
  yShort: string;
  /** Decimal places for the x and y figures; whole numbers when omitted. */
  xDecimals?: number;
  yDecimals?: number;
  yIsPercent?: boolean;
  /** Start the y axis just under the lowest value instead of at zero. */
  zoomAxes?: boolean;
  /** The same for the x axis, which may then run below zero. */
  zoomX?: boolean;
  /** A lower figure is the better one on that axis; only the default ranking reads these. */
  xLowerBetter?: boolean;
  yLowerBetter?: boolean;
  /** One more fact for the "?", where an axis needs it. */
  note?: string;
  getX: (p: Player) => number | null;
  getY: (p: Player) => number | null;
  /** Ranking score; when omitted, the two measures on a common scale, added. */
  getRankScore?: (p: Player, x: number, y: number) => number;
  /** The third figure in a dot's card. */
  thirdStat: (p: Player) => { label: string; value: string };
}

/** A player needs this many non-penalty shots before their average chance means anything. */
const MIN_SHOTS_FOR_QUALITY = 15;

/** The position charts plot more of their group than the attack charts: the highest this many. */
const FIELD_LIMIT = 150;

const OUTFIELD: readonly PosGroup[] = ['CB', 'FB', 'CM', 'AM', 'W', 'ST'];
const MIDFIELD: readonly PosGroup[] = ['CM', 'AM'];
const DEFENCE: readonly PosGroup[] = ['CB', 'FB'];

const whole = (n: number | null) => (n === null ? '–' : Math.round(n).toLocaleString('en-US'));
const minutesStat = (p: Player) => ({ label: 'Min', value: whole(p.minutes) });

/** A catalog metric per 90 (or its rate), for players over the minutes bar. */
const fromCatalog = (id: string) => {
  const def = metric(id);
  return (p: Player) => (p.qualified ? metricValue(p, def, 'per90') : null);
};
/** A plain count per 90, for players over the minutes bar. */
const countPer90 = (pick: (line: StatLine) => number | null) => (p: Player) =>
  p.qualified ? per90(pick(p.line), p.minutes) : null;

const MIDFIELD_WHO = 'Central and attacking midfielders over the minutes bar.';
const DEFENCE_WHO = 'Centre-backs and full-backs over the minutes bar.';

export const SCATTER_PRESETS: Record<ScatterPresetId, ScatterPresetConfig> = {
  xg_xa: {
    id: 'xg_xa',
    group: 'Attack',
    label: 'Expected goals vs expected assists',
    positions: OUTFIELD,
    who: 'Outfield players.',
    rankLabel: 'expected goals plus expected assists',
    limit: 100,
    xLabel: 'Expected goals, no penalties',
    yLabel: 'Expected assists',
    xShort: 'npxG',
    yShort: 'xA',
    xDecimals: 1,
    yDecimals: 1,
    getX: (p) => npxg(p.line),
    getY: (p) => p.line.xa,
    getRankScore: (_p, x, y) => x + y,
    thirdStat: (p) => ({
      label: 'G+A',
      value: whole((npGoals(p.line) ?? p.line.goals) + p.line.assists),
    }),
  },
  shot_quality: {
    id: 'shot_quality',
    group: 'Attack',
    label: 'Shots vs chance per shot',
    positions: OUTFIELD,
    who: `Outfield players with at least ${MIN_SHOTS_FOR_QUALITY} shots, penalties left out.`,
    rankLabel: 'expected goals',
    limit: 100,
    xLabel: 'Shots, no penalties',
    yLabel: 'Chance of scoring per shot',
    xShort: 'Shots',
    yShort: 'xG/shot',
    yIsPercent: true,
    zoomAxes: true,
    getX: (p) => {
      const shots = npShots(p.line);
      return shots !== null && shots >= MIN_SHOTS_FOR_QUALITY ? shots : null;
    },
    getY: (p) => {
      const shots = npShots(p.line);
      const x = npxg(p.line);
      return shots !== null && shots >= MIN_SHOTS_FOR_QUALITY && x !== null ? (x / shots) * 100 : null;
    },
    getRankScore: (p) => npxg(p.line) ?? 0,
    thirdStat: (p) => {
      const x = npxg(p.line);
      return { label: 'npxG', value: x === null ? '–' : x.toFixed(1) };
    },
  },
  mid_pass_dribble: {
    id: 'mid_pass_dribble',
    group: 'Midfield',
    label: 'Line-breaking passes vs dribbles',
    positions: MIDFIELD,
    who: MIDFIELD_WHO,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Line-breaking passes per 90',
    yLabel: 'Dribbles completed per 90',
    xShort: 'Passes',
    yShort: 'Dribbles',
    xDecimals: 2,
    yDecimals: 2,
    getX: fromCatalog('lbp'),
    getY: fromCatalog('dribbles'),
    thirdStat: minutesStat,
  },
  mid_create_accuracy: {
    id: 'mid_create_accuracy',
    group: 'Midfield',
    label: 'Chances created vs pass accuracy',
    positions: MIDFIELD,
    who: `${MIDFIELD_WHO} Pass accuracy needs 300 passes.`,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Chances created per 90',
    yLabel: 'Pass accuracy',
    xShort: 'Chances',
    yShort: 'Pass%',
    xDecimals: 2,
    yIsPercent: true,
    zoomAxes: true,
    getX: fromCatalog('chancesCreated'),
    getY: fromCatalog('passPct'),
    thirdStat: minutesStat,
  },
  mid_win_pass: {
    id: 'mid_win_pass',
    group: 'Midfield',
    label: 'Ball-winning vs line-breaking passes',
    positions: MIDFIELD,
    who: MIDFIELD_WHO,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Tackles + interceptions per 90',
    yLabel: 'Line-breaking passes per 90',
    xShort: 'Tkl+Int',
    yShort: 'Passes',
    xDecimals: 2,
    yDecimals: 2,
    note: 'Tackles and interceptions are adjusted for how much of the ball the team has.',
    getX: fromCatalog('tklIntPadj'),
    getY: fromCatalog('lbp'),
    thirdStat: minutesStat,
  },
  mid_recover_lose: {
    id: 'mid_recover_lose',
    group: 'Midfield',
    label: 'Recoveries vs times dispossessed',
    positions: MIDFIELD,
    who: `${MIDFIELD_WHO} Dispossessed needs 300 touches.`,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Recoveries per 90',
    yLabel: 'Dispossessed per 100 touches',
    xShort: 'Recov.',
    yShort: 'Disp.',
    xDecimals: 2,
    yDecimals: 2,
    yLowerBetter: true,
    note: 'Recoveries are adjusted for how much of the ball the team has. Lower is better for dispossessed.',
    getX: fromCatalog('recoveriesPadj'),
    getY: fromCatalog('dispPer100'),
    thirdStat: minutesStat,
  },
  def_tackle_intercept: {
    id: 'def_tackle_intercept',
    group: 'Defence',
    label: 'Tackles vs interceptions',
    positions: DEFENCE,
    who: DEFENCE_WHO,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Tackles per 90',
    yLabel: 'Interceptions per 90',
    xShort: 'Tackles',
    yShort: 'Int.',
    xDecimals: 2,
    yDecimals: 2,
    getX: countPer90((s) => s.tackles),
    getY: countPer90((s) => s.interceptions),
    thirdStat: minutesStat,
  },
  def_aerial: {
    id: 'def_aerial',
    group: 'Defence',
    label: 'Aerial duels won vs aerial win rate',
    positions: DEFENCE,
    who: `${DEFENCE_WHO} The win rate needs 15 aerial duels.`,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Aerial duels won per 90',
    yLabel: 'Aerial duels won, %',
    xShort: 'Won',
    yShort: 'Won %',
    xDecimals: 2,
    yIsPercent: true,
    zoomAxes: true,
    getX: fromCatalog('aerialsWon'),
    getY: fromCatalog('aerialPct'),
    thirdStat: minutesStat,
  },
  def_clear_block: {
    id: 'def_clear_block',
    group: 'Defence',
    label: 'Clearances vs shots blocked',
    positions: DEFENCE,
    who: DEFENCE_WHO,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Clearances per 90',
    yLabel: 'Shots blocked per 90',
    xShort: 'Clear.',
    yShort: 'Blocks',
    xDecimals: 2,
    yDecimals: 2,
    note: 'Both are adjusted for how much of the ball the team has.',
    getX: fromCatalog('clearancesPadj'),
    getY: fromCatalog('blocksPadj'),
    thirdStat: minutesStat,
  },
  def_beaten_duels: {
    id: 'def_beaten_duels',
    group: 'Defence',
    label: 'Times dribbled past vs duels won',
    positions: DEFENCE,
    who: `${DEFENCE_WHO} Duels won needs 30 duels.`,
    rankLabel: 'both measures together',
    limit: FIELD_LIMIT,
    xLabel: 'Times dribbled past per 90',
    yLabel: 'Duels won, %',
    xShort: 'Beaten',
    yShort: 'Duel%',
    xDecimals: 2,
    yIsPercent: true,
    zoomAxes: true,
    xLowerBetter: true,
    note: 'Lower is better for times dribbled past.',
    getX: fromCatalog('dribbledPast'),
    getY: fromCatalog('duelPct'),
    thirdStat: minutesStat,
  },
  gk_prevented: {
    id: 'gk_prevented',
    group: 'Goalkeepers',
    label: 'Goals prevented vs save rate',
    positions: ['GK'],
    who: 'Goalkeepers over the minutes bar.',
    rankLabel: 'shots on target faced',
    limit: 40,
    xLabel: 'Goals prevented',
    yLabel: 'Shots saved, %',
    xShort: 'Prevented',
    yShort: 'Save%',
    xDecimals: 1,
    yIsPercent: true,
    zoomAxes: true,
    zoomX: true,
    note: 'Goals prevented: the quality of the shots on target faced, minus goals let in.',
    getX: (p) => (p.qualified ? p.line.goalsPrevented : null),
    getY: (p) => (p.qualified ? p.line.savePct : null),
    getRankScore: (p) => (p.line.saves ?? 0) + (p.line.goalsConceded ?? 0),
    thirdStat: (p) => ({ label: 'Saves', value: whole(p.line.saves) }),
  },
};

/** One glyph per chart, in picker order: attack, midfield, defence, goalkeepers. */
const PRESET_ICONS: Array<[ScatterPresetId, ReactNode]> = [
  ['xg_xa', <CrosshairIcon />],
  ['shot_quality', <TargetIcon />],
  ['mid_pass_dribble', <PassIcon />],
  ['mid_create_accuracy', <SparkIcon />],
  ['mid_win_pass', <PressIcon />],
  ['mid_recover_lose', <ShieldIcon />],
  ['def_tackle_intercept', <TackleIcon />],
  ['def_aerial', <AerialIcon />],
  ['def_clear_block', <WallIcon />],
  ['def_beaten_duels', <DuelIcon />],
  ['gk_prevented', <GloveIcon />],
];

/** The picker has no group headings, so each row carries its group under the name. */
const PRESET_OPTIONS: SelectOption<ScatterPresetId>[] = PRESET_ICONS.map(([id, icon]) => ({
  value: id,
  label: SCATTER_PRESETS[id].label,
  icon,
  description: SCATTER_PRESETS[id].group,
}));

/** The icon on each axis chip: across, then up. */
const AXIS_ICONS: Record<ScatterPresetId, [IconComponent, IconComponent]> = {
  xg_xa: [rowIcons.npxg, rowIcons.xa],
  shot_quality: [rowIcons.shots, rowIcons.npxgPerShot],
  mid_pass_dribble: [rowIcons.lbp, rowIcons.dribbles],
  mid_create_accuracy: [rowIcons.chancesCreated, rowIcons.passPct],
  mid_win_pass: [rowIcons.tklIntPadj, rowIcons.lbp],
  mid_recover_lose: [rowIcons.recoveriesPadj, rowIcons.dispPer100],
  def_tackle_intercept: [rowIcons.tklIntPadj, ShieldIcon],
  def_aerial: [rowIcons.aerialsWon, rowIcons.aerialPct],
  def_clear_block: [rowIcons.clearancesPadj, rowIcons.blocksPadj],
  def_beaten_duels: [rowIcons.dribbledPast, rowIcons.duelPct],
  gk_prevented: [rowIcons.goalsPrevented, rowIcons.savePct],
};

/**
 * A dot's colour is its player's position, front of the pitch to back. Plain colour values: the
 * avatar ring in a dot's card needs one.
 */
const POSITION_COLOR: Record<PosGroup, string> = {
  ST: '#FF8A3D',
  W: '#F5D500',
  AM: '#3DDC97',
  CM: '#5AB8FF',
  FB: '#B18CFF',
  CB: '#FF6B8B',
  GK: '#35C9D6',
};
const POSITION_ORDER: readonly PosGroup[] = ['ST', 'W', 'AM', 'CM', 'FB', 'CB', 'GK'];

interface PlotPoint {
  player: Player;
  rawX: number;
  rawY: number;
  plotX: number;
  plotY: number;
  cx: number;
  cy: number;
  color: string;
  isSelected: boolean;
  isSearchMatch: boolean;
  rankScore: number;
}

interface PlacedLabel {
  playerId: string;
  text: string;
  x: number;
  y: number;
  anchor: 'start' | 'end' | 'middle';
  priority: 'selected' | 'search' | 'top';
}

interface ScatterPlotProps {
  players: Player[];
  preset: ScatterPresetId;
  onPresetChange: (preset: ScatterPresetId) => void;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  compareTray: Player[];
  onToggleCompare: (player: Player) => void;
  suppressTooltip?: boolean;
  loading?: boolean;
}

/**
 * Round-number ticks from `minVal` up to `maxVal`. Whole numbers unless `fine`, which lets
 * the step go below one for per-90 figures.
 */
function computeNiceTicks(
  minVal: number,
  maxVal: number,
  targetCount: number,
  fine: boolean
): { ticks: number[]; step: number } {
  const span = maxVal - minVal > 0 ? maxVal - minVal : 1;
  const roughStep = span / targetCount;
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / pow10;
  let step: number;
  if (fraction <= 1) step = pow10;
  else if (fraction <= 2) step = 2 * pow10;
  else if (fraction <= 5) step = 5 * pow10;
  else step = 10 * pow10;

  if (!fine && step < 1) step = 1;

  const start = Math.floor(minVal / step) * step;
  const ticks: number[] = [];
  for (let i = 0; start + i * step <= maxVal + step * 0.001; i++) {
    ticks.push(Number((start + i * step).toFixed(6)));
  }
  if (ticks.length < 2) ticks.push(Number((start + step).toFixed(6)));
  return { ticks, step };
}

/** A tick's label: as many decimals as its step needs. */
function formatTick(tick: number, step: number): string {
  if (step >= 1) return tick.toLocaleString('en-US');
  return tick.toFixed(step >= 0.1 ? 1 : 2);
}

export function ScatterPlot({
  players,
  preset,
  onPresetChange,
  searchQuery,
  onSearchChange,
  compareTray,
  onToggleCompare,
  suppressTooltip = false,
  loading = false,
}: ScatterPlotProps) {
  const uid = useId().replace(/:/g, '');
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 480,
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  // A position picked in the key: its dots stay lit, the rest dim.
  const [focusGroup, setFocusGroup] = useState<PosGroup | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      if (!w) return;
      const isMob = w < 640;
      // Phones get a near-square plot: the dots need the height more than the page does.
      const h = isMob
        ? Math.min(460, Math.max(360, Math.round(w * 1.2)))
        : Math.min(520, Math.max(420, Math.round(w * 0.45)));
      setSize((prev) => (prev.width === w && prev.height === h ? prev : { width: w, height: h }));
    };

    updateSize();
    const ro = new ResizeObserver(updateSize);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (suppressTooltip) {
      setHoveredId(null);
    }
  }, [suppressTooltip]);

  const config = SCATTER_PRESETS[preset];
  const isMobile = size.width < 640;
  // Only the standouts are named; everyone else is a dot until searched for or picked.
  const maxAutoLabels = isMobile ? 3 : 5;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const hasSearch = trimmedQuery.length > 0;

  const margin = isMobile
    ? { top: 38, right: 12, bottom: 62, left: 44 }
    : { top: 42, right: 28, bottom: 64, left: 54 };

  const plotW = Math.max(120, size.width - margin.left - margin.right);
  const plotH = Math.max(160, size.height - margin.top - margin.bottom);

  const selectedIds = useMemo(() => new Set(compareTray.map((p) => p.id)), [compareTray]);

  const {
    points,
    xTicks,
    yTicks,
    xDomainMin,
    xDomainMax,
    yDomainMin,
    yDomainMax,
    xStep,
    yStep,
  } = useMemo(() => {
    // Each chart plots its own position groups
    const scopedPool = players.filter((p) => config.positions.includes(p.roleGroup));

    const measured = scopedPool
      .map((player) => {
        const rx = config.getX(player);
        const ry = config.getY(player);
        if (rx === null || ry === null || !Number.isFinite(rx) || !Number.isFinite(ry)) {
          return null;
        }
        return { player, rawX: rx, rawY: ry };
      })
      .filter((item): item is { player: Player; rawX: number; rawY: number } => item !== null);

    // Without a ranking of its own, a chart ranks on both measures: each put on a 0 to 1
    // scale across the group (turned over where lower is better), then added.
    const scale = (values: number[], lowerBetter?: boolean) => {
      const lo = Math.min(...values);
      const span = Math.max(...values) - lo;
      return (v: number) => {
        const unit = span > 0 ? (v - lo) / span : 0;
        return lowerBetter ? 1 - unit : unit;
      };
    };
    const unitX = scale(measured.map((m) => m.rawX), config.xLowerBetter);
    const unitY = scale(measured.map((m) => m.rawY), config.yLowerBetter);

    const ranked = measured
      .map((item) => ({
        ...item,
        rankScore: config.getRankScore
          ? config.getRankScore(item.player, item.rawX, item.rawY)
          : unitX(item.rawX) + unitY(item.rawY),
      }))
      .sort((a, b) => {
        if (b.rankScore !== a.rankScore) return b.rankScore - a.rankScore;
        if (b.rawX !== a.rawX) return b.rawX - a.rawX;
        return b.rawY - a.rawY;
      })
      .slice(0, config.limit);

    let minX = Infinity;
    let maxX = 0;
    let minY = Infinity;
    let maxY = 0;

    for (const item of ranked) {
      if (item.rawX < minX) minX = item.rawX;
      if (item.rawX > maxX) maxX = item.rawX;
      if (item.rawY < minY) minY = item.rawY;
      if (item.rawY > maxY) maxY = item.rawY;
    }

    if (ranked.length === 0) {
      minX = 0;
      maxX = 10;
      minY = 0;
      maxY = 10;
    }

    const useZoomX = Boolean(config.zoomX && ranked.length > 1);
    const useZoomY = Boolean(config.zoomAxes && ranked.length > 1);

    // Small per-90 figures get an axis with steps below one; everything else keeps whole numbers.
    const fineX = (config.xDecimals ?? 0) > 0 && maxX - (useZoomX ? minX : 0) < 6;
    const fineY = !config.yIsPercent && (config.yDecimals ?? 0) > 0 && maxY < 6;

    // A zoomed x axis starts just under the lowest value, below zero when the measure goes there.
    const xLo = useZoomX ? (fineX ? minX - (maxX - minX) * 0.06 : Math.floor(minX - 1)) : 0;
    const xHi = fineX
      ? Math.max(xLo + 0.4, xLo + (maxX - xLo) * 1.08)
      : Math.max(xLo + 4, Math.ceil(maxX * (useZoomX ? 1.04 : 1.08)));

    const yLo = useZoomY ? Math.max(0, Math.floor(minY - 3)) : 0;
    const yHi = config.yIsPercent
      ? Math.min(100, Math.max(yLo + 10, Math.ceil(maxY + 2)))
      : fineY
        ? Math.max(yLo + 0.4, yLo + (maxY - yLo) * 1.1)
        : Math.max(yLo + 4, Math.ceil(maxY * 1.1));

    // Ticks stay on round numbers, but the axis ends just past the data
    // instead of running on to the next round tick and leaving dead space.
    // Few ticks: enough to read the scale, no more.
    const xNice = computeNiceTicks(xLo, xHi, isMobile ? 3 : 4, fineX);
    const yNice = computeNiceTicks(yLo, yHi, 3, fineY);
    const xDomMin = xNice.ticks[0] ?? 0;
    const yDomMin = yNice.ticks[0] ?? 0;
    const xDomMax = Math.max(xHi, xDomMin + xNice.step);
    const yDomMax = Math.max(yHi, yDomMin + yNice.step);
    const xt = xNice.ticks.filter((t) => t <= xDomMax);
    const yt = yNice.ticks.filter((t) => t <= yDomMax);

    const xSpan = xDomMax - xDomMin;
    const ySpan = yDomMax - yDomMin;

    const pts: PlotPoint[] = ranked.map(({ player, rawX, rawY, rankScore }) => {
      const plotX = Math.max(xDomMin, Math.min(xDomMax, rawX));
      const plotY = Math.max(yDomMin, Math.min(yDomMax, rawY));

      const cx = margin.left + ((plotX - xDomMin) / xSpan) * plotW;
      const cy = margin.top + plotH - ((plotY - yDomMin) / ySpan) * plotH;

      const shortClub = formatShortClubName(player.squad);
      const isSearchMatch =
        hasSearch &&
        `${player.name} ${player.squad} ${shortClub} ${player.league} ${player.roleGroup}`
          .toLowerCase()
          .includes(trimmedQuery);

      return {
        player,
        rawX,
        rawY,
        plotX,
        plotY,
        cx,
        cy,
        color: POSITION_COLOR[player.roleGroup],
        isSelected: selectedIds.has(player.id),
        isSearchMatch,
        rankScore,
      };
    });

    // Draw selected & search-matched dots last so they stay crisp on top
    pts.sort((a, b) => {
      const pa = (a.isSelected ? 4 : 0) + (a.isSearchMatch ? 2 : 0);
      const pb = (b.isSelected ? 4 : 0) + (b.isSearchMatch ? 2 : 0);
      if (pa !== pb) return pa - pb;
      return a.rankScore - b.rankScore;
    });

    return {
      points: pts,
      xTicks: xt,
      yTicks: yt,
      xDomainMin: xDomMin,
      xDomainMax: xDomMax,
      yDomainMin: yDomMin,
      yDomainMax: yDomMax,
      xStep: xNice.step,
      yStep: yNice.step,
    };
  }, [
    players,
    config,
    isMobile,
    margin.left,
    margin.top,
    plotW,
    plotH,
    hasSearch,
    trimmedQuery,
    selectedIds,
  ]);

  // Select top N labels by rankScore + always include selected & search-matching players
  const placedLabels = useMemo<PlacedLabel[]>(() => {
    const topIds = new Set(
      [...points]
        .sort((a, b) => b.rankScore - a.rankScore)
        .slice(0, maxAutoLabels)
        .map((p) => p.player.id)
    );

    const candidates = points.filter(
      (pt) => pt.isSelected || pt.isSearchMatch || topIds.has(pt.player.id)
    );

    candidates.sort((a, b) => {
      const rank = (p: PlotPoint) => (p.isSelected ? 3 : p.isSearchMatch ? 2 : 1);
      const ra = rank(a);
      const rb = rank(b);
      if (ra !== rb) return rb - ra;
      return b.rankScore - a.rankScore;
    });

    let searchLabelCount = 0;
    const boxes: Array<{ left: number; right: number; top: number; bottom: number }> = [];
    const results: PlacedLabel[] = [];

    // A name must not sit on top of another named player's dot.
    for (const pt of candidates) {
      boxes.push({ left: pt.cx - 6, right: pt.cx + 6, top: pt.cy - 6, bottom: pt.cy + 6 });
    }

    const charW = 6.3;
    const labelH = 14;

    const offsets = [
      { dx: 10, dy: -8, anchor: 'start' as const },
      { dx: -10, dy: -8, anchor: 'end' as const },
      { dx: 10, dy: 14, anchor: 'start' as const },
      { dx: -10, dy: 14, anchor: 'end' as const },
      { dx: 0, dy: -13, anchor: 'middle' as const },
      { dx: 0, dy: 19, anchor: 'middle' as const },
    ];

    for (const pt of candidates) {
      const isForced = pt.isSelected;
      if (pt.isSearchMatch && !pt.isSelected && !topIds.has(pt.player.id)) {
        if (searchLabelCount >= 12) continue;
        searchLabelCount++;
      }

      const text = pt.player.lastName;
      const w = text.length * charW + 8;

      let chosen: PlacedLabel | null = null;
      let chosenBox: { left: number; right: number; top: number; bottom: number } | null = null;

      for (const off of offsets) {
        const lx = pt.cx + off.dx;
        const ly = pt.cy + off.dy;
        const left =
          off.anchor === 'start'
            ? lx
            : off.anchor === 'end'
              ? lx - w
              : lx - w / 2;
        const right = left + w;
        const top = ly - 10;
        const bottom = top + labelH;

        const outOfBounds =
          left < margin.left + 2 ||
          right > size.width - margin.right - 2 ||
          top < margin.top + 2 ||
          bottom > margin.top + plotH - 2;

        if (outOfBounds) continue;

        const overlaps = boxes.some(
          (b) => !(right < b.left || left > b.right || bottom < b.top || top > b.bottom)
        );
        if (!overlaps) {
          chosen = {
            playerId: pt.player.id,
            text,
            x: lx,
            y: ly,
            anchor: off.anchor,
            priority: pt.isSelected ? 'selected' : pt.isSearchMatch ? 'search' : 'top',
          };
          chosenBox = { left, right, top, bottom };
          break;
        }
      }

      if (!chosen && isForced) {
        const rightSide = pt.cx < margin.left + plotW * 0.72;
        const lx = rightSide ? pt.cx + 7 : pt.cx - 7;
        const ly = pt.cy < margin.top + 22 ? pt.cy + 13 : pt.cy - 8;
        chosen = {
          playerId: pt.player.id,
          text,
          x: lx,
          y: ly,
          anchor: rightSide ? 'start' : 'end',
          priority: 'selected',
        };
        const left = rightSide ? lx : lx - w;
        chosenBox = { left, right: left + w, top: ly - 10, bottom: ly + 4 };
      }

      if (chosen && chosenBox) {
        boxes.push(chosenBox);
        results.push(chosen);
      }
    }

    return results;
  }, [points, maxAutoLabels, isMobile, margin.left, margin.right, margin.top, plotW, plotH, size.width]);

  const hoveredPoint = useMemo(
    () => (!suppressTooltip && hoveredId ? points.find((p) => p.player.id === hoveredId) ?? null : null),
    [suppressTooltip, hoveredId, points]
  );

  const labelledIds = useMemo(() => new Set(placedLabels.map((l) => l.playerId)), [placedLabels]);

  const tooltipStyle = useMemo(() => {
    if (!hoveredPoint) return null;
    const tooltipW = 228;
    const preferLeft = hoveredPoint.cx > size.width - tooltipW - 24;
    const left = preferLeft
      ? Math.max(8, hoveredPoint.cx - tooltipW - 14)
      : Math.min(size.width - tooltipW - 8, hoveredPoint.cx + 14);
    const top = Math.max(8, Math.min(size.height - 140, hoveredPoint.cy - 28));
    return { left, top };
  }, [hoveredPoint, size.width, size.height]);

  const handleDotClick = (player: Player) => {
    onToggleCompare(player);
  };

  const formatStatVal = (val: number, isPercent?: boolean, decimals = 0) =>
    isPercent
      ? `${val.toFixed(1)}%`
      : decimals > 0
        ? val.toFixed(decimals)
        : Math.round(val).toLocaleString('en-US');

  const shownLine =
    points.length >= config.limit
      ? `The top ${config.limit} by ${config.rankLabel} are shown.`
      : `All ${points.length} who qualify are shown.`;

  const xSpan = xDomainMax - xDomainMin || 1;
  const ySpan = yDomainMax - yDomainMin || 1;
  const shadeId = `scatter-shade-${uid}`;
  const [XIcon, YIcon] = AXIS_ICONS[preset];
  // The key lists only the positions that are on the plot.
  const groupsShown = POSITION_ORDER.filter((g) => points.some((pt) => pt.player.roleGroup === g));
  const activeGroup = focusGroup && groupsShown.includes(focusGroup) ? focusGroup : null;
  /** An axis number on its plate, centred on (x, y). */
  const tickPlate = (key: string, x: number, y: number, text: string, anchor: 'middle' | 'end') => {
    const w = Math.max(22, text.length * 6.2 + 10);
    const left = anchor === 'end' ? x - w : x - w / 2;
    return (
      <g key={key}>
        <rect className="tick-plate" x={left} y={y - 9} width={w} height={18} rx={9} />
        <text className="tick-num" x={left + w / 2} y={y + 3.75} textAnchor="middle">
          {text}
        </text>
      </g>
    );
  };

  return (
    <div className="panel min-w-0">
      {/* Chart header: title and "?", then the chart picker and the highlight search */}
      <div className="scatter-head">
        <div className="flex items-center gap-1.5 min-w-0">
          <h3 className="section-title section-title-sm flex items-center gap-2">
            <ScatterChartIcon size={18} className="text-ink-3 shrink-0" />
            Scatter
          </h3>
          <InfoPopover title="How to read this chart" align="left">
            <p>
              Each dot is one player, coloured by position. Across: {config.xLabel}. Up: {config.yLabel}.
            </p>
            <p>Press a position in the key to keep its dots lit and dim the rest.</p>
            <p>
              {config.who} {shownLine} The {maxAutoLabels} highest are named.
            </p>
            {config.note && <p>{config.note}</p>}
            <p>The competition, league and club filters narrow who is included.</p>
            <p>
              Select a dot to put the player in the VS picker; pick a second and press VS to compare
              them. The search box highlights a player by name.
            </p>
          </InfoPopover>
        </div>

        <div className="scatter-controls w-full md:w-auto">
          <SelectMenu
            className="w-full sm:w-auto min-w-0"
            value={preset}
            options={PRESET_OPTIONS}
            onChange={onPresetChange}
            ariaLabel={`Chart: ${config.label}. Change chart`}
          />
          <div className="scatter-search">
            <label htmlFor={`${uid}-chart-search`} className="sr-only">
              Highlight player on chart
            </label>
            <SearchIcon size={16} />
            <input
              id={`${uid}-chart-search`}
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery.length > 0) {
                  e.stopPropagation();
                  onSearchChange('');
                }
              }}
              placeholder="Highlight player"
              autoComplete="off"
              spellCheck={false}
            />
            {searchQuery.length > 0 && (
              <button
                type="button"
                onClick={() => onSearchChange('')}
                aria-label="Clear chart highlight"
                className="scatter-search-clear"
              >
                <CloseIcon size={14} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* The key: one pill per position on the plot */}
      {!loading && groupsShown.length > 1 && (
        <div className="chart-legend" data-focused={activeGroup ? true : undefined}>
          {groupsShown.map((g) => (
            <button
              key={g}
              type="button"
              className="chart-legend-item"
              style={{ '--key': POSITION_COLOR[g] } as CSSProperties}
              aria-pressed={activeGroup === g}
              aria-label={`${GROUP_NAME[g]}: ${activeGroup === g ? 'show every position' : 'show only these'}`}
              title={GROUP_NAME[g]}
              onClick={() => setFocusGroup(activeGroup === g ? null : g)}
            >
              {g}
            </button>
          ))}
        </div>
      )}

      {/* The plot, in a well cut into the panel */}
      <div className="panel-sunken scatter-well">
      <div ref={containerRef} className="relative w-full select-none">
        {loading ? (
          <div className="h-[360px] sm:h-[460px] flex items-center justify-center text-body text-ink-3">
            Loading season plot…
          </div>
        ) : points.length === 0 ? (
          <div className="h-[340px] flex items-center justify-center px-6 text-center">
            <p className="text-body text-ink-3">No players with the current filters</p>
          </div>
        ) : (
          <svg
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            className="block w-full overflow-hidden"
            role="group"
            aria-label={`${config.label} scatter plot: ${config.xLabel} versus ${config.yLabel}`}
            onMouseLeave={() => setHoveredId(null)}
          >
            <defs>
              {/* Light from the top left, shade at the lower edge: a dot reads as a matte ball */}
              <radialGradient id={shadeId} cx="0.34" cy="0.3" r="0.8">
                <stop offset="0" stopColor="var(--color-ink)" stopOpacity={0.5} />
                <stop offset="0.42" stopColor="var(--color-ink)" stopOpacity={0} />
                <stop offset="0.62" stopColor="var(--color-scrim)" stopOpacity={0} />
                <stop offset="1" stopColor="var(--color-scrim)" stopOpacity={0.55} />
              </radialGradient>
            </defs>

            {/* Horizontal gridlines & Y ticks */}
            {yTicks.map((tick) => {
              const y = margin.top + plotH - ((tick - yDomainMin) / ySpan) * plotH;
              const isBase = tick === yDomainMin;
              return (
                <g key={`y-${tick}`}>
                  {!isBase && (
                    <line
                      x1={margin.left}
                      y1={y}
                      x2={margin.left + plotW}
                      y2={y}
                      stroke="var(--color-line-soft)"
                      strokeWidth={1}
                    />
                  )}
                  {tickPlate(`yt-${tick}`, margin.left - 7, y, config.yIsPercent ? `${tick}%` : formatTick(tick, yStep), 'end')}
                </g>
              );
            })}

            {/* X ticks: numbers under the baseline, no vertical grid */}
            {xTicks.map((tick) => {
              const x = margin.left + ((tick - xDomainMin) / xSpan) * plotW;
              return tickPlate(`x-${tick}`, x, margin.top + plotH + 17, formatTick(tick, xStep), 'middle');
            })}

            {/* Open axes: left and bottom only */}
            <path
              d={`M${margin.left} ${margin.top} V${margin.top + plotH} H${margin.left + plotW}`}
              fill="none"
              stroke="var(--color-line-strong)"
              strokeWidth={1}
            />

            {/* Player dots in their position's colour; the named and the chosen are larger and solid */}
            {points.map((pt) => {
              const isHovered = hoveredId === pt.player.id && !suppressTooltip;
              const offKey = activeGroup !== null && pt.player.roleGroup !== activeGroup;
              const dimmed = ((hasSearch && !pt.isSearchMatch) || offKey) && !pt.isSelected && !isHovered;
              const isNamed = labelledIds.has(pt.player.id);
              const radius =
                pt.isSelected || pt.isSearchMatch || isHovered
                  ? isMobile
                    ? 6
                    : 6.5
                  : isNamed
                    ? isMobile
                      ? 5
                      : 5.5
                    : isMobile
                      ? 3
                      : 4;

              // Named players carry the story; the rest of the field recedes.
              const strong = !dimmed && (pt.isSelected || pt.isSearchMatch || isHovered || isNamed);
              const fillOpacity = dimmed ? 0.1 : strong ? 1 : 0.62;

              return (
                <g
                  key={pt.player.id}
                  onMouseEnter={() => {
                    if (!suppressTooltip) setHoveredId(pt.player.id);
                  }}
                  onMouseLeave={() => setHoveredId((prev) => (prev === pt.player.id ? null : prev))}
                  onFocus={(e) => {
                    // Keyboard focus shows the same ring and card as the pointer does.
                    if (!suppressTooltip && e.currentTarget.matches(':focus-visible')) setHoveredId(pt.player.id);
                  }}
                  onBlur={() => setHoveredId((prev) => (prev === pt.player.id ? null : prev))}
                  onClick={() => handleDotClick(pt.player)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleDotClick(pt.player);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-pressed={pt.isSelected}
                  aria-label={`${pt.player.name}, ${formatShortClubName(pt.player.squad)}, ${config.xShort} ${formatStatVal(pt.rawX, false, config.xDecimals)}, ${config.yShort} ${formatStatVal(pt.rawY, config.yIsPercent, config.yDecimals)}. Click to compare`}
                  className="scatter-dot cursor-pointer focus:outline-none"
                >
                  {/* Invisible hit area for tap & hover */}
                  <circle cx={pt.cx} cy={pt.cy} r={isMobile ? 12 : 8} fill="transparent" />

                  {/* Selection / search ring */}
                  {(pt.isSelected || pt.isSearchMatch || isHovered) && (
                    <circle
                      cx={pt.cx}
                      cy={pt.cy}
                      r={radius + 3.5}
                      fill="none"
                      stroke={pt.isSelected ? 'var(--color-ink)' : pt.color}
                      strokeOpacity={pt.isSelected ? 0.95 : 0.85}
                      strokeWidth={pt.isSelected ? 1.5 : 1.25}
                    />
                  )}

                  {/* The shadow a raised dot throws on the well */}
                  {strong && (
                    <circle
                      cx={pt.cx}
                      cy={pt.cy + 1.75}
                      r={radius + 0.75}
                      fill="var(--color-scrim)"
                      fillOpacity={0.7}
                    />
                  )}

                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={radius}
                    fill={pt.color}
                    fillOpacity={fillOpacity}
                    stroke="var(--color-sunken)"
                    strokeWidth={isNamed ? 1.5 : 0.75}
                  />
                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={radius}
                    fill={`url(#${shadeId})`}
                    fillOpacity={strong ? 1 : dimmed ? 0.15 : 0.5}
                  />
                </g>
              );
            })}

            {/* Names: the standouts, the picked and the searched-for */}
            <g className="pointer-events-none" aria-hidden="true">
              {placedLabels.map((lbl) => (
                <text
                  key={lbl.playerId}
                  x={lbl.x}
                  y={lbl.y}
                  textAnchor={lbl.anchor}
                  className={`scatter-name ${lbl.priority === 'selected' ? 'scatter-name-picked' : ''}`}
                >
                  {lbl.text}
                </text>
              ))}
            </g>
          </svg>
        )}

        {/* What each axis measures: icon, short name, direction */}
        {!loading && points.length > 0 && (
          <>
            <span className="axis-chip scatter-axis-y" aria-hidden="true" title={config.yLabel}>
              <ArrowUpIcon className="axis-chip-dir" />
              <YIcon />
              {config.yShort}
            </span>
            <span className="axis-chip scatter-axis-x" aria-hidden="true" title={config.xLabel}>
              <XIcon />
              {config.xShort}
              <ArrowRightIcon className="axis-chip-dir" />
            </span>
          </>
        )}

        {/* Desktop Floating Hover Tooltip */}
        {hoveredPoint && tooltipStyle && !suppressTooltip && (
          <div
            role="status"
            style={{ left: tooltipStyle.left, top: tooltipStyle.top }}
            className="chart-tip hidden sm:block pointer-events-none absolute z-30 w-56"
          >
            <div className="flex items-center gap-2.5">
              <PlayerAvatar player={hoveredPoint.player} size={40} ringColor={hoveredPoint.color} />
              <div className="min-w-0 flex-1 pr-9">
                <div className="text-body font-semibold text-ink truncate">
                  {hoveredPoint.player.name}
                </div>
                <div className="text-meta text-ink-3 truncate">
                  {formatShortClubName(hoveredPoint.player.squad)} · {hoveredPoint.player.roleGroup}
                </div>
              </div>
            </div>

            {(() => {
              const third = config.thirdStat(hoveredPoint.player);
              return (
                <div className="mt-2 pt-2 border-t border-line grid grid-cols-3 gap-2 text-meta">
                  <div>
                    <div className="text-ink-3">{config.xShort}</div>
                    <div className="fig">
                      {formatStatVal(hoveredPoint.rawX, false, config.xDecimals)}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-3">{config.yShort}</div>
                    <div className="fig">
                      {formatStatVal(hoveredPoint.rawY, config.yIsPercent, config.yDecimals)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-ink-3">{third.label}</div>
                    <div className="fig-quiet">{third.value}</div>
                  </div>
                </div>
              );
            })()}

            {/* The VS mark: filled when the player is already in the VS picker */}
            <span
              aria-hidden="true"
              className={`absolute top-2 right-2 inline-flex items-center justify-center h-6 px-1 rounded-md border ${
                hoveredPoint.isSelected
                  ? 'bg-signal border-signal text-signal-ink'
                  : 'bg-surface border-line-strong text-signal'
              }`}
            >
              <VsEmblemIcon width={24} height={14} />
            </span>
          </div>
        )}
      </div>
      </div>
    </div>
  );
}
