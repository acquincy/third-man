import { useEffect, useRef, useState } from 'react';
import { Check, Link2 } from 'lucide-react';
import { getClubLogoUrl } from '../lib/clubLogos';
import { loadCrestBounds, type CrestBounds } from '../lib/crestBounds';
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
  /** Off when the parent already moves the whole half (home slider). */
  animate?: boolean;
  className?: string;
}

/** Cut-out player standing on the bottom edge of its box. */
export function PosterCutout({ player, ink, from = 'left', animate = true, className = '' }: PosterCutoutProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [player.headshotUrl]);
  const enter = !animate ? '' : from === 'left' ? 'poster-in-left' : 'poster-in-right';

  if (player.headshotUrl && !failed) {
    return (
      <img
        key={player.id}
        src={player.headshotUrl}
        alt=""
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className={`pointer-events-none select-none object-contain object-bottom [filter:contrast(1.06)_saturate(1.08)_drop-shadow(0_8px_16px_rgba(0,0,0,0.38))] ${enter} ${className}`}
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

interface PosterCrestProps {
  squad: string;
  className?: string;
}

/**
 * The club crest in its own colours behind a cut-out; the player's head and
 * shoulders cover its lower half, so it reads as part of the poster.
 */
export function PosterCrest({ squad, className = '' }: PosterCrestProps) {
  const [failed, setFailed] = useState(false);
  const [bounds, setBounds] = useState<CrestBounds | null>(null);
  const url = getClubLogoUrl(squad);
  useEffect(() => {
    setFailed(false);
    setBounds(null);
    if (!url) return;
    let live = true;
    loadCrestBounds(url).then((b) => live && setBounds(b));
    return () => {
      live = false;
    };
  }, [url]);
  if (!url || failed) return null;

  // Zoom past each file's own transparent padding so every crest's visible
  // badge fills the same box, whatever margin its file was saved with.
  const k = bounds ? 1 / Math.max(bounds.w, bounds.h) : 1;
  const cx = bounds ? bounds.x + bounds.w / 2 : 0.5;
  const cy = bounds ? bounds.y + bounds.h / 2 : 0.5;
  return (
    <span aria-hidden="true" className={`pointer-events-none select-none block aspect-square ${className}`}>
      <img
        src={url}
        alt=""
        decoding="async"
        draggable={false}
        onError={() => setFailed(true)}
        className={`absolute max-w-none object-contain [filter:drop-shadow(0_6px_18px_rgba(0,0,0,0.35))] transition-opacity duration-200 ${
          bounds ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          width: `${k * 100}%`,
          height: `${k * 100}%`,
          left: `${(0.5 - cx * k) * 100}%`,
          top: `${(0.5 - cy * k) * 100}%`,
        }}
      />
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
      aria-label={label}
      title={copied ? 'Link copied' : label}
      className={`inline-flex items-center justify-center size-11 shrink-0 text-ink bg-surface hover:bg-raised border border-line-strong hover:border-line-hover rounded-lg transition-colors duration-150 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60 ${className}`}
    >
      {copied ? (
        <Check className="w-[18px] h-[18px] text-signal" strokeWidth={2} />
      ) : (
        <Link2 className="w-[18px] h-[18px]" strokeWidth={1.75} />
      )}
      <span aria-live="polite" className="sr-only">{copied ? 'Link copied' : ''}</span>
    </button>
  );
}
