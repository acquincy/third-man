import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { HALFWAY_STROKE, median } from '../lib/halfway';
import { formatShortClubName } from '../lib/clubs';
import { npGoals, npShots, npxg } from '../lib/stats';
import type { Player } from '../types/player';
import { PlayerAvatar } from './PlayerAvatar';
import { CloseIcon, CrosshairIcon, GloveIcon, ScatterChartIcon, SearchIcon, TargetIcon, VsEmblemIcon } from './icons';
import { InfoPopover } from './InfoPopover';
import { SelectMenu, type SelectOption } from './SelectMenu';

export type ScatterPresetId = 'xg_xa' | 'shot_quality' | 'gk_prevented';

type QuadrantKey = 'topLeft' | 'topRight' | 'bottomLeft' | 'bottomRight';

interface QuadrantLabels {
  topLeft: string;
  topRight: string;
  bottomLeft: string;
  bottomRight: string;
}

interface ScatterPresetConfig {
  id: ScatterPresetId;
  label: string;
  rankLabel: string;
  isGK: boolean;
  limit: number;
  xLabel: string;
  yLabel: string;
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
  /** Spread for whole-number axes, where many players share a spot. Off for measured values. */
  jitter?: number;
  getX: (p: Player) => number | null;
  getY: (p: Player) => number | null;
  getRankScore: (p: Player, x: number, y: number) => number;
  /** The third figure in a dot's card. */
  thirdStat: (p: Player) => { label: string; value: string };
  hasReferenceLine?: boolean;
  quadrants?: QuadrantLabels;
}

/** A player needs this many non-penalty shots before their average chance means anything. */
const MIN_SHOTS_FOR_QUALITY = 15;

const whole = (n: number | null) => (n === null ? '–' : Math.round(n).toLocaleString('en-US'));

export const SCATTER_PRESETS: Record<ScatterPresetId, ScatterPresetConfig> = {
  xg_xa: {
    id: 'xg_xa',
    label: 'Chances had vs chances made',
    rankLabel: 'npxG + xA',
    isGK: false,
    limit: 100,
    xLabel: 'Non-penalty expected goals (npxG)',
    yLabel: 'Expected assists (xA)',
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
    quadrants: {
      topLeft: 'Creators',
      topRight: 'Do both',
      bottomLeft: 'Supporting cast',
      bottomRight: 'Chance-getters',
    },
  },
  shot_quality: {
    id: 'shot_quality',
    label: 'Shot quality vs shot volume',
    rankLabel: 'npxG',
    isGK: false,
    limit: 100,
    xLabel: 'Shots (no penalties)',
    yLabel: 'Average chance per shot (npxG per shot)',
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
    quadrants: {
      topLeft: 'Picky shooters',
      topRight: 'Volume and quality',
      bottomLeft: 'Few shots, poor ones',
      bottomRight: 'Shoot on sight',
    },
  },
  gk_prevented: {
    id: 'gk_prevented',
    label: 'Goalkeepers: goals prevented vs save %',
    rankLabel: 'shots on target faced',
    isGK: true,
    limit: 40,
    xLabel: 'Goals prevented',
    yLabel: 'Save %',
    xShort: 'Prevented',
    yShort: 'Save%',
    xDecimals: 1,
    yIsPercent: true,
    zoomAxes: true,
    zoomX: true,
    getX: (p) => (p.qualified ? p.line.goalsPrevented : null),
    getY: (p) => (p.qualified ? p.line.savePct : null),
    getRankScore: (p) => (p.line.saves ?? 0) + (p.line.goalsConceded ?? 0),
    thirdStat: (p) => ({ label: 'Saves', value: whole(p.line.saves) }),
    quadrants: {
      topLeft: 'Saving the easy ones',
      topRight: 'Shot-stoppers',
      bottomLeft: 'Struggling',
      bottomRight: 'Beaten only by the best',
    },
  },
};

const PRESET_OPTIONS: SelectOption<ScatterPresetId>[] = [
  {
    value: 'xg_xa',
    label: 'Chances had vs made',
    icon: <CrosshairIcon />,
    description: 'npxG vs expected assists',
  },
  {
    value: 'shot_quality',
    label: 'Shot quality vs volume',
    icon: <TargetIcon />,
    description: 'npxG per shot vs shots',
  },
  {
    value: 'gk_prevented',
    label: 'Goalkeepers',
    icon: <GloveIcon />,
    description: 'Goals prevented vs save %',
  },
];

const DOT_YELLOW = 'var(--color-signal)';
/** Ring colour for the avatar in a dot's card, which needs a plain colour value. */
const DOT_RING = '#F5D500';

const QUADRANT_ORDER: QuadrantKey[] = ['topLeft', 'topRight', 'bottomLeft', 'bottomRight'];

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
 * Uncorrelated deterministic seeded PRNG (FNV-1a seed + SplitMix32 avalanche)
 * producing independent uniform floats in [0, 1) without diagonal correlation.
 */
function seededUnitPair(id: string): [number, number] {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }

  const mix = (s: number) => {
    let z = (s + 0x9e3779b9) | 0;
    z = Math.imul(z ^ (z >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };

  return [mix(h), mix(h ^ 0x517cc1b7)];
}

function computeNiceTicks(minVal: number, maxVal: number, targetCount = 5): number[] {
  const span = Math.max(1, maxVal - minVal);
  const roughStep = span / targetCount;
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const fraction = roughStep / pow10;
  let step: number;
  if (fraction <= 1) step = pow10;
  else if (fraction <= 2) step = 2 * pow10;
  else if (fraction <= 5) step = 5 * pow10;
  else step = 10 * pow10;

  if (step < 1) step = 1;

  const start = Math.floor(minVal / step) * step;
  const ticks: number[] = [];
  for (let v = start; v <= maxVal + step * 0.001; v += step) {
    ticks.push(Math.round(v));
  }
  if (ticks[ticks.length - 1] < maxVal) {
    ticks.push(ticks[ticks.length - 1] + Math.round(step));
  }
  if (ticks.length < 2) {
    ticks.push(ticks[0] + Math.round(step));
  }
  return ticks;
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
  const plotClipId = `scatter-clip-${uid}`;
  const containerRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: 960,
    height: 480,
  });
  const [hoveredId, setHoveredId] = useState<string | null>(null);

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
    ? { top: 30, right: 12, bottom: 46, left: 34 }
    : { top: 36, right: 28, bottom: 48, left: 44 };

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
    conversionSlope,
  } = useMemo(() => {
    // Exclude GK from outfield presets; restrict to GK for GK presets
    const scopedPool = config.isGK
      ? players.filter((p) => p.roleGroup === 'GK')
      : players.filter((p) => p.roleGroup !== 'GK');

    const ranked = scopedPool
      .map((player) => {
        const rx = config.getX(player);
        const ry = config.getY(player);
        if (rx === null || ry === null || !Number.isFinite(rx) || !Number.isFinite(ry)) {
          return null;
        }
        return {
          player,
          rawX: rx,
          rawY: ry,
          rankScore: config.getRankScore(player, rx, ry),
        };
      })
      .filter(
        (item): item is { player: Player; rawX: number; rawY: number; rankScore: number } =>
          item !== null
      )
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
    let sumX = 0;
    let sumY = 0;

    for (const item of ranked) {
      if (item.rawX < minX) minX = item.rawX;
      if (item.rawX > maxX) maxX = item.rawX;
      if (item.rawY < minY) minY = item.rawY;
      if (item.rawY > maxY) maxY = item.rawY;
      sumX += item.rawX;
      sumY += item.rawY;
    }

    if (ranked.length === 0) {
      minX = 0;
      maxX = 10;
      minY = 0;
      maxY = 10;
    }

    const useZoomX = Boolean(config.zoomX && ranked.length > 1);
    const useZoomY = Boolean(config.zoomAxes && ranked.length > 1);

    // A zoomed x axis starts just under the lowest value, below zero when the measure goes there.
    const xLo = useZoomX ? Math.floor(minX - 1) : 0;
    const xHi = Math.max(xLo + 4, Math.ceil(maxX * (useZoomX ? 1.04 : 1.08)));

    const yLo = useZoomY ? Math.max(0, Math.floor(minY - 3)) : 0;
    const yHi = config.yIsPercent
      ? Math.min(100, Math.max(yLo + 10, Math.ceil(maxY + 2)))
      : Math.max(yLo + 4, Math.ceil(maxY * 1.1));

    // Ticks stay on round numbers, but the axis ends just past the data
    // instead of running on to the next round tick and leaving dead space.
    // Few ticks: enough to read the scale, no more.
    const xtAll = computeNiceTicks(xLo, xHi, isMobile ? 3 : 4);
    const ytAll = computeNiceTicks(yLo, yHi, 3);
    const xDomMin = xtAll[0] ?? 0;
    const yDomMin = ytAll[0] ?? 0;
    const xDomMax = Math.max(xHi, xDomMin + 1);
    const yDomMax = Math.max(yHi, yDomMin + 1);
    const xt = xtAll.filter((t) => t <= xDomMax);
    const yt = ytAll.filter((t) => t <= yDomMax);

    const xSpan = Math.max(1, xDomMax - xDomMin);
    const ySpan = Math.max(1, yDomMax - yDomMin);

    const pts: PlotPoint[] = ranked.map(({ player, rawX, rawY, rankScore }) => {
      // Independent uncorrelated jitter on both axes, seeded per player; none for measured values
      const [u1, u2] = seededUnitPair(player.id);
      const spread = config.jitter ?? 0;
      const jx = (u1 * 2 - 1) * spread;
      const jy = (u2 * 2 - 1) * spread;

      const plotX = Math.max(xDomMin, Math.min(xDomMax, rawX + jx));
      const plotY = Math.max(
        yDomMin,
        Math.min(config.yIsPercent ? Math.min(100, yDomMax) : yDomMax, rawY + jy)
      );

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
        color: DOT_RING,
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

    const slope =
      config.hasReferenceLine && sumX > 0 && sumY > 0
        ? sumY / sumX
        : config.hasReferenceLine
          ? 0.12
          : null;

    return {
      points: pts,
      xTicks: xt,
      yTicks: yt,
      xDomainMin: xDomMin,
      xDomainMax: xDomMax,
      yDomainMin: yDomMin,
      yDomainMax: yDomMax,
      conversionSlope: slope,
    };
  }, [
    players,
    config,
    preset,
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

    // Reserve the four corner captions so player names never land on them.
    if (config.quadrants && !isMobile) {
      const capW = (text: string) => text.length * 6.6 + 10;
      const right = margin.left + plotW;
      const bottom = margin.top + plotH;
      boxes.push(
        { left: margin.left, right: margin.left + 12 + capW(config.quadrants.topLeft), top: margin.top, bottom: margin.top + 24 },
        { left: right - 12 - capW(config.quadrants.topRight), right, top: margin.top, bottom: margin.top + 24 },
        { left: margin.left, right: margin.left + 12 + capW(config.quadrants.bottomLeft), top: bottom - 26, bottom: bottom - 4 },
        { left: right - 12 - capW(config.quadrants.bottomRight), right, top: bottom - 26, bottom: bottom - 4 }
      );
    }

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
  }, [points, maxAutoLabels, isMobile, margin.left, margin.right, margin.top, plotW, plotH, size.width, config.quadrants]);

  const hoveredPoint = useMemo(
    () => (!suppressTooltip && hoveredId ? points.find((p) => p.player.id === hoveredId) ?? null : null),
    [suppressTooltip, hoveredId, points]
  );

  const refLine = useMemo(() => {
    if (conversionSlope === null || conversionSlope <= 0) return null;
    const xAtMaxY = yDomainMax / conversionSlope;
    const endXData = Math.min(xDomainMax, xAtMaxY);
    const endYData = endXData * conversionSlope;

    const xSpan = Math.max(1, xDomainMax - xDomainMin);
    const ySpan = Math.max(1, yDomainMax - yDomainMin);

    const x1 = margin.left;
    const y1 = margin.top + plotH;
    const x2 = margin.left + ((endXData - xDomainMin) / xSpan) * plotW;
    const y2 = margin.top + plotH - ((endYData - yDomainMin) / ySpan) * plotH;

    const pctLabel = `${(conversionSlope * 100).toFixed(1)}% conv.`;
    return { x1, y1, x2, y2, pctLabel };
  }, [conversionSlope, xDomainMin, xDomainMax, yDomainMin, yDomainMax, margin.left, margin.top, plotW, plotH]);

  // Quadrants split at the plotted group's medians (the halfway lines), so
  // "top right" means the better half on both measures.
  const { midX, midY } = useMemo(() => {
    if (points.length === 0) {
      return { midX: margin.left + plotW / 2, midY: margin.top + plotH / 2 };
    }
    const medX = median(points.map((p) => p.rawX));
    const medY = median(points.map((p) => p.rawY));
    const sx = Math.max(1, xDomainMax - xDomainMin);
    const sy = Math.max(1, yDomainMax - yDomainMin);
    const clamp = (v: number) => Math.max(0.08, Math.min(0.92, v));
    return {
      midX: margin.left + clamp((medX - xDomainMin) / sx) * plotW,
      midY: margin.top + plotH - clamp((medY - yDomainMin) / sy) * plotH,
    };
  }, [points, xDomainMin, xDomainMax, yDomainMin, yDomainMax, margin.left, margin.top, plotW, plotH]);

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

  const scopeLabel =
    points.length >= config.limit
      ? `Top ${config.limit} · by ${config.rankLabel}`
      : `Top ${points.length} of ${config.limit} · by ${config.rankLabel}`;

  const xSpan = Math.max(1, xDomainMax - xDomainMin);
  const ySpan = Math.max(1, yDomainMax - yDomainMin);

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
              Each dot is one player. Across: {config.xLabel}. Up: {config.yLabel}.
            </p>
            <p>
              The dashed lines mark the median on each measure. The shaded corner holds the players
              above the median on both.
            </p>
            {config.quadrants && (
              <p>
                Corners: top left, {config.quadrants.topLeft}; top right, {config.quadrants.topRight};
                bottom left, {config.quadrants.bottomLeft}; bottom right, {config.quadrants.bottomRight}.
              </p>
            )}
            <p>
              Showing the {scopeLabel.replace(' · ', ', ranked ')}. The {maxAutoLabels} highest are
              named. The competition, league and club filters narrow who is included.
            </p>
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

      {/* Responsive Interactive SVG Canvas */}
      <div ref={containerRef} className="relative w-full select-none">
        {loading ? (
          <div className="h-[360px] sm:h-[460px] flex items-center justify-center text-meta text-ink-4">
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
              <clipPath id={plotClipId}>
                <rect x={margin.left} y={margin.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Above the median on both measures */}
            <rect
              x={midX}
              y={margin.top}
              width={Math.max(0, margin.left + plotW - midX)}
              height={Math.max(0, midY - margin.top)}
              fill="var(--color-ink)"
              fillOpacity={0.03}
            />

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
                  <text x={margin.left - 8} y={y + 4} textAnchor="end" className="scatter-text">
                    {config.yIsPercent ? `${tick}%` : tick.toLocaleString('en-US')}
                  </text>
                </g>
              );
            })}

            {/* X ticks: numbers under the baseline, no vertical grid */}
            {xTicks.map((tick) => {
              const x = margin.left + ((tick - xDomainMin) / xSpan) * plotW;
              return (
                <text
                  key={`x-${tick}`}
                  x={x}
                  y={margin.top + plotH + 16}
                  textAnchor="middle"
                  className="scatter-text"
                >
                  {tick.toLocaleString('en-US')}
                </text>
              );
            })}

            {/* Open axes: left and bottom only */}
            <path
              d={`M${margin.left} ${margin.top} V${margin.top + plotH} H${margin.left + plotW}`}
              fill="none"
              stroke="var(--color-line-strong)"
              strokeWidth={1}
            />

            {/* Halfway lines */}
            <g className="pointer-events-none" aria-hidden="true">
              <line
                x1={midX}
                y1={margin.top}
                x2={midX}
                y2={margin.top + plotH}
                {...HALFWAY_STROKE}
              />
              <line
                x1={margin.left}
                y1={midY}
                x2={margin.left + plotW}
                y2={midY}
                {...HALFWAY_STROKE}
              />
            </g>

            {/* Corner names, where there is room for them; a phone reads them in the "?" */}
            {config.quadrants && !isMobile && (
              <g className="pointer-events-none select-none" aria-hidden="true">
                {QUADRANT_ORDER.map((key) => {
                  const isRight = key === 'topRight' || key === 'bottomRight';
                  const isBottom = key === 'bottomLeft' || key === 'bottomRight';
                  return (
                    <text
                      key={key}
                      x={isRight ? margin.left + plotW - 10 : margin.left + 10}
                      y={isBottom ? margin.top + plotH - 10 : margin.top + 16}
                      textAnchor={isRight ? 'end' : 'start'}
                      className="scatter-text"
                      style={key === 'topRight' ? { fill: 'var(--color-signal)' } : undefined}
                      fillOpacity={key === 'topRight' ? 0.85 : 0.75}
                    >
                      {config.quadrants?.[key]}
                    </text>
                  );
                })}
              </g>
            )}

            {/* Axis titles: short, with direction arrows */}
            <text
              x={margin.left + plotW}
              y={size.height - 8}
              textAnchor="end"
              className="scatter-text"
              aria-hidden="true"
            >
              {config.xShort} →
            </text>
            <text x={isMobile ? 4 : 10} y={margin.top - 14} className="scatter-text" aria-hidden="true">
              ↑ {config.yShort}
            </text>

            {/* Diagonal Conversion Reference Line (Shooting preset) */}
            {refLine && (
              <g className="pointer-events-none" aria-hidden="true">
                <line
                  x1={refLine.x1}
                  y1={refLine.y1}
                  x2={refLine.x2}
                  y2={refLine.y2}
                  stroke="var(--color-ink)"
                  strokeOpacity={0.35}
                  strokeWidth={1.25}
                  strokeDasharray="5 4"
                />
                <text
                  x={Math.max(margin.left + 60, refLine.x2 - 6)}
                  y={Math.max(margin.top + 30, refLine.y2 - 6)}
                  textAnchor="end"
                  className="scatter-text"
                >
                  {refLine.pctLabel}
                </text>
              </g>
            )}

            {/* Player dots: one flat colour; the named and the chosen are larger and solid */}
            {points.map((pt) => {
              const isHovered = hoveredId === pt.player.id && !suppressTooltip;
              const dimmed = hasSearch && !pt.isSearchMatch && !pt.isSelected && !isHovered;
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
              const fillOpacity = dimmed
                ? 0.12
                : pt.isSelected || pt.isSearchMatch || isHovered || isNamed
                  ? 1
                  : 0.38;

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
                      stroke={pt.isSelected ? 'var(--color-ink)' : DOT_YELLOW}
                      strokeOpacity={pt.isSelected ? 0.95 : 0.85}
                      strokeWidth={pt.isSelected ? 1.5 : 1.25}
                    />
                  )}

                  <circle
                    cx={pt.cx}
                    cy={pt.cy}
                    r={radius}
                    fill={DOT_YELLOW}
                    fillOpacity={fillOpacity}
                    stroke="var(--color-surface)"
                    strokeWidth={isNamed ? 1.5 : 0.75}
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
                <div className="mt-2 pt-2 border-t border-line grid grid-cols-3 gap-2 text-meta tabular-nums">
                  <div>
                    <div className="text-ink-4">{config.xShort}</div>
                    <div className="text-ink font-medium">
                      {formatStatVal(hoveredPoint.rawX, false, config.xDecimals)}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-4">{config.yShort}</div>
                    <div className="text-ink font-medium">
                      {formatStatVal(hoveredPoint.rawY, config.yIsPercent, config.yDecimals)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-ink-4">{third.label}</div>
                    <div className="text-ink-3">{third.value}</div>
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
  );
}
