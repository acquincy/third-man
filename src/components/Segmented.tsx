export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
  disabled?: boolean;
  /** Tooltip; say why when the option is disabled. */
  title?: string;
}

interface SegmentedProps<T extends string> {
  ariaLabel: string;
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
  /** Colour for the chosen option (a card's rarity colour, say); neutral when left out. */
  accent?: string;
}

/** A row of mutually exclusive choices. Scrolls sideways when it does not fit. */
export function Segmented<T extends string>({
  ariaLabel,
  options,
  value,
  onChange,
  className = '',
  accent,
}: SegmentedProps<T>) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex max-w-full items-center gap-1 p-1 bg-sunken border border-line rounded-lg h-11 sm:h-9 overflow-x-auto [scrollbar-width:none] ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            disabled={opt.disabled}
            title={opt.title}
            onClick={() => onChange(opt.value)}
            style={
              active && accent
                ? {
                    color: accent,
                    backgroundColor: `color-mix(in srgb, ${accent} 16%, transparent)`,
                    boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${accent} 45%, transparent)`,
                  }
                : undefined
            }
            className={`shrink-0 px-3 h-9 sm:h-7 text-xs font-medium rounded-md transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 disabled:opacity-40 disabled:cursor-not-allowed ${
              active
                ? 'bg-raised text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                : 'text-ink-3 hover:text-ink disabled:hover:text-ink-3'
            }`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
