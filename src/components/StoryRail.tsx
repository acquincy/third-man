import { formatShortClubName } from '../lib/clubs';
import { STORY_LABEL, type HomeStory } from '../lib/homeFeed';
import { npGoals, npShots, npxg } from '../lib/stats';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import {
  BallIcon,
  BootIcon,
  CalendarIcon,
  ClockIcon,
  CrosshairIcon,
  FlameIcon,
  GloveIcon,
  SparkIcon,
  StarIcon,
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
  /** No longer used: the cards carry no compare action. Still accepted so callers need not change. */
  onCompare?: (player: Player, opponent?: Player) => void;
}

type Kind = HomeStory['story']['kind'];

/** One glyph per kind of story, beside its label. */
const STORY_ICON: Record<Kind, IconComponent> = {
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

/** The colour of the label's glyph, where a colour says something; the rest stay ink. */
const STORY_TONE: Partial<Record<Kind, 'hot' | 'rise' | 'low'>> = {
  hotFinisher: 'hot',
  formRiser: 'rise',
  wall: 'rise',
  coldFinisher: 'low',
  bigChancesMissed: 'low',
  sieve: 'low',
  formSlider: 'low',
};

/** An icon and its number; `label` names the icon for screen readers and the tooltip. */
interface Figure {
  icon: IconComponent;
  label: string;
  value: string;
}

interface CardFigures {
  /** The one number the card leads with, and the short unit under it. */
  hero: string;
  unit: string;
  /** What the hero rests on: at most three. */
  figures: Figure[];
  /** How much football it rests on: minutes and games. */
  sample: Figure[];
}

/** A real minus sign, so signed figures line up in tabular numerals. */
const minus = (text: string) => text.replace(/^-/, '−');
const signed = (v: number, digits = 1) => minus(`${v > 0 ? '+' : ''}${v.toFixed(digits)}`);
const count = (v: number) => v.toLocaleString('en-US');

function fig(icon: IconComponent, label: string, value: number | null | undefined, digits = 0): Figure[] {
  if (value === null || value === undefined) return [];
  return [{ icon, label, value: digits > 0 ? value.toFixed(digits) : count(value) }];
}

/** The card's numbers, read from the same season line (or last-five run) the story was built on. */
function cardFigures({ story, player }: HomeStory): CardFigures {
  const line = player.ctx.line;
  const season: Figure[] = [...fig(ClockIcon, 'Minutes', line.minutes), ...fig(CalendarIcon, 'Appearances', line.apps)];
  const shooting: Figure[] = [
    ...fig(BallIcon, 'Non-penalty goals', npGoals(line)),
    ...fig(CrosshairIcon, 'Non-penalty expected goals (npxG)', npxg(line), 1),
    ...fig(TargetIcon, 'Non-penalty shots', npShots(line)),
  ];

  switch (story.kind) {
    case 'hotFinisher':
    case 'coldFinisher':
      return { hero: minus(story.stat), unit: 'goals vs npxG', figures: shooting, sample: season };
    case 'bigChancesMissed':
      return { hero: story.stat, unit: 'big chances', figures: shooting, sample: season };
    case 'unluckyCreator':
      return {
        hero: line.xa === null ? minus(story.stat) : signed(line.assists - line.xa),
        unit: 'assists vs xA',
        figures: [...fig(BootIcon, 'Assists', line.assists), ...fig(SparkIcon, 'Expected assists (xA)', line.xa, 1)],
        sample: season,
      };
    case 'wall':
    case 'sieve': {
      const faced = line.saves !== null && line.goalsConceded !== null ? line.saves + line.goalsConceded : null;
      return {
        hero: minus(story.stat),
        unit: 'goals prevented',
        figures: [
          ...fig(GloveIcon, 'Saves', line.saves),
          ...fig(BallIcon, 'Goals conceded', line.goalsConceded),
          ...fig(TargetIcon, 'Shots on target faced', faced),
        ],
        sample: season,
      };
    }
    case 'penaltyReliant':
      return {
        hero: story.stat,
        unit: 'from penalties',
        figures: [...fig(BallIcon, 'Goals', line.goals), ...fig(CrosshairIcon, 'Penalty goals', line.penGoals)],
        sample: season,
      };
    case 'formRiser':
    case 'formSlider': {
      const form = player.form5;
      const run = form ? `last ${form.matches}` : 'last 5';
      // A riser leads with a rating jump, or with goals and assists when that is the story.
      const output = story.stat.endsWith(' G+A');
      return {
        hero: output ? story.stat.slice(0, -' G+A'.length) : minus(story.stat),
        unit: output ? `G+A, ${run}` : `rating, ${run}`,
        figures: form
          ? [
              ...fig(BallIcon, `Goals, ${run}`, form.goals),
              ...fig(BootIcon, `Assists, ${run}`, form.assists),
              ...fig(StarIcon, `Average rating, ${run}`, form.avgRating, 2),
            ]
          : [],
        sample: form
          ? [...fig(ClockIcon, `Minutes, ${run}`, form.minutes), ...fig(CalendarIcon, `Games, ${run}`, form.matches)]
          : season,
      };
    }
  }
}

/** A row of icon + number pairs. The icon's name is its tooltip and what a screen reader says. */
function FigureRow({ items, className }: { items: Figure[]; className: string }) {
  return (
    <ul className={className}>
      {items.map(({ icon: FigureIcon, label, value }) => (
        <li key={label} className="story-figure" title={label}>
          <FigureIcon size={14} title={label} />
          <span>{value}</span>
        </li>
      ))}
    </ul>
  );
}

function StoryCard({ item, onOpenProfile }: { item: HomeStory; onOpenProfile: (player: Player) => void }) {
  const { story, player } = item;
  const Icon = STORY_ICON[story.kind];
  const { hero, unit, figures, sample } = cardFigures(item);

  return (
    // The whole card opens the profile for a pointer; the button inside is the keyboard and
    // screen-reader way in, and its click reaches this handler too.
    <li className="story-card panel" data-tone={STORY_TONE[story.kind]} onClick={() => onOpenProfile(player)}>
      <p className="section-kicker story-kind">
        <Icon size={14} />
        <span className="truncate">{STORY_LABEL[story.kind]}</span>
      </p>

      <button type="button" aria-label={`Open ${player.name}'s profile`} className="story-player">
        <PlayerAvatar player={player} size={40} />
        <span className="min-w-0">
          <span className="block text-body font-semibold text-ink truncate">{player.name}</span>
          <span className="flex items-center gap-1 text-meta text-ink-3 mt-0.5 min-w-0">
            <ClubBadge squad={player.squad} size={11} />
            <span className="truncate">{formatShortClubName(player.squad)}</span>
          </span>
        </span>
      </button>

      <p className="story-stat">
        <span className="story-stat-value">{hero}</span>
        <span className="story-stat-unit">{unit}</span>
      </p>

      {/* The figures the big number rests on, then the sample */}
      <div className="story-data">
        <FigureRow items={figures} className="story-figures" />
        <FigureRow items={sample} className="story-figures story-sample" />
      </div>
    </li>
  );
}

/** One card per standout: who, the one number, and the figures behind it. */
export function StoryRail({ stories, onOpenProfile }: StoryRailProps) {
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
            <p>Big-5 leagues, players over the minutes bar. Hover or long-press an icon for its name.</p>
          </InfoPopover>
        </div>
      </div>
      <ul className="story-rail">
        {stories.map((item) => (
          <StoryCard key={`${item.story.kind}:${item.player.id}`} item={item} onOpenProfile={onOpenProfile} />
        ))}
      </ul>
    </section>
  );
}
