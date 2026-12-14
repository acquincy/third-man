import { useMemo } from 'react';
import { formatShortClubName } from '../lib/clubs';
import { STORY_LABEL, STORY_STAT_CAPTION, type HomeStory } from '../lib/homeFeed';
import { getCompareSuggestions } from '../services/playerRepository';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import {
  BallIcon,
  CompareIcon,
  CrosshairIcon,
  FlameIcon,
  GloveIcon,
  SparkIcon,
  TargetIcon,
  TrendDownIcon,
  TrendUpIcon,
  WallIcon,
  type IconComponent,
} from './icons';
import { InfoPopover } from './InfoPopover';
import { PlayerAvatar } from './PlayerAvatar';

interface StoryRailProps {
  stories: HomeStory[];
  onOpenProfile: (player: Player) => void;
  /** One tap to a head-to-head; with no opponent the VS page opens with the slot empty. */
  onCompare: (player: Player, opponent?: Player) => void;
}

/** One glyph per kind of story, beside its label. */
const STORY_ICON: Record<HomeStory['story']['kind'], IconComponent> = {
  hotFinisher: FlameIcon,
  coldFinisher: BallIcon,
  unluckyCreator: SparkIcon,
  bigChancesMissed: TargetIcon,
  wall: WallIcon,
  sieve: GloveIcon,
  penaltyReliant: CrosshairIcon,
  formRiser: TrendUpIcon,
  formSlider: TrendDownIcon,
};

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
  const Icon = STORY_ICON[story.kind];
  // A figure that only repeats the big number is left out.
  const figures = story.receipts.filter((receipt) => receipt !== `${story.stat} ${caption}`);

  return (
    <li className="story-card panel">
      <p className="story-kind">
        <Icon size={14} />
        {STORY_LABEL[story.kind]}
      </p>

      <button
        type="button"
        onClick={() => onOpenProfile(player)}
        aria-label={`Open ${player.name}'s profile`}
        className="story-player"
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

      <p className="story-stat">
        <span className="story-stat-value">{story.stat}</span>
        <span className="story-stat-unit">{caption}</span>
      </p>

      {/* The figures the big number rests on */}
      <ul className="story-figures">
        {figures.map((receipt) => (
          <li key={receipt}>{receipt}</li>
        ))}
        <li className="story-sample">{story.sampleNote}</li>
      </ul>

      <button
        type="button"
        onClick={() => onCompare(player, opponent)}
        className="btn btn-secondary btn-sm w-full mt-auto"
      >
        <CompareIcon />
        <span className="truncate">{opponent ? `Compare with ${opponent.lastName}` : 'Compare'}</span>
      </button>
    </li>
  );
}

/** One card per standout: who, the one number, the figures behind it, and a head-to-head one tap away. */
export function StoryRail({ stories, onOpenProfile, onCompare }: StoryRailProps) {
  if (stories.length === 0) return null;
  return (
    <section aria-label="Stories" className="min-w-0">
      <div className="section-head">
        <div className="flex items-center gap-1.5 min-w-0">
          <h2 className="section-title flex items-center gap-2.5">
            <SparkIcon size={22} className="text-ink-3 shrink-0" />
            Stories
          </h2>
          <InfoPopover title="Stories" align="left">
            <p>
              Players whose numbers stand out this season: finishing above or below expected goals,
              assists owed, big chances missed, goalkeepers against expected, penalty share and recent
              form.
            </p>
            <p>Big-5 leagues, players over the minutes bar.</p>
          </InfoPopover>
        </div>
      </div>
      <ul className="story-rail">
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
