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
  /** Goals + assists gained on the window before; set for risers. */
  gain: number | null;
}

export interface InFormBoardData {
  /** 'days30' when the data has 30-day windows; older data falls back to each player's last five. */
  window: 'days30' | 'last5';
  /** The most goals and assists in the window. */
  hot: FormLeader[];
  /** Players producing clearly more than in the window before, who are not already in `hot`. */
  rising: FormLeader[];
}

const MIN_WINDOW_MINUTES = 180;
const MIN_RISE = 2;

const byOutput = (a: FormLeader, b: FormLeader) =>
  b.goals + b.assists - (a.goals + a.assists) || (b.rating ?? 0) - (a.rating ?? 0) || a.minutes - b.minutes;

/**
 * The home page's in-form board, big five outfield players only. With 30-day windows in the
 * data: the hottest players by goals and assists in the last 30 days (two games and 180 minutes
 * at least), then the risers, ranked by how many more goals and assists they have than in the
 * 30 days before (two more at least; they must have played in both windows).
 */
export function inFormBoard(players: Player[], hotLimit = 6, risingLimit = 4): InFormBoardData {
  const outfield = big5(players).filter((p) => p.roleGroup !== 'GK');
  if (!outfield.some((p) => p.form30)) {
    return { window: 'last5', hot: inFormLeaders(players, hotLimit), rising: [] };
  }

  const eligible = outfield.filter(
    (p) => p.form30 !== null && p.form30.matches >= 2 && p.form30.minutes >= MIN_WINDOW_MINUTES
  );
  const leaders = eligible.map((player): FormLeader => {
    const f = player.form30!;
    const prev = player.prev30;
    return {
      player,
      goals: f.goals,
      assists: f.assists,
      rating: f.avgRating,
      minutes: f.minutes,
      matches: f.matches,
      gain: prev && prev.minutes >= 90 ? f.goals + f.assists - (prev.goals + prev.assists) : null,
    };
  });

  const hot = leaders
    .filter((l) => l.goals + l.assists > 0)
    .sort(byOutput)
    .slice(0, hotLimit);
  const hotIds = new Set(hot.map((l) => l.player.id));
  const rising = leaders
    .filter((l) => !hotIds.has(l.player.id) && l.gain !== null && l.gain >= MIN_RISE)
    .sort((a, b) => (b.gain ?? 0) - (a.gain ?? 0) || byOutput(a, b))
    .slice(0, risingLimit);
  return { window: 'days30', hot, rising };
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
        gain: null,
      };
    })
    .filter((r) => r.goals + r.assists > 0)
    .sort(byOutput)
    .slice(0, limit);
}
