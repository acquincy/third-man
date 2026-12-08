import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface InfoPopoverProps {
  /** Heading of the explanation, also the button's accessible name. */
  title: string;
  /** Visible text beside the "?" mark, when the trigger needs one ("Rank"). */
  triggerLabel?: string;
  children: ReactNode;
  /** Which edge of the trigger the desktop popover lines up with. */
  align?: 'left' | 'right';
  className?: string;
}

/**
 * A "?" that explains what is on screen: a popover beside the trigger from 640px up, a centred
 * modal below that. Closes on Escape, on a click outside and on its own close button.
 */
export function InfoPopover({ title, triggerLabel, children, align = 'right', className = '' }: InfoPopoverProps) {
  const [open, setOpen] = useState(false);
  const [mobile, setMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const panelId = useId();

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 639px)');
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (rootRef.current?.contains(target) || target.closest('[data-info-panel="true"]')) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const body = (
    <>
      <div className="flex items-start justify-between gap-3 mb-2.5">
        <h3 className="text-body font-semibold text-ink">{title}</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={`Close: ${title}`}
          className="w-11 h-11 sm:w-7 sm:h-7 -mt-2 -mr-2 sm:-mt-1 sm:-mr-1 rounded-lg border border-line-strong bg-surface hover:bg-hover text-ink-3 hover:text-ink inline-flex items-center justify-center transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
        >
          <X className="w-4 h-4 sm:w-3.5 sm:h-3.5" strokeWidth={1.75} />
        </button>
      </div>
      <div className="text-xs leading-relaxed text-ink-2 space-y-2">{children}</div>
    </>
  );

  return (
    <div ref={rootRef} className={`relative inline-flex ${className}`}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={title}
        className="group inline-flex items-center justify-center gap-1.5 min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 p-1 text-xs font-medium text-ink-3 hover:text-ink rounded-md transition-colors duration-150 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      >
        {triggerLabel && <span>{triggerLabel}</span>}
        <span
          aria-hidden="true"
          className="w-4 h-4 rounded-full bg-ink-4 group-hover:bg-ink text-sunken text-meta font-semibold inline-flex items-center justify-center leading-none transition-colors duration-150"
        >
          ?
        </span>
      </button>

      {open && !mobile && (
        <div
          id={panelId}
          role="dialog"
          aria-label={title}
          className={`absolute top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] rounded-2xl bg-overlay border border-line-strong p-5 shadow-pop text-left ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {body}
        </div>
      )}

      {open &&
        mobile &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-scrim/70"
            onClick={() => setOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-label={title}
          >
            <div
              id={panelId}
              data-info-panel="true"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-[90vw] rounded-2xl bg-overlay border border-line-strong p-5 shadow-pop text-left"
            >
              {body}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
