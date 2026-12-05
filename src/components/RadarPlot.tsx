import { useEffect, useMemo, useRef, useState } from 'react';

export interface RadarAxisPoint {
  id: string;
  shortLabel: string;
  label: string;
  pctA: number | null;
  valA: string;
  pctB?: number | null;
  valB?: string;
}

interface RadarPlotProps {
  points: RadarAxisPoint[];
  nameA: string;
  nameB?: string;
  size?: number;
  highlightTopAxes?: number;
  usePlainLabels?: boolean;
  interactive?: boolean;
  showLegend?: boolean;
}

function splitLabelLines(text: string): string[] {
  if (text.length <= 10 || !text.includes(' ')) return [text];
  const words = text.split(' ');
  if (words.length === 2) return words;
  // Find split closest to middle by character length
  let bestIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const leftLen = words.slice(0, i).join(' ').length;
    const rightLen = words.slice(i).join(' ').length;
    const diff = Math.abs(leftLen - rightLen);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
}

export function RadarPlot({
  points,
  nameA,
  nameB,
  size = 320,
  highlightTopAxes = 0,
  usePlainLabels = false,
  interactive = true,
  showLegend = true,
}: RadarPlotProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wrapW, setWrapW] = useState(0);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const w = entries[0]?.contentRect.width ?? 0;
      if (w > 0) setWrapW(w);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const count = points.length;

  const topAxisIndices = useMemo(() => {
    if (!highlightTopAxes || highlightTopAxes <= 0 || count === 0) {
      return new Set<number>();
    }
    return new Set(
      points
        .map((pt, idx) => ({ idx, pct: pt.pctA }))
        .filter((item): item is { idx: number; pct: number } => item.pct !== null)
        .sort((a, b) => b.pct - a.pct)
        .slice(0, highlightTopAxes)
        .map((item) => item.idx)
    );
  }, [points, highlightTopAxes, count]);

  if (count < 3) return null;

  // The SVG viewBox matches its rendered width, so label text keeps a true 11px
  // size no matter how narrow the card gets. Narrow cards switch to short axis
  // labels so the labels never collide with the plot.
  const measured = wrapW > 0 ? wrapW : size;
  const compact = usePlainLabels && measured < 420;
  const viewW = usePlainLabels ? Math.max(250, Math.round(measured)) : size;
  const viewH = usePlainLabels
    ? Math.round(viewW * (compact ? 0.82 : 0.74))
    : size;
  const cx = viewW / 2;
  const cy = viewH / 2;
  const maxR = usePlainLabels
    ? Math.min(viewW * (compact ? 0.24 : 0.25), viewH * (compact ? 0.34 : 0.4))
    : size * 0.34;
  const rings = [25, 50, 75, 100];

  const polarToXY = (index: number, pct: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = (Math.max(4, Math.min(100, pct)) / 100) * maxR;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      angle,
    };
  };

  const getLabelPos = (index: number) => {
    const angle = (Math.PI * 2 * index) / count - Math.PI / 2;
    const r = compact
      ? maxR + 14 + 10 * Math.pow(Math.abs(Math.sin(angle)), 2)
      : usePlainLabels
        ? maxR + 24 + 14 * Math.pow(Math.abs(Math.sin(angle)), 2)
        : maxR * 1.24;
    return {
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      angle,
    };
  };

  const buildPolygon = (selector: (p: RadarAxisPoint) => number | null | undefined) =>
    points
      .map((pt, i) => {
        const val = selector(pt);
        const { x, y } = polarToXY(i, val ?? 0);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const polyA = buildPolygon((p) => p.pctA);
  const polyB = nameB ? buildPolygon((p) => p.pctB) : null;

  const activePoint = interactive && hoveredIndex !== null ? points[hoveredIndex] : null;
  const hasTopHighlights = topAxisIndices.size > 0;

  return (
    <div className="flex flex-col items-center w-full">
      <div
        ref={wrapRef}
        className={`relative w-full flex items-center justify-center mx-auto ${
          usePlainLabels ? 'max-w-[520px] px-1' : 'max-w-[340px] aspect-square'
        }`}
      >
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="w-full h-auto select-none"
          role="img"
          aria-label={`Percentile profile radar for ${nameA}${nameB ? ` compared with ${nameB}` : ''}`}
        >
          {/* Concentric percentile polygons */}
          {rings.map((ring) => {
            const ringPts = points
              .map((_, i) => {
                const { x, y } = polarToXY(i, ring);
                return `${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(' ');
            return (
              <polygon
                key={ring}
                points={ringPts}
                fill="none"
                stroke={ring === 50 ? '#3E3E47' : '#232327'}
                strokeWidth={ring === 50 ? 1.1 : 0.75}
                strokeDasharray={ring === 50 ? '3 3' : undefined}
              />
            );
          })}

          {/* Axis spokes */}
          {points.map((pt, i) => {
            const outer = polarToXY(i, 100);
            const isHovered = interactive && hoveredIndex === i;
            const isTop = topAxisIndices.has(i);
            return (
              <line
                key={pt.id}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={isHovered ? '#5A5A64' : isTop ? 'rgba(245, 213, 0, 0.25)' : '#26262B'}
                strokeWidth={isHovered ? 1.25 : 0.75}
              />
            );
          })}

          {/* Player B polygon */}
          {polyB && (
            <polygon
              points={polyB}
              fill="rgba(237, 237, 237, 0.08)"
              stroke="#EDEDED"
              strokeWidth="1.5"
              strokeDasharray="4 2"
              strokeLinejoin="round"
            />
          )}

          {/* Player A polygon */}
          <polygon
            points={polyA}
            fill="rgba(245, 213, 0, 0.16)"
            stroke="#F5D500"
            strokeWidth="1.75"
            strokeLinejoin="round"
          />

          {/* Vertices & labels */}
          {points.map((pt, i) => {
            const posA = polarToXY(i, pt.pctA ?? 0);
            const posB = nameB ? polarToXY(i, pt.pctB ?? 0) : null;
            const labelPos = getLabelPos(i);
            const isHovered = interactive && hoveredIndex === i;
            const isTop = topAxisIndices.has(i);

            const cos = Math.cos(labelPos.angle);
            const textAnchor: 'start' | 'end' | 'middle' = usePlainLabels
              ? cos > 0.25
                ? 'start'
                : cos < -0.25
                  ? 'end'
                  : 'middle'
              : 'middle';

            const dotRadius = isHovered ? 5 : isTop ? 4.5 : 2.5;
            const labelFill = isHovered
              ? '#EDEDED'
              : isTop
                ? '#F5D500'
                : hasTopHighlights
                  ? '#86868E'
                  : '#9898A0';

            // Keep readable plain labels wherever they fit; only fall back to
            // the metric abbreviation when a single word is too long to place.
            const plainText = usePlainLabels ? pt.label : pt.shortLabel;
            const longestWord = Math.max(
              ...plainText.split(' ').map((word) => word.length)
            );
            const displayText =
              compact && longestWord > 11 ? pt.shortLabel : plainText;
            const shouldSplit =
              compact || (usePlainLabels && displayText.length > 14);
            const lines = shouldSplit
              ? splitLabelLines(displayText)
              : [displayText];

            return (
              <g
                key={pt.id}
                onMouseEnter={interactive ? () => setHoveredIndex(i) : undefined}
                onMouseLeave={interactive ? () => setHoveredIndex(null) : undefined}
                className={interactive ? 'cursor-pointer' : undefined}
              >
                {interactive && (
                  <>
                    <title>{`${pt.label} (${pt.shortLabel}): ${pt.valA}${pt.pctA !== null ? ` · ${pt.pctA}th percentile` : ''}`}</title>
                    {/* Hit zone */}
                    <circle cx={posA.x} cy={posA.y} r="14" fill="transparent" />
                    <circle cx={labelPos.x} cy={labelPos.y} r="18" fill="transparent" />
                  </>
                )}

                {posB && (
                  <circle
                    cx={posB.x}
                    cy={posB.y}
                    r={isHovered ? 3.5 : 2.25}
                    fill="#EDEDED"
                    stroke="#19191C"
                    strokeWidth="1"
                  />
                )}

                {isTop && (
                  <circle
                    cx={posA.x}
                    cy={posA.y}
                    r={dotRadius + 2.5}
                    fill="none"
                    stroke="#F5D500"
                    strokeOpacity={0.35}
                    strokeWidth="1"
                  />
                )}

                <circle
                  cx={posA.x}
                  cy={posA.y}
                  r={dotRadius}
                  fill="#F5D500"
                  stroke="#19191C"
                  strokeWidth="1.2"
                />

                <text
                  x={labelPos.x}
                  y={labelPos.y}
                  textAnchor={textAnchor}
                  dominantBaseline="middle"
                  className={`${
                    usePlainLabels ? 'text-[11px]' : 'font-mono text-[11px]'
                  } ${isTop ? 'font-semibold' : 'font-medium'} transition-colors duration-150`}
                  fill={labelFill}
                >
                  {lines.length === 1 ? (
                    lines[0]
                  ) : (
                    <>
                      <tspan x={labelPos.x} dy="-0.55em">
                        {lines[0]}
                      </tspan>
                      <tspan x={labelPos.x} dy="1.15em">
                        {lines[1]}
                      </tspan>
                    </>
                  )}
                </text>
              </g>
            );
          })}

          {/* Subtle center 50th label */}
          <text
            x={cx + 4}
            y={cy - maxR * 0.5 + 3}
            className="font-mono text-[11px]"
            fill="#86868E"
          >
            50
          </text>
        </svg>
      </div>

      {/* Legend / optional inspection readout */}
      {(interactive || showLegend) && (
        <div
          className={`w-full mt-2 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-3 text-xs ${
            interactive ? 'min-h-[48px]' : ''
          }`}
        >
          {interactive && activePoint ? (
            <>
              <span className="text-ink font-medium truncate">{activePoint.label}</span>
              <div className="flex items-center gap-4 font-mono tabular-nums shrink-0">
                <span className="text-signal">
                  {activePoint.valA} ({activePoint.pctA ?? '—'}p)
                </span>
                {nameB && (
                  <span className="text-ink">
                    {activePoint.valB} ({activePoint.pctB ?? '—'}p)
                  </span>
                )}
              </div>
            </>
          ) : (
            <div
              className={`w-full flex items-center text-ink-3 ${
                interactive ? 'justify-between' : 'justify-end'
              }`}
            >
              {interactive && <span>Hover an axis to inspect</span>}
              <div className="flex items-center gap-3 font-mono text-xs">
                {hasTopHighlights ? (
                  <span className="flex items-center gap-1.5 text-signal">
                    <span className="inline-block w-2 h-2 rounded-full bg-signal" />
                    Top 3 strengths
                  </span>
                ) : (
                  <>
                    <span className="flex items-center gap-1.5 text-signal">
                      <span className="inline-block w-3 h-[2px] bg-signal" />
                      {nameA}
                    </span>
                    {nameB && (
                      <span className="flex items-center gap-1.5 text-ink">
                        <span className="inline-block w-3 h-[2px] border-t border-dashed border-ink" />
                        {nameB}
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
