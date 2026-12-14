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
      className={`tabs segmented ${className}`}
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
                    // The same raised key as a neutral choice, tinted with the accent.
                    color: accent,
                    backgroundColor: `color-mix(in srgb, ${accent} 14%, var(--color-raised))`,
                    borderColor: `color-mix(in srgb, ${accent} 45%, transparent)`,
                    boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.08), inset 0 -1px 0 rgba(0, 0, 0, 0.35), 0 1px 0 #050505',
                  }
                : undefined
            }
            className={active ? 'tab tab-active' : 'tab'}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
