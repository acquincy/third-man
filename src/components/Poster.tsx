import { useEffect, useRef, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import type { Player } from '../types/player';

/**
 * Pieces of the poster shared by the head-to-head hero, the profile hero and
 * the home teaser: the cut-out player, the counting scoreline and copy link.
 */

interface PosterCutoutProps {
  player: Pick<Player, 'id' | 'firstName' | 'lastName' | 'headshotUrl'>;
  /** Text colour that reads on the field, used for the initials fallback. */
  ink: string;
  /** Which side the player walks in from. */
  from?: 'left' | 'right';
  className?: string;
}

/** Cut-out player standing on the bottom edge of its box. */
export function PosterCutout({ player, ink, from = 'left', className = '' }: PosterCutoutProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player.headshotUrl]);
  const enter = from === 'left' ? 'poster-in-left' : 'poster-in-right';

  if (player.headshotUrl && !failed) {
    return (
      <img
        key={player.id}
        src={player.headshotUrl}
        alt=""
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className={`pointer-events-none select-none object-contain object-bottom ${enter} ${className}`}
      />
    );
  }
  const initials =
    ((player.firstName.trim()[0] ?? '') + (player.lastName.trim()[0] ?? '')).toUpperCase() || '?';
  return (
    <span
      key={player.id}
      aria-hidden="true"
      className={`pointer-events-none select-none flex items-end justify-center font-editorial leading-[0.8] opacity-30 ${enter} ${className}`}
      style={{ color: ink, fontSize: 'min(38vw, 220px)' }}
    >
      {initials}
    </span>
  );
}

/** Counts from the previous value to `value` over ~half a second. */
export function useCountUp(value: number, resetKey: string): number {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(0);

  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduce || typeof requestAnimationFrame === 'undefined') {
      setShown(value);
      return;
    }
    const from = fromRef.current;
    const start = performance.now();
    const duration = 550;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(from + (value - from) * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // A new matchup restarts the count from zero.
  }, [value, resetKey]);

  useEffect(() => {
    fromRef.current = 0;
  }, [resetKey]);

  return shown;
}

interface CopyLinkButtonProps {
  className?: string;
  label?: string;
}

/** Copies the current address, which always names the player or matchup on screen. */
export function CopyLinkButton({ className = '', label = 'Copy link' }: CopyLinkButtonProps) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this link', window.location.href);
    }
  };
  return (
    <button
      type="button"
      onClick={copy}
      className={`inline-flex items-center justify-center gap-2 h-11 px-4 text-body font-medium text-ink bg-surface hover:bg-raised border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${className}`}
    >
      {copied ? (
        <Check className="w-4 h-4" strokeWidth={1.75} />
      ) : (
        <Link2 className="w-4 h-4 text-ink-3" strokeWidth={1.75} />
      )}
      <span aria-live="polite">{copied ? 'Link copied' : label}</span>
    </button>
  );
}
