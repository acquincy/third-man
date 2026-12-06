import {
  BRAND_LOGO_COLOR,
  THIRD_MAN_WORDMARK_GLYPHS,
  THREE_MEN_FILLS,
  THREE_MEN_PATHS,
  WORDMARK_SLANT,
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
      <g
        transform={`matrix(1 0 ${-WORDMARK_SLANT} 1 ${WORDMARK_SLANT * WORDMARK_VIEWBOX_HEIGHT} 0)`}
      >
        {THIRD_MAN_WORDMARK_GLYPHS.map((glyph, idx) => (
          <path
            key={idx}
            transform={`translate(${glyph.x}, 0)`}
            d={glyph.d}
            fill={glyph.accent ? BRAND_LOGO_COLOR : 'currentColor'}
          />
        ))}
      </g>
    </svg>
  );
}

export function BrandMark({
  onClick,
  showWordmark = true,
  wordmarkClassName = 'h-4 w-auto',
}: BrandMarkProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-2 text-left whitespace-nowrap shrink-0 min-h-[44px] min-w-[44px] justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/70 rounded-lg px-1 py-1 transition-colors duration-150"
      aria-label="Third Man, back to home"
    >
      <svg
        viewBox="1 1.5 21.5 20.5"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="size-8 sm:size-9 shrink-0"
        aria-hidden="true"
      >
        {THREE_MEN_PATHS.map((d, idx) => (
          <path key={idx} d={d} fill={THREE_MEN_FILLS[idx]} />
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
