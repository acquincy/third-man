import type { Player } from '../types/player';
import {
  bigChancesMissed,
  finishingStories,
  formStories,
  keeperStories,
  unluckyCreators,
  type Story,
  type StoryKind,
  type WindowForm,
} from './stats';

/**
 * What the home page makes of the dataset beyond the leaderboards: the story rail and the
 * in-form chart. Both read the big five only, so every claim is made in one pool.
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

/** What a player did in one form window. */
export interface FormWindowLine {
  matches: number;
  minutes: number;
  goals: number;
  assists: number;
  rating: number | null;
}

/** One row of the in-form chart. */
export interface FormLeader extends FormWindowLine {
  player: Player;
  /** Goals + assists per 90 in the window: the length of the bar. */
  per90: number;
  /** The window before, when the player played in it at all (the hover card shows it). */
  prev: FormWindowLine | null;
  /** Goals + assists per 90 in the window before; null under 180 minutes there (no marker). */
  prevPer90: number | null;
  /** per90 − prevPer90. */
  change: number | null;
  /** Which half of the rule put the player on the chart. */
  via: 'output' | 'jump';
}

export interface InFormBoardData {
  /** 'days30' when the data has 30-day windows; older data falls back to each player's last five. */
  window: 'days30' | 'last5';
  /** Players on hot form, the highest goals + assists per 90 first. */
  leaders: FormLeader[];
  /** Right-hand end of the shared bar scale, in goals + assists per 90. */
  scaleMax: number;
}

/** The numbers behind "on hot form"; the chart's "?" popover reads them, so the two cannot drift. */
export const HOT_FORM = {
  /** Games and minutes needed in the window before a per-90 figure means anything. */
  minMatches: 3,
  minMinutes: 270,
  /** Strong output: this many goals + assists, at this rate per 90 or better. */
  output: 5,
  outputPer90: 1.2,
  /** A clear jump: this many goals + assists at this rate, up this much per 90 on the window before. */
  jumpOutput: 4,
  jumpPer90: 1,
  jumpBy: 0.6,
  /** Minutes needed in the window before for its rate to be compared or drawn. */
  minPrevMinutes: 180,
  /** Last-five fallback: games, minutes and goals + assists in the run. */
  last5Matches: 4,
  last5Minutes: 270,
  last5Output: 4,
  /** Rows on the chart. */
  limit: 10,
} as const;

const per90Of = (goals: number, assists: number, minutes: number) => ((goals + assists) / minutes) * 90;

const byForm = (a: FormLeader, b: FormLeader) =>
  b.per90 - a.per90 ||
  b.goals + b.assists - (a.goals + a.assists) ||
  (b.rating ?? 0) - (a.rating ?? 0) ||
  a.player.name.localeCompare(b.player.name);

/** The bar scale ends on the next half above the longest bar or marker, and never under 1. */
function scaleFor(leaders: FormLeader[]): number {
  const top = Math.max(0, ...leaders.map((l) => Math.max(l.per90, l.prevPer90 ?? 0)));
  return Math.max(1, Math.ceil(top * 2) / 2);
}

/**
 * Whether a 30-day window is hot form, and why. One rule, two ways in:
 *
 * - Everyone needs 3 games and 270 minutes in the last 30 days, so the per-90 figure rests on
 *   three full games' worth of football.
 * - 'output': 5 or more goals + assists in the window, at 1.2 per 90 or better.
 * - 'jump': 4 or more goals + assists at 1.0 per 90 or better, and at least 0.6 per 90 more than
 *   in the 30 days before (which need 180 minutes to be compared).
 *
 * Returns null when the window is neither.
 */
export function hotFormVia(form: WindowForm | null, prev: WindowForm | null): FormLeader['via'] | null {
  if (!form || form.matches < HOT_FORM.minMatches || form.minutes < HOT_FORM.minMinutes) return null;
  const output = form.goals + form.assists;
  const per90 = per90Of(form.goals, form.assists, form.minutes);
  if (output >= HOT_FORM.output && per90 >= HOT_FORM.outputPer90) return 'output';
  if (!prev || prev.minutes < HOT_FORM.minPrevMinutes) return null;
  const gain = per90 - per90Of(prev.goals, prev.assists, prev.minutes);
  // A hair of slack so 1.6 − 1.0 counts as 0.6 despite floating point.
  return output >= HOT_FORM.jumpOutput && per90 >= HOT_FORM.jumpPer90 && gain >= HOT_FORM.jumpBy - 1e-9
    ? 'jump'
    : null;
}

/**
 * The home page's in-form chart: big five outfield players on hot form over the last 30 days of
 * club matches (the rule is hotFormVia), ranked by goals + assists per 90 in the window, the top
 * `limit` only. Each row carries the window before on the same measure, so the chart can show
 * where the player has come from. Data without 30-day windows falls back to inFormLeaders.
 */
export function inFormBoard(players: Player[], limit: number = HOT_FORM.limit): InFormBoardData {
  const outfield = big5(players).filter((p) => p.roleGroup !== 'GK');
  if (!outfield.some((p) => p.form30)) {
    const leaders = inFormLeaders(players, limit);
    return { window: 'last5', leaders, scaleMax: scaleFor(leaders) };
  }

  const leaders: FormLeader[] = [];
  for (const player of outfield) {
    const via = hotFormVia(player.form30, player.prev30);
    if (!via) continue;
    const f = player.form30!;
    const p = player.prev30 && player.prev30.matches > 0 ? player.prev30 : null;
    const per90 = per90Of(f.goals, f.assists, f.minutes);
    const prevPer90 = p && p.minutes >= HOT_FORM.minPrevMinutes ? per90Of(p.goals, p.assists, p.minutes) : null;
    leaders.push({
      player,
      matches: f.matches,
      minutes: f.minutes,
      goals: f.goals,
      assists: f.assists,
      rating: f.avgRating,
      per90,
      prev: p && { matches: p.matches, minutes: p.minutes, goals: p.goals, assists: p.assists, rating: p.avgRating },
      prevPer90,
      change: prevPer90 === null ? null : per90 - prevPer90,
      via,
    });
  }
  const top = leaders.sort(byForm).slice(0, limit);
  return { window: 'days30', leaders: top, scaleMax: scaleFor(top) };
}

/**
 * The fallback for data without 30-day windows: outfield players with 4 or more goals + assists
 * in their last five club games (four games and 270 minutes in the run, the latest of them
 * recent), ranked by goals + assists per 90. There is no earlier window to compare with.
 */
export function inFormLeaders(players: Player[], limit: number = HOT_FORM.limit): FormLeader[] {
  return withCurrentForm(big5(players))
    .filter(
      (p) =>
        p.roleGroup !== 'GK' &&
        p.form5 !== null &&
        p.form5.matches >= HOT_FORM.last5Matches &&
        p.form5.minutes >= HOT_FORM.last5Minutes &&
        p.form5.goals + p.form5.assists >= HOT_FORM.last5Output
    )
    .map((player): FormLeader => {
      const f = player.form5!;
      return {
        player,
        matches: f.matches,
        minutes: f.minutes,
        goals: f.goals,
        assists: f.assists,
        rating: f.avgRating,
        per90: per90Of(f.goals, f.assists, f.minutes),
        prev: null,
        prevPer90: null,
        change: null,
        via: 'output',
      };
    })
    .sort(byForm)
    .slice(0, limit);
}
