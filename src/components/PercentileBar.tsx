interface PercentileBarProps {
  /** 0–99 against the player's peers; null draws an empty track (a plain fact, or no data). */
  pct: number | null;
  /** Second side of a head-to-head. */
  tone?: 'ink' | 'rival';
  className?: string;
}

/**
 * A percentile as a bar growing from the dashed halfway line, which is the median player:
 * right of it is above, left is below. Above reads by weight (bright), below is dimmed.
 */
export function PercentileBar({ pct, tone = 'ink', className = '' }: PercentileBarProps) {
  const above = pct !== null && pct >= 50;
  const fill = tone === 'rival' ? (above ? 'bg-rival' : 'bg-rival/45') : above ? 'bg-ink' : 'bg-ink-4';
  return (
    <span className={`relative block h-2 sm:h-1.5 ${className}`}>
      <span className="absolute inset-0 rounded-full bg-raised overflow-hidden">
        {pct !== null && (
          <span
            className={`absolute inset-y-0 ${fill}`}
            style={above ? { left: '50%', width: `${pct - 50}%` } : { right: '50%', width: `${50 - pct}%` }}
          />
        )}
      </span>
      <span aria-hidden="true" className="halfway-line absolute left-1/2 -inset-y-1" />
    </span>
  );
}

export function ordinal(n: number): string {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}
