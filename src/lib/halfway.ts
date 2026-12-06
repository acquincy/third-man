/**
 * The halfway line: SVG stroke for the median of the field. Matches the
 * `.halfway-line` border in index.css so every chart draws the same mark.
 */
export const HALFWAY_STROKE = {
  stroke: 'var(--color-halfway)',
  strokeWidth: 1,
  strokeDasharray: '3 3',
} as const;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}
