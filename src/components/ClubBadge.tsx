import { useEffect, useId, useState } from 'react';
import { getClubColors } from '../lib/clubColors';
import { getClubLogoUrl } from '../lib/clubLogos';

interface ClubBadgeProps {
  squad: string;
  /** Rendered height in px. Crests are square; the fallback shield is 5:6. */
  size?: number;
  className?: string;
}

const SHIELD_PATH = 'M10 1 18.5 3.6V11c0 5.4-3.7 9.7-8.5 12-4.8-2.3-8.5-6.6-8.5-12V3.6L10 1Z';

/**
 * The club's crest when one was scraped, otherwise a two-tone shield in the
 * club's kit colours.
 */
export function ClubBadge({ squad, size = 18, className = '' }: ClubBadgeProps) {
  const logoUrl = getClubLogoUrl(squad);
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [logoUrl]);

  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt=""
        aria-hidden="true"
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className={`shrink-0 object-contain ${className}`}
        style={{ width: size, height: size }}
      />
    );
  }

  return <KitShield squad={squad} size={size} className={className} />;
}

function KitShield({ squad, size, className }: Required<ClubBadgeProps>) {
  const clipId = useId();
  const { primary, secondary } = getClubColors(squad);

  return (
    <svg
      width={(size * 20) / 24}
      height={size}
      viewBox="0 0 20 24"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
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
