import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Search } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
  /** Listed but not choosable; the description can say why. */
  disabled?: boolean;
  /** Drawn at the start of the row, and on the trigger while this option is chosen (20px box). */
  icon?: ReactNode;
}

interface SelectMenuProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  align?: 'start' | 'center' | 'end';
  /** 'title' renders the trigger as a heading that opens the menu. */
  variant?: 'field' | 'title';
  /** Puts a search box at the top of the menu, for long lists; this is its placeholder. */
  searchPlaceholder?: string;
}

/** Lower case without accents, so "atletico" finds "Atlético". */
function fold(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
}

/**
 * Select-only listbox in the app's one dropdown design (docs/dropdown-plan.md): a pill trigger
 * with the chosen option's icon, its label and a chevron, opening a panel of full-width rows
 * with an icon, the label and a check on the chosen row.
 *
 * The popup is portalled so it is never clipped by card overflow, and it flips
 * above the trigger when there is not enough room below.
 */
export function SelectMenu<T extends string>({
  value,
  options,
  onChange,
  ariaLabel,
  className = '',
  align = 'start',
  variant = 'field',
  searchPlaceholder,
}: SelectMenuProps<T>) {
  const searchable = searchPlaceholder !== undefined;
  const id = useId();
  const listboxId = `${id}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const [query, setQuery] = useState('');
  const selected = options[selectedIndex];
  /** Indexes of the options the search leaves, in order (all of them with no search). */
  const visible = options.flatMap((option, index) =>
    !query.trim() || fold(option.label).includes(fold(query.trim())) ? [index] : []
  );
  /** Rows keep an icon column when any option has an icon, so labels line up. */
  const hasIcons = options.some((option) => option.icon);

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    const updatePosition = () => {
      const button = buttonRef.current;
      const panel = panelRef.current;
      if (!button || !panel) return;

      const rect = button.getBoundingClientRect();
      const listWidth = Math.max(panel.offsetWidth, rect.width);
      const listHeight = panel.offsetHeight;
      const gap = 6;
      const margin = 8;
      const openUp =
        rect.bottom + gap + listHeight > window.innerHeight - margin &&
        rect.top - gap - listHeight > margin;
      const top = openUp ? rect.top - gap - listHeight : rect.bottom + gap;
      let left =
        align === 'end'
          ? rect.right - listWidth
          : align === 'center'
            ? rect.left + rect.width / 2 - listWidth / 2
            : rect.left;
      left = Math.max(margin, Math.min(left, window.innerWidth - listWidth - margin));

      setPosition({ top, left, minWidth: rect.width });
    };

    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, align, visible.length]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex);
    setQuery('');
    const frame = requestAnimationFrame(() => (searchable ? searchRef.current : listRef.current)?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, selectedIndex, searchable]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !panelRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', handlePointerDown);
    return () => document.removeEventListener('pointerdown', handlePointerDown);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    document
      .getElementById(`${listboxId}-option-${activeIndex}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [open, activeIndex, listboxId]);

  const close = (returnFocus = true) => {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  };

  /**
   * The next choosable shown option after option `from`, stepping by `step` and wrapping;
   * `from` itself if none is.
   */
  const nextEnabled = (from: number, step: 1 | -1) => {
    const n = visible.length;
    if (n === 0) return from;
    const at = visible.indexOf(from);
    const start = at === -1 ? (step === 1 ? -1 : n) : at;
    for (let i = 1; i <= n; i++) {
      const index = visible[(((start + step * i) % n) + n) % n];
      if (!options[index]?.disabled) return index;
    }
    return from;
  };

  const onSearch = (text: string) => {
    setQuery(text);
    const first = options.findIndex(
      (option) => !option.disabled && (!text.trim() || fold(option.label).includes(fold(text.trim())))
    );
    if (first !== -1) setActiveIndex(first);
  };

  const choose = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    close();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (
      event.key === 'ArrowDown' ||
      event.key === 'ArrowUp' ||
      event.key === 'Enter' ||
      event.key === ' '
    ) {
      event.preventDefault();
      setOpen(true);
    }
  };

  const handleListKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((index) => nextEnabled(index, 1));
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((index) => nextEnabled(index, -1));
        break;
      case 'Home':
        if (searchable) break; // moves the caret in the search box
        event.preventDefault();
        setActiveIndex(nextEnabled(-1, 1));
        break;
      case 'End':
        if (searchable) break;
        event.preventDefault();
        setActiveIndex(nextEnabled(-1, -1));
        break;
      case ' ':
        if (searchable) break; // a space in the search
        event.preventDefault();
        choose(activeIndex);
        break;
      case 'Enter':
        event.preventDefault();
        if (visible.includes(activeIndex)) choose(activeIndex);
        break;
      case 'Escape':
        event.preventDefault();
        close();
        break;
      case 'Tab':
        close(false);
        break;
      default:
        break;
    }
  };

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        ref={buttonRef}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        aria-label={ariaLabel}
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={handleTriggerKeyDown}
        className={
          variant === 'title'
            ? `group inline-flex max-w-[calc(100%+0.75rem)] items-center gap-2 min-h-11 -ml-3 pl-3 pr-2.5 rounded-full text-title font-medium text-ink transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                open ? 'bg-raised' : 'hover:bg-raised'
              }`
            : `inline-flex w-full items-center gap-2 h-11 sm:h-9 ${
                selected?.icon ? 'pl-2.5' : 'pl-4'
              } pr-3 rounded-full text-body font-semibold text-ink transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                open ? 'bg-hover' : 'bg-raised hover:bg-hover'
              }`
        }
      >
        {selected?.icon && (
          <span aria-hidden="true" className="grid place-items-center size-5 shrink-0 text-ink">
            {selected.icon}
          </span>
        )}
        <span className="flex-1 min-w-0 truncate text-left">{selected?.label ?? ''}</span>
        <ChevronDown
          aria-hidden="true"
          className={`${variant === 'title' ? 'w-5 h-5' : 'w-4 h-4'} shrink-0 text-ink-2 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            ref={panelRef}
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              minWidth: position?.minWidth,
              visibility: position ? 'visible' : 'hidden',
            }}
            className={`fixed z-50 flex flex-col ${
              searchable ? 'w-[min(18rem,calc(100vw-1rem))]' : 'w-max min-w-[12rem]'
            } max-w-[calc(100vw-1rem)] max-h-[min(22rem,calc(100vh-1rem))] overflow-hidden rounded-xl border border-line bg-raised shadow-[0_16px_40px_rgba(0,0,0,0.6)]`}
          >
            {searchable && (
              <div className="mx-2 mt-2 flex items-center gap-2.5 h-10 px-3.5 shrink-0 rounded-full bg-sunken border border-line focus-within:border-line-hover">
                <Search aria-hidden="true" className="w-4 h-4 text-ink-3 shrink-0" strokeWidth={1.75} />
                <input
                  ref={searchRef}
                  type="text"
                  value={query}
                  onChange={(e) => onSearch(e.target.value)}
                  onKeyDown={handleListKeyDown}
                  placeholder={searchPlaceholder}
                  aria-label={searchPlaceholder}
                  aria-controls={listboxId}
                  aria-activedescendant={
                    visible.includes(activeIndex) ? `${listboxId}-option-${activeIndex}` : undefined
                  }
                  autoComplete="off"
                  spellCheck={false}
                  className="w-full min-w-0 bg-transparent text-base sm:text-body text-ink placeholder-ink-4 focus:outline-none"
                />
              </div>
            )}
            <ul
              ref={listRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              tabIndex={-1}
              aria-activedescendant={searchable ? undefined : `${listboxId}-option-${activeIndex}`}
              onKeyDown={searchable ? undefined : handleListKeyDown}
              className="min-h-0 flex-1 overflow-y-auto overscroll-contain py-2 focus:outline-none"
            >
              {visible.length === 0 && (
                <li className="px-4 py-3 text-body text-ink-3 select-none">No matches</li>
              )}
              {visible.map((index) => {
                const option = options[index];
                const isSelected = option.value === value;
                const isActive = index === activeIndex;
                return (
                  <li
                    key={option.value}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={isSelected}
                    aria-disabled={option.disabled || undefined}
                    onMouseEnter={() => !option.disabled && setActiveIndex(index)}
                    onClick={() => choose(index)}
                    className={`flex items-center gap-4 min-h-11 sm:min-h-10 pl-4 pr-4 py-2 select-none transition-colors duration-100 ${
                      option.disabled ? 'cursor-not-allowed opacity-45' : 'cursor-pointer'
                    } ${isActive && !option.disabled ? 'bg-hover' : ''}`}
                  >
                    {hasIcons && (
                      <span aria-hidden="true" className="grid place-items-center size-5 shrink-0 text-ink">
                        {option.icon}
                      </span>
                    )}
                    <span className="flex-1 min-w-0">
                      <span className="block text-body leading-snug text-ink">{option.label}</span>
                      {option.description && (
                        <span className="block text-meta text-ink-4 leading-snug mt-0.5">
                          {option.description}
                        </span>
                      )}
                    </span>
                    <span aria-hidden="true" className="grid place-items-center size-5 shrink-0">
                      {isSelected && <Check className="w-5 h-5 text-ink" strokeWidth={2} />}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>,
          document.body
        )}
    </div>
  );
}
