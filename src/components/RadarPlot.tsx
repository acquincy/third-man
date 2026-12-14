import { useEffect, useRef, useState } from 'react';
import { HALFWAY_STROKE } from '../lib/halfway';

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
  /** Width used until the chart has measured its own box. */
  size?: number;
  /** Marks the best N axes of side A with a dot. */
  highlightTopAxes?: number;
  /** Plain axis names ("Pass accuracy") where they fit; abbreviations otherwise. */
  usePlainLabels?: boolean;
  /** Hovering or focusing an axis lifts its label; the numbers are in its tooltip. */
  interactive?: boolean;
  /** Names the two shapes under the chart. Only drawn for a head-to-head. */
  showLegend?: boolean;
}

/** A label of two or more words on two lines, split nearest the middle. */
function splitLabelLines(text: string): string[] {
  if (text.length <= 9 || !text.includes(' ')) return [text];
  const words = text.split(' ');
  let bestIdx = 1;
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = i;
    }
  }
  return [words.slice(0, bestIdx).join(' '), words.slice(bestIdx).join(' ')];
}

const describe = (label: string, value: string | undefined, pct: number | null | undefined) =>
  `${label}: ${value ?? '–'}${pct !== null && pct !== undefined ? `, percentile ${pct}` : ''}`;

/**
 * Percentiles as a shape: one axis per stat, the centre is the bottom of the field and the rim
 * the top. The dashed ring is the median player, the only reference mark. Values stay out of
 * the chart: they are in each axis's tooltip and in a list for screen readers.
 */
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
  const [active, setActive] = useState<number | null>(null);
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
  if (count < 3) return null;

  const topAxes =
    highlightTopAxes > 0
      ? new Set(
          points
            .map((pt, idx) => ({ idx, pct: pt.pctA }))
            .filter((item): item is { idx: number; pct: number } => item.pct !== null)
            .sort((a, b) => b.pct - a.pct)
            .slice(0, highlightTopAxes)
            .map((item) => item.idx)
        )
      : new Set<number>();

  // The viewBox matches the rendered width, so the lettering keeps its true size at any width.
  const viewW = Math.max(240, Math.round(wrapW > 0 ? wrapW : size));
  // Plain names need room either side of the plot; under 270px only abbreviations fit.
  const plain = usePlainLabels && viewW >= 270;
  const tight = plain && viewW < 380;
  const viewH = Math.round(viewW * (plain ? (tight ? 0.86 : 0.8) : 0.86));
  const cx = viewW / 2;
  const cy = viewH / 2;
  const maxR = Math.min(viewW * (plain ? (tight ? 0.235 : 0.27) : 0.32), viewH * 0.36);

  const angleOf = (index: number) => (Math.PI * 2 * index) / count - Math.PI / 2;
  const at = (index: number, pct: number) => {
    const r = (Math.max(3, Math.min(100, pct)) / 100) * maxR;
    return { x: cx + r * Math.cos(angleOf(index)), y: cy + r * Math.sin(angleOf(index)) };
  };
  const ring = (pct: number) =>
    points
      .map((_, i) => {
        const { x, y } = at(i, pct);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  const shape = (pick: (p: RadarAxisPoint) => number | null | undefined) =>
    points
      .map((pt, i) => {
        const { x, y } = at(i, pick(pt) ?? 0);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const colorA = 'var(--color-signal)';
  const colorB = 'var(--color-rival)';

  return (
    <div className="flex flex-col items-center w-full">
      <div ref={wrapRef} className="w-full max-w-[520px] mx-auto">
        <svg
          viewBox={`0 0 ${viewW} ${viewH}`}
          className="block w-full h-auto select-none overflow-visible"
          role="img"
          aria-label={`Percentile radar for ${nameA}${nameB ? ` and ${nameB}` : ''}`}
        >
          {/* The rim, the spokes and the one reference mark: the median ring */}
          <polygon points={ring(100)} fill="none" stroke="var(--color-line)" strokeWidth={1} />
          {points.map((pt, i) => {
            const outer = at(i, 100);
            return (
              <line
                key={pt.id}
                x1={cx}
                y1={cy}
                x2={outer.x}
                y2={outer.y}
                stroke={active === i ? 'var(--color-line-hover)' : 'var(--color-line-soft)'}
                strokeWidth={1}
              />
            );
          })}
          <polygon points={ring(50)} fill="none" {...HALFWAY_STROKE} />

          {nameB && (
            <polygon
              points={shape((p) => p.pctB)}
              fill={colorB}
              fillOpacity={0.12}
              stroke={colorB}
              strokeWidth={1.5}
              strokeLinejoin="round"
            />
          )}
          <polygon
            points={shape((p) => p.pctA)}
            fill={colorA}
            fillOpacity={0.14}
            stroke={colorA}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />

          {points.map((pt, i) => {
            const angle = angleOf(i);
            const cos = Math.cos(angle);
            const sin = Math.sin(angle);
            const text = plain ? pt.label : pt.shortLabel;
            const lines = plain ? splitLabelLines(text) : [text];
            const labelR = maxR + 12;
            const lx = cx + labelR * cos;
            // Labels above and below the plot stand clear of it by their own height.
            const ly = cy + labelR * sin + sin * (lines.length > 1 ? 11 : 5);
            const anchor = cos > 0.25 ? 'start' : cos < -0.25 ? 'end' : 'middle';
            const posA = at(i, pt.pctA ?? 0);
            const on = active === i;
            const tip = [describe(pt.label, pt.valA, pt.pctA), nameB ? describe(nameB, pt.valB, pt.pctB) : null]
              .filter(Boolean)
              .join(' · ');
            return (
              <g
                key={pt.id}
                onMouseEnter={interactive ? () => setActive(i) : undefined}
                onMouseLeave={interactive ? () => setActive(null) : undefined}
              >
                {interactive && (
                  <>
                    <title>{tip}</title>
                    <circle cx={posA.x} cy={posA.y} r={14} fill="transparent" />
                    <circle cx={lx} cy={ly} r={20} fill="transparent" />
                  </>
                )}
                {(on || topAxes.has(i)) && pt.pctA !== null && (
                  <circle cx={posA.x} cy={posA.y} r={3} fill={colorA} stroke="var(--color-surface)" strokeWidth={1} />
                )}
                <text
                  x={lx}
                  y={ly}
                  textAnchor={anchor}
                  dominantBaseline="middle"
                  className={`pf-chart-text ${on ? 'pf-chart-text-on' : ''}`}
                >
                  {lines.length === 1 ? (
                    lines[0]
                  ) : (
                    <>
                      <tspan x={lx} dy="-0.6em">
                        {lines[0]}
                      </tspan>
                      <tspan x={lx} dy="1.2em">
                        {lines[1]}
                      </tspan>
                    </>
                  )}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* The numbers, for screen readers */}
      <ul className="sr-only">
        {points.map((pt) => (
          <li key={pt.id}>
            {describe(pt.label, pt.valA, pt.pctA)}
            {nameB ? `; ${describe(nameB, pt.valB, pt.pctB)}` : ''}
          </li>
        ))}
      </ul>

      {showLegend && nameB && (
        <div className="mt-3 flex items-center justify-center gap-4 text-meta text-ink-3">
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-3 h-0.5 bg-signal" />
            {nameA}
          </span>
          <span className="flex items-center gap-1.5">
            <span aria-hidden="true" className="inline-block w-3 h-0.5 bg-rival" />
            {nameB}
          </span>
        </div>
      )}
    </div>
  );
}
