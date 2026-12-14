import { useEffect, useId, useState } from 'react';
import { getClubColors } from '../lib/clubColors';
import { getClubLogoUrl } from '../lib/clubLogos';

interface ClubBadgeProps {
  squad: string;
  /**
   * Outer diameter in px. Use the scale below so crests are in proportion across the site:
   * `CREST.inline` beside text, `CREST.control` inside menus and buttons, `CREST.row` beside a bar.
   */
  size?: number;
  /** Draw the bare crest with no plate (the season card, which has its own surface). */
  bare?: boolean;
  className?: string;
}

/** The crest sizes the site uses. */
export const CREST = { inline: 22, control: 24, row: 30 } as const;

/** Share of the plate the crest fills. */
const FILL = 0.76;

const SHIELD_PATH = 'M10 1 18.5 3.6V11c0 5.4-3.7 9.7-8.5 12-4.8-2.3-8.5-6.6-8.5-12V3.6L10 1Z';

/**
 * A club's crest on a round light plate (so dark crests stay readable on the black page), the same wherever it appears: the crest when one was
 * scraped, otherwise a two-tone shield in the club's kit colours, both in the same footprint.
 */
export function ClubBadge({ squad, size = CREST.inline, bare = false, className = '' }: ClubBadgeProps) {
  const logoUrl = getClubLogoUrl(squad);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoUrl]);

  const inner = bare ? size : Math.round(size * FILL);
  const mark =
    logoUrl && !failed ? (
      <img
        src={logoUrl}
        alt=""
        width={inner}
        height={inner}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className="object-contain"
        style={{ width: inner, height: inner }}
      />
    ) : (
      <KitShield squad={squad} size={inner} />
    );

  if (bare) {
    return (
      <span aria-hidden="true" className={`inline-flex shrink-0 ${className}`}>
        {mark}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={`club-crest ${className}`} style={{ width: size, height: size }}>
      {mark}
    </span>
  );
}

function KitShield({ squad, size }: { squad: string; size: number }) {
  const clipId = useId();
  const { primary, secondary } = getClubColors(squad);

  return (
    <svg
      width={(size * 20) / 24}
      height={size}
      viewBox="0 0 20 24"
      aria-hidden="true"
      className="shrink-0"
    >
      <defs>
        <clipPath id={clipId}>
          <path d={SHIELD_PATH} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clipId})`}>
        <rect x="0" y="0" width="10" height="24" fill={primary} />
        <rect x="10" y="0" width="10" height="24" fill={secondary} />
      </g>
      <path
        d={SHIELD_PATH}
        fill="none"
        stroke="rgba(237,237,237,0.28)"
        strokeWidth="1"
        strokeLinejoin="round"
      />
    </svg>
  );
}
