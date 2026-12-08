import type { Player } from '../types/player';
import {
  bigChancesMissed,
  finishingStories,
  formStories,
  keeperStories,
  unluckyCreators,
  type Story,
  type StoryKind,
} from './stats';

/**
 * What the home page makes of the dataset beyond the leaderboards: the story rail and the
 * in-form list. Both read the big five only, so every claim is made in one pool.
 */

export interface HomeStory {
  story: Story;
  player: Player;
}

/** The tag on a story card. */
export const STORY_LABEL: Record<StoryKind, string> = {
  hotFinisher: 'Running hot',
  coldFinisher: 'Running cold',
  unluckyCreator: 'Owed assists',
  bigChancesMissed: 'Big chances missed',
  wall: 'The wall',
  sieve: 'Leaking goals',
  penaltyReliant: 'Spot-kick reliant',
  formRiser: 'Form riser',
  formSlider: 'Gone quiet',
};

/** What the card's big number counts. */
export const STORY_STAT_CAPTION: Record<StoryKind, string> = {
  hotFinisher: 'goals above npxG',
  coldFinisher: 'goals below npxG',
  unluckyCreator: 'assists from expected assists',
  bigChancesMissed: 'big chances missed',
  wall: 'goals prevented',
  sieve: 'goals prevented',
  penaltyReliant: 'of goals from penalties',
  formRiser: 'in the last five',
  formSlider: 'rating against season average',
};

const DAY_MS = 86_400_000;
/** A last-five run counts as current when its latest game is within this of the newest in the data. */
const FORM_WINDOW_DAYS = 21;

/** Players whose last five games are recent, so nobody injured since October counts as in form. */
function withCurrentForm(players: Player[]): Player[] {
  let newest = 0;
  for (const p of players) {
    const t = p.form5?.lastMatchDate ? Date.parse(p.form5.lastMatchDate) : NaN;
    if (Number.isFinite(t) && t > newest) newest = t;
  }
  if (newest === 0) return [];
  return players.filter((p) => {
    const t = p.form5?.lastMatchDate ? Date.parse(p.form5.lastMatchDate) : NaN;
    return Number.isFinite(t) && newest - t <= FORM_WINDOW_DAYS * DAY_MS;
  });
}

const big5 = (players: Player[]) => players.filter((p) => p.leagueTier === 'big5');

/**
 * The story rail: the strongest story of each kind first, then the runners-up, one card per
 * player. `players` are default views.
 */
export function buildStoryRail(players: Player[]): HomeStory[] {
  const pool = big5(players);
  const byId = new Map(pool.map((p) => [p.id, p]));
  const ctxs = pool.map((p) => p.ctx);

  const { hot } = finishingStories(ctxs, 2);
  const creators = unluckyCreators(ctxs, 2);
  const missed = bigChancesMissed(ctxs, 2);
  const { wall, sieve } = keeperStories(ctxs, 1);
  const { risers } = formStories(
    withCurrentForm(pool).map((p) => ({ ...p.ctx, form: p.form5 })),
    2
  );

  const lanes: Story[][] = [hot, risers, creators, wall, missed, sieve];
  const out: HomeStory[] = [];
  const seen = new Set<string>();
  for (let round = 0; round < 2; round++) {
    for (const lane of lanes) {
      const story = lane[round];
      const player = story ? byId.get(story.playerId) : undefined;
      if (!story || !player || seen.has(player.id)) continue;
      seen.add(player.id);
      out.push({ story, player });
    }
  }
  return out;
}

export interface FormLeader {
  player: Player;
  goals: number;
  assists: number;
  rating: number | null;
  minutes: number;
  matches: number;
}

/**
 * Outfield players with the most goals and assists in their last five club games. Needs four
 * games and 270 minutes in the run; ties go to the higher average rating.
 */
export function inFormLeaders(players: Player[], limit = 6): FormLeader[] {
  return withCurrentForm(big5(players))
    .filter((p) => p.roleGroup !== 'GK' && p.form5 !== null && p.form5.matches >= 4 && p.form5.minutes >= 270)
    .map((player) => {
      const f = player.form5!;
      return {
        player,
        goals: f.goals,
        assists: f.assists,
        rating: f.avgRating,
        minutes: f.minutes,
        matches: f.matches,
      };
    })
    .filter((r) => r.goals + r.assists > 0)
    .sort(
      (a, b) =>
        b.goals + b.assists - (a.goals + a.assists) ||
        (b.rating ?? 0) - (a.rating ?? 0) ||
        a.minutes - b.minutes
    )
    .slice(0, limit);
}
