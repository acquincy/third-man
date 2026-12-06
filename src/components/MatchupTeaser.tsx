import { useCallback, useEffect, useRef, useState } from 'react';
import { formatShortClubName } from '../lib/csvAdapter';
import type { SuggestedMatchup } from '../lib/homeMatchups';
import { posterFields, posterSurname } from '../lib/poster';
import { ClubBadge } from './ClubBadge';
import { PosterCrest, PosterCutout } from './Poster';
import { VsEmblemIcon } from './VsEmblemIcon';

interface MatchupTeaserProps {
  matchups: SuggestedMatchup[];
  onOpen: (matchup: SuggestedMatchup) => void;
}

const SLIDE_MS = 5000;
const CLIP_A =
  '[clip-path:polygon(0_0,100%_0,calc(100%-40px)_100%,0_100%)] sm:[clip-path:polygon(0_0,100%_0,calc(100%-72px)_100%,0_100%)]';
const CLIP_B =
  '[clip-path:polygon(40px_0,100%_0,100%_100%,0_100%)] sm:[clip-path:polygon(72px_0,100%_0,100%_100%,0_100%)]';

type SlideMotion = 'in' | 'out' | 'still';

/**
 * One poster: two club colour fields, two cut-outs, the names on a black band.
 * Each player arrives from their own side of the poster.
 */
function Slide({ matchup, motion }: { matchup: SuggestedMatchup; motion: SlideMotion }) {
  const { playerA, playerB } = matchup;
  const [fieldA, fieldB] = posterFields(playerA.squad, playerB.squad);
  // Only the arriving pair moves: each half slides in from its own edge and
  // covers the outgoing pair, which stays still underneath.
  const left = motion === 'in' ? 'side-left-in' : '';
  const right = motion === 'in' ? 'side-right-in' : '';
  return (
    <span aria-hidden="true" className="absolute inset-0 block">
      <span
        className={`absolute inset-y-0 left-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] ${CLIP_A} ${left}`}
        style={{ backgroundColor: fieldA.fill }}
      >
        <PosterCrest
          squad={playerA.squad}
          className="absolute bottom-[16%] sm:bottom-[12%] left-[38%] sm:left-[34%] -translate-x-1/2 h-[80%] sm:h-[84%] w-auto"
        />
        <PosterCutout
          player={playerA}
          ink={fieldA.ink}
          from="left"
          animate={false}
          className="absolute bottom-[44px] sm:bottom-[56px] left-[38%] sm:left-[34%] -translate-x-1/2 h-[56%] sm:h-[62%] w-auto max-w-none"
        />
      </span>
      <span
        className={`absolute inset-y-0 right-0 w-[calc(50%+20px)] sm:w-[calc(50%+36px)] ${CLIP_B} ${right}`}
        style={{ backgroundColor: fieldB.fill }}
      >
        <PosterCrest
          squad={playerB.squad}
          className="absolute bottom-[16%] sm:bottom-[12%] left-[62%] sm:left-[66%] -translate-x-1/2 h-[80%] sm:h-[84%] w-auto"
        />
        <PosterCutout
          player={playerB}
          ink={fieldB.ink}
          from="right"
          animate={false}
          className="absolute bottom-[44px] sm:bottom-[56px] left-[62%] sm:left-[66%] -translate-x-1/2 h-[56%] sm:h-[62%] w-auto max-w-none"
        />
      </span>

      {/* The name band, in two unclipped pieces that overlap in the middle (no
          seam) and travel with their own player. */}
      <span className={`absolute bottom-0 left-0 w-[calc(50%+24px)] h-[64px] sm:h-[84px] bg-canvas ${left}`} />
      <span className={`absolute bottom-0 right-0 w-[calc(50%+24px)] h-[64px] sm:h-[84px] bg-canvas ${right}`} />
      <span
        className={`absolute bottom-0 left-0 w-[46%] pl-3 sm:pl-6 pb-2.5 sm:pb-4 ${left}`}
      >
        <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name leading-[0.9] text-white truncate">
          {posterSurname(playerA)}
        </span>
        <span className="mt-1.5 flex items-center gap-2 text-xs font-medium text-ink-2 min-w-0">
          <ClubBadge squad={playerA.squad} size={20} />
          <span className="truncate">{formatShortClubName(playerA.squad)}</span>
        </span>
      </span>
      <span
        className={`absolute bottom-0 right-0 w-[46%] pr-3 sm:pr-6 pb-2.5 sm:pb-4 text-right ${right}`}
      >
        <span className="block font-editorial text-title min-[430px]:text-figure sm:text-name leading-[0.9] text-white truncate">
          {posterSurname(playerB)}
        </span>
        <span className="mt-1.5 flex items-center justify-end gap-2 text-xs font-medium text-ink-2 min-w-0">
          <span className="truncate">{formatShortClubName(playerB.squad)}</span>
          <ClubBadge squad={playerB.squad} size={20} />
        </span>
      </span>
    </span>
  );
}

/**
 * Suggested matchups on the home page: the leading pair in each position,
 * one poster at a time. Every five seconds the next pair slides in, each
 * player from their own side, over the previous one; the VS mark in the middle
 * stays put and flares each time the pair changes.
 */
export function MatchupTeaser({ matchups, onOpen }: MatchupTeaserProps) {
  const count = matchups.length;
  const [index, setIndex] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [paused, setPaused] = useState(false);
  const indexRef = useRef(0);

  const goTo = useCallback(
    (next: number) => {
      if (count === 0) return;
      const target = ((next % count) + count) % count;
      if (target === indexRef.current) return;
      setLeaving(indexRef.current);
      indexRef.current = target;
      setIndex(target);
    },
    [count]
  );

  // New data can shorten the list; never point past the end of it.
  useEffect(() => {
    if (indexRef.current >= count) {
      indexRef.current = 0;
      setIndex(0);
      setLeaving(null);
    }
  }, [count]);

  useEffect(() => {
    if (paused || count < 2) return;
    const timer = window.setInterval(() => goTo(indexRef.current + 1), SLIDE_MS);
    return () => window.clearInterval(timer);
  }, [paused, count, goTo, index]);

  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), 600);
    return () => window.clearTimeout(timer);
  }, [leaving, index]);

  const current = matchups[Math.min(index, count - 1)];
  if (!current) return null;
  const previous = leaving !== null ? matchups[leaving] : null;

  return (
    <div className="relative">
    <div
      className="relative h-[230px] sm:h-[300px] overflow-hidden rounded-2xl border border-line bg-canvas"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <button
        type="button"
        onClick={() => onOpen(current)}
        aria-label={`${current.label}: ${current.playerA.name} or ${current.playerB.name}? See who wins`}
        className="group absolute inset-0 block w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-signal/70"
      >
        {previous && <Slide key={previous.id} matchup={previous} motion="out" />}
        <Slide key={current.id} matchup={current} motion={previous ? 'in' : 'still'} />

        {/* The VS mark sits on the seam and stays still while the players change */}
        <span className="absolute left-1/2 top-[calc(50%-32px)] sm:top-[calc(50%-42px)] -translate-x-1/2 -translate-y-1/2 flex items-center justify-center size-[88px] sm:size-[136px] rounded-full bg-canvas text-signal transition-transform duration-150 group-hover:scale-105">
          <VsEmblemIcon
            key={`vs-${current.id}`}
            width={88}
            height={51}
            className="vs-glow w-[58px] sm:w-[92px] h-auto"
          />
        </span>
      </button>
    </div>

      {/* Where we are in the five suggestions: under the poster on phones, inside it on larger screens */}
      {count > 1 && (
        <div
          role="tablist"
          aria-label="Suggested matchups"
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          className="mt-3 mx-auto w-fit sm:mt-0 sm:absolute sm:bottom-5 sm:left-1/2 sm:-translate-x-1/2 flex items-center gap-1 rounded-full border border-line-strong bg-raised px-2"
        >
          {matchups.map((m, i) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={i === index}
              aria-label={`${m.label}: ${posterSurname(m.playerA)} vs ${posterSurname(m.playerB)}`}
              title={`${posterSurname(m.playerA)} vs ${posterSurname(m.playerB)}`}
              onClick={() => goTo(i)}
              className="group/dot flex items-center justify-center min-w-6 px-1 h-9 focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/70 rounded-full"
            >
              <span
                className={`block h-2 rounded-full overflow-hidden transition-all duration-300 ${
                  i === index ? 'w-12 sm:w-16 bg-white/25' : 'w-2 bg-white/40 group-hover/dot:bg-white/80'
                }`}
              >
                {/* Fills over the five seconds this matchup stays up; restarts after a pause */}
                {i === index && !paused && (
                  <span
                    key={`fill-${index}`}
                    className="dot-fill block h-full w-full origin-left rounded-full bg-signal"
                    style={{ animationDuration: `${SLIDE_MS}ms` }}
                  />
                )}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
