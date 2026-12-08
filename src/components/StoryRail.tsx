import { useMemo } from 'react';
import { Scale } from 'lucide-react';
import { formatShortClubName } from '../lib/clubs';
import { STORY_LABEL, STORY_STAT_CAPTION, type HomeStory } from '../lib/homeFeed';
import { getCompareSuggestions } from '../services/playerRepository';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import { PlayerAvatar } from './PlayerAvatar';

interface StoryRailProps {
  stories: HomeStory[];
  onOpenProfile: (player: Player) => void;
  /** One tap to a head-to-head; with no opponent the VS page opens with the slot empty. */
  onCompare: (player: Player, opponent?: Player) => void;
}

function StoryCard({
  item,
  onOpenProfile,
  onCompare,
}: {
  item: HomeStory;
  onOpenProfile: (player: Player) => void;
  onCompare: (player: Player, opponent?: Player) => void;
}) {
  const { story, player } = item;
  // The closest profile in the same position: the comparison a fan would reach for.
  const opponent = useMemo(() => getCompareSuggestions(player)[0], [player]);
  // A form riser leads with a rating jump, or with goals and assists when that is the story.
  const caption =
    story.kind === 'formRiser' && !story.stat.endsWith('G+A')
      ? 'rating above season average, last five'
      : STORY_STAT_CAPTION[story.kind];

  return (
    <li className="snap-start shrink-0 w-[272px] sm:w-[292px] flex flex-col bg-surface border border-line rounded-2xl p-4">
      <p className="label-quiet text-ink-3">{STORY_LABEL[story.kind]}</p>

      <button
        type="button"
        onClick={() => onOpenProfile(player)}
        aria-label={`Open ${player.name}'s profile`}
        className="mt-3 flex items-center gap-2.5 min-w-0 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-signal/60"
      >
        <PlayerAvatar player={player} size={40} />
        <span className="min-w-0">
          <span className="block text-body font-semibold text-ink truncate">{player.name}</span>
          <span className="flex items-center gap-1 text-meta text-ink-4 mt-0.5 min-w-0">
            <ClubBadge squad={player.squad} size={11} />
            <span className="truncate">{formatShortClubName(player.squad)}</span>
          </span>
        </span>
      </button>

      <h3 className="mt-3 font-editorial text-title text-ink leading-[1.05]">{story.headline}</h3>

      <p className="mt-3 flex items-baseline gap-2 min-w-0">
        <span className="font-score text-figure text-ink leading-none whitespace-nowrap">{story.stat}</span>
        <span className="text-meta text-ink-3 leading-tight">{caption}</span>
      </p>

      {/* The receipts: the figures the claim rests on */}
      <ul className="mt-3 pt-3 border-t border-line-soft space-y-1 text-xs text-ink-2">
        {story.receipts.map((receipt) => (
          <li key={receipt}>{receipt}</li>
        ))}
      </ul>
      <p className="mt-2 text-meta text-ink-4">{story.sampleNote}</p>

      <button
        type="button"
        onClick={() => onCompare(player, opponent)}
        className="mt-auto pt-4 w-full focus:outline-none group"
      >
        <span className="flex items-center justify-center gap-1.5 h-11 sm:h-9 px-3 text-xs font-medium text-ink-2 bg-raised border border-line rounded-lg transition-colors duration-150 group-hover:text-ink group-hover:border-line-strong group-focus-visible:ring-2 group-focus-visible:ring-signal/60">
          <Scale className="w-3.5 h-3.5 shrink-0" strokeWidth={1.5} aria-hidden="true" />
          <span className="truncate">{opponent ? `Compare with ${opponent.lastName}` : 'Compare'}</span>
        </span>
      </button>
    </li>
  );
}

/**
 * Claims the numbers make on their own, one card each, with the figures behind them and a
 * head-to-head one tap away.
 */
export function StoryRail({ stories, onOpenProfile, onCompare }: StoryRailProps) {
  if (stories.length === 0) return null;
  return (
    <section aria-label="Stories in the numbers" className="space-y-3 min-w-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <h2 className="text-title font-medium text-ink">Stories in the numbers</h2>
        <p className="text-xs text-ink-4">Big-5 leagues, players over the minutes bar</p>
      </div>
      <ul className="flex gap-3 overflow-x-auto snap-x snap-mandatory scroll-px-4 -mx-4 px-4 pb-2 sm:mx-0 sm:px-0 sm:scroll-px-0 [scrollbar-width:thin]">
        {stories.map((item) => (
          <StoryCard
            key={`${item.story.kind}:${item.player.id}`}
            item={item}
            onOpenProfile={onOpenProfile}
            onCompare={onCompare}
          />
        ))}
      </ul>
    </section>
  );
}
