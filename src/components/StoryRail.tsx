import { useCallback, useEffect, useRef, useState } from 'react';
import { formatShortClubName } from '../lib/clubs';
import { STORY_LABEL, type HomeStory } from '../lib/homeFeed';
import { npGoals, npShots, npxg } from '../lib/stats';
import { cardFor } from '../services/playerRepository';
import type { Player } from '../types/player';
import { ClubBadge } from './ClubBadge';
import {
  BallIcon,
  BootIcon,
  CalendarIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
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
  skillIcons,
  type IconComponent,
} from './icons';
import { InfoPopover } from './InfoPopover';
import { PlayerCard } from './PlayerCard';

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

/** The hero with its leading + or − set apart, so the digits read as the number. */
function Hero({ value }: { value: string }) {
  const sign = value[0] === '+' || value[0] === '−' ? value[0] : '';
  return (
    <span className="fig-hero story-stat-value">
      {sign && <span className="fig-sign">{sign}</span>}
      {sign ? value.slice(1) : value}
    </span>
  );
}

function StoryCard({ item, onOpenProfile }: { item: HomeStory; onOpenProfile: (player: Player) => void }) {
  const { story, player } = item;
  const Icon = STORY_ICON[story.kind];
  const { hero, unit, figures, sample } = cardFigures(item);
  const card = cardFor(player);

  return (
    // The whole card opens the profile for a pointer; the season card is the button for the
    // keyboard and screen readers, and its click reaches this handler too.
    <li className="story-card panel" data-tone={STORY_TONE[story.kind]} onClick={() => onOpenProfile(player)}>
      <p className="section-kicker story-kind">
        <Icon size={14} />
        <span className="truncate">{STORY_LABEL[story.kind]}</span>
      </p>

      <div className="story-body">
        {/* The same season card the rest of the site shows, as a tile */}
        <button type="button" aria-label={`Open ${player.name}'s profile`} className="story-tile">
          <PlayerCard card={card} density="tile" />
        </button>

        <div className="story-side">
          <div className="min-w-0">
            <p className="text-body font-semibold text-ink truncate" title={player.name}>
              {player.name}
            </p>
            <p className="flex items-center gap-1 text-meta text-ink-3 mt-0.5 min-w-0">
              <ClubBadge squad={player.squad} size={11} />
              <span className="truncate">{formatShortClubName(player.squad)}</span>
            </p>
            {/* The card's signature skills; the ring marks the top 3% */}
            {card.signatures.length > 0 && (
              <ul className="story-badges" aria-label="Signature skills">
                {card.signatures.map((s) => {
                  const SkillIcon = skillIcons[s.skill];
                  const name = `${s.name}: ${s.pct}th percentile${s.plus ? ' (top 3%)' : ''}`;
                  return (
                    <li key={s.skill} title={name} className="story-badge" data-plus={s.plus || undefined}>
                      <SkillIcon size={13} title={name} strokeWidth={2.2} />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <p className="story-stat">
            <Hero value={hero} />
            <span className="fig-unit story-stat-unit">{unit}</span>
          </p>
        </div>
      </div>

      {/* The figures the big number rests on, then the sample */}
      <div className="story-data">
        <FigureRow items={figures} className="story-figures" />
        <FigureRow items={sample} className="story-figures story-sample" />
      </div>
    </li>
  );
}

/**
 * The rail's scroll state: whether there is more to the left and right, and a way to move by a
 * page. Only reads scroll position on scroll and resize; it never listens to the wheel, so a
 * vertical wheel keeps scrolling the page.
 */
function useRail(count: number) {
  const ref = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const max = el.scrollWidth - el.clientWidth;
    const start = el.scrollLeft <= 2;
    const end = el.scrollLeft >= max - 2;
    setEnds((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    measure();
    // No frame throttle: measure only sets state when an end is reached or left.
    el.addEventListener('scroll', measure, { passive: true });
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(el);
    return () => {
      el.removeEventListener('scroll', measure);
      observer?.disconnect();
    };
  }, [measure, count]);

  const page = (dir: -1 | 1) => {
    const el = ref.current;
    if (!el) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // A little under a full view, so the card that was peeking becomes the first one.
    el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: reduced ? 'auto' : 'smooth' });
  };

  return { ref, ends, page };
}

/** One card per standout: who, the one number, and the figures behind it. */
export function StoryRail({ stories, onOpenProfile }: StoryRailProps) {
  const { ref, ends, page } = useRail(stories.length);
  if (stories.length === 0) return null;
  const scrolls = !(ends.start && ends.end);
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
            <p>
              Big-5 leagues, players over the minutes bar. The round badges are the player's signature
              skills, as on the season card; a ring marks the top 3%. Hover or long-press an icon for
              its name.
            </p>
          </InfoPopover>
        </div>
        {/* Paging keys for a mouse; touch swipes the rail. aria-disabled keeps focus on the key
            when the rail reaches an end. */}
        {scrolls && (
          <div className="story-nav">
            <button
              type="button"
              className="btn btn-secondary btn-icon btn-sm"
              aria-label="Previous stories"
              aria-disabled={ends.start}
              onClick={() => !ends.start && page(-1)}
            >
              <ChevronLeftIcon />
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-icon btn-sm"
              aria-label="More stories"
              aria-disabled={ends.end}
              onClick={() => !ends.end && page(1)}
            >
              <ChevronRightIcon />
            </button>
          </div>
        )}
      </div>
      <ul ref={ref} className="story-rail" data-start={ends.start || undefined} data-end={ends.end || undefined}>
        {stories.map((item) => (
          <StoryCard key={`${item.story.kind}:${item.player.id}`} item={item} onOpenProfile={onOpenProfile} />
        ))}
      </ul>
    </section>
  );
}
