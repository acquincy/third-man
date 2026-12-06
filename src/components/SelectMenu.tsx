import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown } from 'lucide-react';

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

interface SelectMenuProps<T extends string> {
  value: T;
  options: SelectOption<T>[];
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
  align?: 'start' | 'end';
  /** 'title' renders the trigger as a heading that opens the menu. */
  variant?: 'field' | 'title';
}

interface MenuPosition {
  top: number;
  left: number;
  minWidth: number;
}

/**
 * Select-only listbox that keeps the popup inside the app's dark surface
 * language instead of falling back to the platform menu.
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
}: SelectMenuProps<T>) {
  const id = useId();
  const listboxId = `${id}-listbox`;
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(selectedIndex);
  const [position, setPosition] = useState<MenuPosition | null>(null);
  const selected = options[selectedIndex];

  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }

    const updatePosition = () => {
      const button = buttonRef.current;
      const list = listRef.current;
      if (!button || !list) return;

      const rect = button.getBoundingClientRect();
      const listWidth = Math.max(list.offsetWidth, rect.width);
      const listHeight = list.offsetHeight;
      const gap = 6;
      const margin = 8;
      const openUp =
        rect.bottom + gap + listHeight > window.innerHeight - margin &&
        rect.top - gap - listHeight > margin;
      const top = openUp ? rect.top - gap - listHeight : rect.bottom + gap;
      let left = align === 'end' ? rect.right - listWidth : rect.left;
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
  }, [open, align]);

  useEffect(() => {
    if (!open) return;
    setActiveIndex(selectedIndex);
    const frame = requestAnimationFrame(() => listRef.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [open, selectedIndex]);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!rootRef.current?.contains(target) && !listRef.current?.contains(target)) {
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

  const choose = (index: number) => {
    const option = options[index];
    if (!option) return;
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

  const handleListKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        setActiveIndex((index) => (index + 1) % options.length);
        break;
      case 'ArrowUp':
        event.preventDefault();
        setActiveIndex((index) => (index - 1 + options.length) % options.length);
        break;
      case 'Home':
        event.preventDefault();
        setActiveIndex(0);
        break;
      case 'End':
        event.preventDefault();
        setActiveIndex(options.length - 1);
        break;
      case 'Enter':
      case ' ':
        event.preventDefault();
        choose(activeIndex);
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
            ? 'group inline-flex max-w-[calc(100%+0.375rem)] items-center gap-1.5 min-h-11 -ml-1.5 px-1.5 rounded-lg text-title font-medium text-ink hover:bg-raised transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60'
            : `inline-flex w-full items-center justify-between gap-2 h-11 sm:h-9 pl-3 pr-2.5 bg-surface border rounded-lg text-xs font-medium text-ink transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${
                open ? 'border-line-strong' : 'border-line hover:border-line-hover'
              }`
        }
      >
        <span className={variant === 'title' ? 'min-w-0 truncate text-left' : 'min-w-0 truncate text-left'}>
          {selected?.label ?? ''}
        </span>
        <ChevronDown
          className={`${variant === 'title' ? 'w-5 h-5' : 'w-3.5 h-3.5'} shrink-0 text-ink-3 transition-transform duration-150 ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.5}
        />
      </button>

      {open &&
        typeof document !== 'undefined' &&
        createPortal(
          <ul
            ref={listRef}
            id={listboxId}
            role="listbox"
            aria-label={ariaLabel}
            tabIndex={-1}
            aria-activedescendant={`${listboxId}-option-${activeIndex}`}
            onKeyDown={handleListKeyDown}
            style={{
              top: position?.top ?? 0,
              left: position?.left ?? 0,
              minWidth: position?.minWidth,
              visibility: position ? 'visible' : 'hidden',
            }}
            className="fixed z-50 w-max max-w-[calc(100vw-1rem)] max-h-[min(20rem,calc(100vh-1rem))] overflow-y-auto overscroll-contain rounded-xl border border-line-strong bg-overlay p-1 shadow-[0_16px_40px_rgba(0,0,0,0.55)] focus:outline-none"
          >
            {options.map((option, index) => {
              const isSelected = option.value === value;
              const isActive = index === activeIndex;
              return (
                <li
                  key={option.value}
                  id={`${listboxId}-option-${index}`}
                  role="option"
                  aria-selected={isSelected}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => choose(index)}
                  className={`flex items-start justify-between gap-3 rounded-lg px-2.5 py-2 cursor-pointer select-none transition-colors ${
                    isActive ? 'bg-hover' : ''
                  }`}
                >
                  <span className="min-w-0">
                    <span
                      className={`block text-xs font-medium leading-snug ${
                        isSelected ? 'text-ink' : 'text-ink-2'
                      }`}
                    >
                      {option.label}
                    </span>
                    {option.description && (
                      <span className="block text-meta text-ink-4 leading-snug mt-0.5">
                        {option.description}
                      </span>
                    )}
                  </span>
                  {isSelected && (
                    <Check
                      className="w-3.5 h-3.5 text-ink shrink-0 mt-0.5"
                      strokeWidth={2}
                    />
                  )}
                </li>
              );
            })}
          </ul>,
          document.body
        )}
    </div>
  );
}
