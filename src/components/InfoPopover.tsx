import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon, HelpIcon } from './icons/ui';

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
      <div className="info-panel-head">
        <h3 className="section-title section-title-sm">{title}</h3>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={`Close: ${title}`}
          className="btn btn-ghost btn-icon btn-sm -mt-1 -mr-1.5"
        >
          <CloseIcon />
        </button>
      </div>
      <div className="info-panel-body">{children}</div>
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
        className={`btn btn-ghost info-trigger ${triggerLabel ? '' : 'btn-icon'}`}
      >
        {triggerLabel && <span>{triggerLabel}</span>}
        <HelpIcon />
      </button>

      {open && !mobile && (
        <div
          id={panelId}
          role="dialog"
          aria-label={title}
          className={`panel-raised info-panel absolute top-full mt-2 z-40 w-[min(22rem,calc(100vw-3rem))] ${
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
              className="panel-raised info-panel w-full max-w-[min(90vw,26rem)] max-h-[85dvh] overflow-y-auto"
            >
              {body}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
