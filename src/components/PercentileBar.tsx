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
 * Height, radius and colours come from the tokens in styles/profile.css.
 */
export function PercentileBar({ pct, tone = 'ink', className = '' }: PercentileBarProps) {
  const above = pct !== null && pct >= 50;
  return (
    <span className={`pf-pct ${tone === 'rival' ? 'pf-pct-rival' : ''} ${className}`}>
      <span className="pf-track">
        {pct !== null && (
          <span
            className={`pf-fill ${above ? 'pf-fill-above' : 'pf-fill-below'}`}
            style={{ width: `${above ? pct - 50 : 50 - pct}%` }}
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
