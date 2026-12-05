import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Info, Search, X } from 'lucide-react';
import { formatShortClubName } from '../lib/csvAdapter';
import type { Player } from '../types/player';
import { SelectMenu, type SelectOption } from './SelectMenu';

export type ScatterPresetId =
  | 'scorers_creators'
  | 'shooting'
  | 'defensive'
  | 'gk_saves_pct'
  | 'gk_clean_sheets';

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
  yIsPercent?: boolean;
  zoomAxes?: boolean;
  getX: (p: Player) => number | null;
  getY: (p: Player) => number | null;
  getRankScore: (p: Player, x: number, y: number) => number;
  hasReferenceLine?: boolean;
  quadrants?: QuadrantLabels;
}

export const SCATTER_PRESETS: Record<ScatterPresetId, ScatterPresetConfig> = {
  scorers_creators: {
    id: 'scorers_creators',
    label: 'Scorers vs Creators',
    rankLabel: 'Goals + Assists',
    isGK: false,
    limit: 100,
    xLabel: 'Goals',
    yLabel: 'Assists',
    xShort: 'Gls',
    yShort: 'Ast',
    getX: (p) => p.metrics['Gls'] ?? 0,
    getY: (p) => p.metrics['Ast'] ?? 0,
    getRankScore: (_p, x, y) => x + y,
    quadrants: {
      topLeft: 'Creators',
      topRight: 'Complete forwards',
      bottomLeft: 'Supporting',
      bottomRight: 'Finishers',
    },
  },
  shooting: {
    id: 'shooting',
    label: 'Shooting',
    rankLabel: 'Shots + Goals',
    isGK: false,
    limit: 100,
    xLabel: 'Shots',
    yLabel: 'Goals',
    xShort: 'Sh',
    yShort: 'Gls',
    getX: (p) => p.metrics['Sh'] ?? 0,
    getY: (p) => p.metrics['Gls'] ?? 0,
    getRankScore: (_p, x, y) => x + y,
    hasReferenceLine: true,
    quadrants: {
      topLeft: 'Clinical',
      topRight: 'High-volume scorers',
      bottomLeft: 'Low volume',
      bottomRight: 'High volume, low conv.',
    },
  },
  defensive: {
    id: 'defensive',
    label: 'Defensive work',
    rankLabel: 'Tackles + Interceptions',
    isGK: false,
    limit: 100,
    xLabel: 'Tackles Won',
    yLabel: 'Interceptions',
    xShort: 'TklW',
    yShort: 'Int',
    getX: (p) => p.metrics['TklW'] ?? 0,
    getY: (p) => p.metrics['Int'] ?? 0,
    getRankScore: (_p, x, y) => x + y,
    quadrants: {
      topLeft: 'Ball readers',
      topRight: 'Complete ball-winners',
      bottomLeft: 'Positional',
      bottomRight: 'Tacklers',
    },
  },
  gk_saves_pct: {
    id: 'gk_saves_pct',
    label: 'Goalkeepers (Saves vs Save %)',
    rankLabel: 'Saves',
    isGK: true,
    limit: 30,
    xLabel: 'Saves',
    yLabel: 'Save %',
    xShort: 'Saves',
    yShort: 'Save%',
    yIsPercent: true,
    zoomAxes: true,
    getX: (p) => p.metrics['Saves'] ?? null,
    getY: (p) => p.metrics['Save%'] ?? null,
    getRankScore: (p) => p.metrics['Saves'] ?? 0,
    quadrants: {
      topLeft: 'Selective stoppers',
      topRight: 'High-volume wall',
      bottomLeft: 'Quiet load',
      bottomRight: 'Under siege',
    },
  },
  gk_clean_sheets: {
    id: 'gk_clean_sheets',
    label: 'Goalkeepers (Clean Sheets vs Save %)',
    rankLabel: 'Saves',
    isGK: true,
    limit: 30,
    xLabel: 'Clean Sheets',
    yLabel: 'Save %',
    xShort: 'CS',
    yShort: 'Save%',
    yIsPercent: true,
    zoomAxes: true,
    getX: (p) => p.metrics['CS'] ?? null,
    getY: (p) => p.metrics['Save%'] ?? null,
    getRankScore: (p) => p.metrics['Saves'] ?? 0,
    quadrants: {
      topLeft: 'Shot-stoppers',
      topRight: 'Shutout walls',
      bottomLeft: 'Exposed',
      bottomRight: 'Protected by defense',
    },
  },
};

const PRESET_OPTIONS: SelectOption<ScatterPresetId>[] = [
  {
    value: 'scorers_creators',
    label: 'Scorers vs Creators',
    description: 'Goals vs assists',
  },
  {
    value: 'shooting',
    label: 'Shooting',
    description: 'Shots vs goals',
  },
  {
    value: 'defensive',
    label: 'Defensive work',
    description: 'Tackles won vs interceptions',
  },
  {
    value: 'gk_saves_pct',
    label: 'Goalkeepers · Saves',
    description: 'Saves vs save %',
  },
  {
    value: 'gk_clean_sheets',
    label: 'Goalkeepers · Clean sheets',
    description: 'Clean sheets vs save %',
  },
];

const DOT_YELLOW = '#F5D500';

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
  const [lastTappedPlayer, setLastTappedPlayer] = useState<Player | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const w = el.clientWidth;
      if (!w) return;
      const isMob = w < 640;
      const h = isMob ? 360 : Math.min(520, Math.max(420, Math.round(w * 0.45)));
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
  const maxAutoLabels = isMobile ? 5 : 8;

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const hasSearch = trimmedQuery.length > 0;

  const margin = isMobile
    ? { top: 20, right: 16, bottom: 44, left: 42 }
    : { top: 24, right: 28, bottom: 50, left: 56 };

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

    const useZoomX = Boolean(config.zoomAxes && preset === 'gk_saves_pct' && ranked.length > 1);
    const useZoomY = Boolean(config.zoomAxes && ranked.length > 1);

    const xLo = useZoomX ? Math.max(0, Math.floor(minX - 2)) : 0;
    const xHi = Math.max(xLo + 4, Math.ceil(maxX * (useZoomX ? 1.04 : 1.08)));

    const yLo = useZoomY ? Math.max(0, Math.floor(minY - 3)) : 0;
    const yHi = config.yIsPercent
      ? Math.min(100, Math.max(yLo + 10, Math.ceil(maxY + 2)))
      : Math.max(yLo + 4, Math.ceil(maxY * 1.1));

    const xt = computeNiceTicks(xLo, xHi, isMobile ? 4 : 6);
    const yt = computeNiceTicks(yLo, yHi, isMobile ? 4 : 5);
    const xDomMin = xt[0] ?? 0;
    const xDomMax = xt[xt.length - 1] || 1;
    const yDomMin = yt[0] ?? 0;
    const yDomMax = yt[yt.length - 1] || 1;

    const xSpan = Math.max(1, xDomMax - xDomMin);
    const ySpan = Math.max(1, yDomMax - yDomMin);

    const pts: PlotPoint[] = ranked.map(({ player, rawX, rawY, rankScore }) => {
      // Independent uncorrelated ±0.15 jitter on both axes, seeded per player
      const [u1, u2] = seededUnitPair(player.id);
      const jx = (u1 * 2 - 1) * 0.15;
      const jy = (u2 * 2 - 1) * 0.15;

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
        color: DOT_YELLOW,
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

    const charW = isMobile ? 5.6 : 6.1;
    const labelH = 14;

    const offsets = [
      { dx: 7, dy: -7, anchor: 'start' as const },
      { dx: -7, dy: -7, anchor: 'end' as const },
      { dx: 7, dy: 12, anchor: 'start' as const },
      { dx: -7, dy: 12, anchor: 'end' as const },
      { dx: 0, dy: -11, anchor: 'middle' as const },
      { dx: 0, dy: 15, anchor: 'middle' as const },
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

  const midX = margin.left + plotW / 2;
  const midY = margin.top + plotH / 2;

  const tooltipStyle = useMemo(() => {
    if (!hoveredPoint) return null;
    const tooltipW = 228;
    const preferLeft = hoveredPoint.cx > size.width - tooltipW - 24;
    const left = preferLeft
      ? Math.max(8, hoveredPoint.cx - tooltipW - 14)
      : Math.min(size.width - tooltipW - 8, hoveredPoint.cx + 14);
    const top = Math.max(8, Math.min(size.height - 122, hoveredPoint.cy - 24));
    return { left, top };
  }, [hoveredPoint, size.width, size.height]);

  const handleDotClick = (player: Player) => {
    setLastTappedPlayer(player);
    onToggleCompare(player);
  };

  const formatStatVal = (val: number, isPercent?: boolean) =>
    isPercent ? `${val.toFixed(1)}%` : Math.round(val).toLocaleString('en-US');

  const getThirdTooltipStat = (pt: PlotPoint): { label: string; value: string } => {
    if (config.isGK) {
      if (preset === 'gk_saves_pct') {
        return {
          label: 'CS',
          value: (pt.player.metrics['CS'] ?? 0).toLocaleString('en-US'),
        };
      }
      return {
        label: 'Saves',
        value: (pt.player.metrics['Saves'] ?? 0).toLocaleString('en-US'),
      };
    }
    if (preset === 'scorers_creators') {
      return {
        label: 'Sh',
        value: (pt.player.metrics['Sh'] ?? 0).toLocaleString('en-US'),
      };
    }
    if (preset === 'shooting') {
      const gsh = pt.player.metrics['G/Sh'];
      return {
        label: 'G/Sh',
        value: gsh !== null && gsh !== undefined ? `${(gsh * 100).toFixed(0)}%` : '—',
      };
    }
    return {
      label: 'Tkl+Int',
      value: Math.round(pt.rawX + pt.rawY).toLocaleString('en-US'),
    };
  };

  const scopeLabel =
    points.length >= config.limit
      ? `Top ${config.limit} · by ${config.rankLabel}`
      : `Top ${points.length} of ${config.limit} · by ${config.rankLabel}`;

  const xSpan = Math.max(1, xDomainMax - xDomainMin);
  const ySpan = Math.max(1, yDomainMax - yDomainMin);

  return (
    <div className="bg-surface border border-line rounded-2xl overflow-hidden">
      {/* Chart Header: Preset Dropdown, Top-N Label & Role Legend */}
      <div className="px-4 sm:px-5 py-3.5 border-b border-line bg-sunken flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto min-w-0">
          <SelectMenu
            value={preset}
            options={PRESET_OPTIONS}
            onChange={onPresetChange}
            ariaLabel="Chart preset"
            className="w-full sm:w-auto max-w-full min-w-0"
          />

          <span className="text-xs text-ink-4 font-mono tabular-nums">
            {scopeLabel}
          </span>
        </div>

        <div className="relative w-full md:w-[240px] lg:w-[264px] shrink-0">
          <label htmlFor={`${uid}-chart-search`} className="sr-only">
            Highlight player or club on chart
          </label>
          <Search
            className="w-4 h-4 text-ink-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.5}
          />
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
            placeholder="Highlight on chart"
            className="w-full h-11 md:h-9 pl-9 pr-11 md:pr-9 bg-surface border border-line hover:border-line-hover focus:border-signal rounded-lg text-base md:text-xs text-ink placeholder-ink-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/40 transition-colors duration-150"
          />
          {searchQuery.length > 0 && (
            <button
              type="button"
              onClick={() => onSearchChange('')}
              aria-label="Clear chart highlight"
              className="absolute right-0 top-0 inline-flex h-11 w-11 md:h-9 md:w-9 items-center justify-center rounded-r-lg text-ink-4 hover:text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>

      </div>

      {/* Responsive Interactive SVG Canvas */}
      <div ref={containerRef} className="relative w-full select-none">
        {loading ? (
          <div className="h-[360px] sm:h-[460px] flex items-center justify-center text-xs text-ink-4">
            Loading season plot…
          </div>
        ) : points.length === 0 ? (
          <div className="h-[340px] flex flex-col items-center justify-center px-6 text-center">
            <p className="text-sm text-ink font-medium">
              No players match the current filters
            </p>
            <p className="text-xs text-ink-3 mt-1">
              Try clearing club, league, or role filters to plot players
            </p>
          </div>
        ) : (
          <svg
            width={size.width}
            height={size.height}
            viewBox={`0 0 ${size.width} ${size.height}`}
            className="block w-full overflow-hidden sm:overflow-visible"
            role="img"
            aria-label={`${config.label} scatter plot: ${config.xLabel} versus ${config.yLabel}`}
            onMouseLeave={() => setHoveredId(null)}
          >
            <defs>
              <clipPath id={plotClipId}>
                <rect x={margin.left} y={margin.top} width={plotW} height={plotH} />
              </clipPath>
            </defs>

            {/* Plot canvas backdrop */}
            <rect
              x={margin.left}
              y={margin.top}
              width={plotW}
              height={plotH}
              fill="var(--color-sunken)"
            />

            {/* Quadrant Midpoint Crosshair Dividers */}
            <g className="pointer-events-none" aria-hidden="true">
              <line
                x1={midX}
                y1={margin.top}
                x2={midX}
                y2={margin.top + plotH}
                stroke="rgba(255,255,255,0.10)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              <line
                x1={margin.left}
                y1={midY}
                x2={margin.left + plotW}
                y2={midY}
                stroke="rgba(255,255,255,0.10)"
                strokeWidth={1}
                strokeDasharray="3 4"
              />
            </g>

            {/* Plot Border */}
            <rect
              x={margin.left}
              y={margin.top}
              width={plotW}
              height={plotH}
              fill="transparent"
              stroke="rgba(255,255,255,0.10)"
              strokeWidth={1}
            />

            {/* Vertical Gridlines & X Ticks */}
            {xTicks.map((tick) => {
              const x = margin.left + ((tick - xDomainMin) / xSpan) * plotW;
              return (
                <g key={`x-${tick}`}>
                  <line
                    x1={x}
                    y1={margin.top}
                    x2={x}
                    y2={margin.top + plotH}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={1}
                  />
                  <text
                    x={x}
                    y={margin.top + plotH + 16}
                    textAnchor="middle"
                    className="font-mono text-[11px] tabular-nums"
                    fill="#7E7E85"
                  >
                    {tick.toLocaleString('en-US')}
                  </text>
                </g>
              );
            })}

            {/* Horizontal Gridlines & Y Ticks */}
            {yTicks.map((tick) => {
              const y = margin.top + plotH - ((tick - yDomainMin) / ySpan) * plotH;
              return (
                <g key={`y-${tick}`}>
                  <line
                    x1={margin.left}
                    y1={y}
                    x2={margin.left + plotW}
                    y2={y}
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth={1}
                  />
                  <text
                    x={margin.left - 8}
                    y={y + 3.5}
                    textAnchor="end"
                    className="font-mono text-[11px] tabular-nums"
                    fill="#7E7E85"
                  >
                    {config.yIsPercent ? `${tick}%` : tick.toLocaleString('en-US')}
                  </text>
                </g>
              );
            })}

            {/* Quadrant labels */}
            {config.quadrants && (
              <g className="pointer-events-none select-none" aria-hidden="true">
                {QUADRANT_ORDER.map((key) => {
                  const isRight = key === 'topRight' || key === 'bottomRight';
                  const isBottom = key === 'bottomLeft' || key === 'bottomRight';
                  return (
                    <text
                      key={key}
                      x={isRight ? margin.left + plotW - 10 : margin.left + 10}
                      y={isBottom ? margin.top + plotH - 12 : margin.top + 18}
                      textAnchor={isRight ? 'end' : 'start'}
                      className="font-mono text-[11px] font-medium"
                      fill="#9898A0"
                    >
                      {config.quadrants?.[key]}
                    </text>
                  );
                })}
              </g>
            )}

            {/* Axis Titles */}
            <text
              x={margin.left + plotW / 2}
              y={size.height - 10}
              textAnchor="middle"
              className="text-[11px] font-medium"
              fill="#9898A0"
            >
              {config.xLabel}
            </text>
            <text
              x={14}
              y={margin.top + plotH / 2}
              textAnchor="middle"
              transform={`rotate(-90 14 ${margin.top + plotH / 2})`}
              className="text-[11px] font-medium"
              fill="#9898A0"
            >
              {config.yLabel}
            </text>

            {/* Diagonal Conversion Reference Line (Shooting preset) */}
            {refLine && (
              <g className="pointer-events-none" aria-hidden="true">
                <line
                  x1={refLine.x1}
                  y1={refLine.y1}
                  x2={refLine.x2}
                  y2={refLine.y2}
                  stroke="#EDEDED"
                  strokeOpacity={0.35}
                  strokeWidth={1.25}
                  strokeDasharray="5 4"
                />
                <text
                  x={Math.max(margin.left + 60, refLine.x2 - 6)}
                  y={Math.max(margin.top + 30, refLine.y2 - 6)}
                  textAnchor="end"
                  className="font-mono text-[11px]"
                  fill="#C8C8CE"
                >
                  {refLine.pctLabel}
                </text>
              </g>
            )}

            {/* Player Dots (All Yellow, High-Contrast) */}
            {points.map((pt) => {
              const isHovered = hoveredId === pt.player.id && !suppressTooltip;
              const dimmed = hasSearch && !pt.isSearchMatch && !pt.isSelected && !isHovered;
              const radius = pt.isSelected
                ? isMobile
                  ? 5.5
                  : 5.0
                : pt.isSearchMatch || isHovered
                  ? 5.0
                  : isMobile
                    ? 4.0
                    : 3.75;

              const fillOpacity = dimmed
                ? 0.2
                : pt.isSelected || pt.isSearchMatch || isHovered
                  ? 1
                  : 0.94;

              return (
                <g
                  key={pt.player.id}
                  onMouseEnter={() => {
                    if (!suppressTooltip) setHoveredId(pt.player.id);
                  }}
                  onMouseLeave={() => setHoveredId((prev) => (prev === pt.player.id ? null : prev))}
                  onClick={() => handleDotClick(pt.player)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      handleDotClick(pt.player);
                    }
                  }}
                  tabIndex={0}
                  role="button"
                  aria-label={`${pt.player.name}, ${formatShortClubName(pt.player.squad)}, ${config.xShort} ${formatStatVal(pt.rawX)}, ${config.yShort} ${formatStatVal(pt.rawY, config.yIsPercent)}. Click to compare`}
                  className="cursor-pointer focus:outline-none"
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
                      stroke={pt.isSelected ? '#EDEDED' : DOT_YELLOW}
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
                    stroke="#050507"
                    strokeWidth={1.1}
                  />
                </g>
              );
            })}

            {/* Top-N / Selected / Search Labels */}
            <g className="pointer-events-none">
              {placedLabels.map((lbl) => (
                <text
                  key={lbl.playerId}
                  x={lbl.x}
                  y={lbl.y}
                  textAnchor={lbl.anchor}
                  className={`text-[11px] font-medium ${
                    lbl.priority === 'selected' ? 'font-semibold' : ''
                  }`}
                  fill={
                    lbl.priority === 'selected'
                      ? '#F5D500'
                      : lbl.priority === 'search'
                        ? '#EDEDED'
                        : '#EDEDED'
                  }
                  stroke="#0E0E11"
                  strokeWidth={3}
                  paintOrder="stroke"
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
            className="hidden sm:block pointer-events-none absolute z-30 w-56 px-3 py-2.5 bg-sunken border border-line-strong rounded-xl shadow-[0_10px_28px_rgba(0,0,0,0.6)]"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-medium text-ink truncate">
                  {hoveredPoint.player.name}
                </div>
                <div className="text-[11px] text-ink-3 truncate">
                  {formatShortClubName(hoveredPoint.player.squad)} · {hoveredPoint.player.roleGroup}
                </div>
              </div>
              <span
                className="w-2 h-2 rounded-full mt-1 shrink-0"
                style={{ backgroundColor: hoveredPoint.color }}
              />
            </div>

            {(() => {
              const third = getThirdTooltipStat(hoveredPoint);
              return (
                <div className="mt-2 pt-2 border-t border-line grid grid-cols-3 gap-2 font-mono text-[11px] tabular-nums">
                  <div>
                    <div className="text-ink-4">{config.xShort}</div>
                    <div className="text-ink font-medium">
                      {formatStatVal(hoveredPoint.rawX)}
                    </div>
                  </div>
                  <div>
                    <div className="text-ink-4">{config.yShort}</div>
                    <div className="text-ink font-medium">
                      {formatStatVal(hoveredPoint.rawY, config.yIsPercent)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-ink-4">{third.label}</div>
                    <div className="text-ink-3">{third.value}</div>
                  </div>
                </div>
              );
            })()}

            <div className="mt-1.5 text-[11px] text-signal">
              {hoveredPoint.isSelected ? 'Selected · Click to remove' : 'Click dot to compare'}
            </div>
          </div>
        )}
      </div>

      {/* Footer Hint + Mobile Last-Tapped Summary */}
      <div className="px-4 sm:px-5 py-2.5 border-t border-line bg-sunken flex flex-wrap items-center justify-between gap-2 text-xs text-ink-4">
        <span className="inline-flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-ink-4 shrink-0" strokeWidth={1.5} />
          <span>
            {isMobile
              ? 'Tap any dot to add to compare tray · Top 5 labeled'
              : 'Click any dot to add to compare tray · Top 10 labeled'}
          </span>
        </span>
        {lastTappedPlayer && isMobile && (
          <span className="font-mono text-[11px] text-ink tabular-nums truncate">
            {lastTappedPlayer.lastName} ({formatShortClubName(lastTappedPlayer.squad)}) ·{' '}
            {config.xShort} {formatStatVal(config.getX(lastTappedPlayer) ?? 0)} · {config.yShort}{' '}
            {formatStatVal(config.getY(lastTappedPlayer) ?? 0, config.yIsPercent)}
          </span>
        )}
      </div>
    </div>
  );
}
