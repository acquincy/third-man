import {
  BRAND_LOGO_COLOR,
  THIRD_MAN_WORDMARK_GLYPHS,
  THREE_MEN_PATHS,
  WORDMARK_VIEWBOX_HEIGHT,
  WORDMARK_VIEWBOX_WIDTH,
} from '../lib/brandMark';

interface BrandMarkProps {
  onClick?: () => void;
  showWordmark?: boolean;
  wordmarkClassName?: string;
}

export function ThirdManWordmark({ className = '' }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${WORDMARK_VIEWBOX_WIDTH} ${WORDMARK_VIEWBOX_HEIGHT}`}
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      {THIRD_MAN_WORDMARK_GLYPHS.map((glyph, idx) => (
        <g key={idx} transform={`translate(${glyph.x}, 0)`}>
          <path d={glyph.d} fill="currentColor" />
        </g>
      ))}
    </svg>
  );
}

export function BrandMark({
  onClick,
  showWordmark = true,
  wordmarkClassName = 'h-[16px] w-[96px]',
}: BrandMarkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 min-h-[44px] min-w-[44px] justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/70 rounded-lg px-1 py-1 transition-colors duration-150"
      aria-label="Third Man — return to Index"
    >
      <svg
        width="24"
        height="24"
        viewBox="0 0 24 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="shrink-0 transition-transform duration-150 group-hover:scale-[1.04]"
        aria-hidden="true"
      >
        {THREE_MEN_PATHS.map((d, idx) => (
          <path key={idx} d={d} fill={BRAND_LOGO_COLOR} />
        ))}
      </svg>
      {showWordmark && (
        <ThirdManWordmark
          className={`${wordmarkClassName} shrink-0 text-ink group-hover:text-white transition-colors duration-150`}
        />
      )}
    </button>
  );
}
