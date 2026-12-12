/**
 * Shared types for the stats core. Everything here is plain data so the same shapes can be
 * written by the FotMob build script and read by the app.
 */

/** Seven position groups, from FotMob's position keys (see positions.ts). FB includes wing-backs. */
export type PosGroup = 'GK' | 'CB' | 'FB' | 'CM' | 'AM' | 'W' | 'ST';

export const POS_GROUPS: readonly PosGroup[] = ['GK', 'CB', 'FB', 'CM', 'AM', 'W', 'ST'];

export interface PositionProfile {
  primary: PosGroup;
  /** Second group when it holds at least 25% of the player's listed appearances. */
  secondary: PosGroup | null;
  /** Share of listed appearances per group, 0..1, summing to 1. */
  shares: Partial<Record<PosGroup, number>>;
  /** FotMob's label for the main position, e.g. "Right Winger". */
  label: string;
  source: 'fotmob' | 'override' | 'fallback';
  /** Why an override applies, shown in a tooltip. */
  note?: string;
}

/**
 * A competition scope: one domestic league, the Champions League, or every competition.
 * 'combined' is the league and Champions League lines added together: the scored version of
 * all competitions that head-to-heads use (cups have no detailed stats).
 */
export type CompKey = `league:${number}` | 'ucl' | 'all' | 'combined';

/**
 * One player's numbers in one competition. Counts are season totals; percentages are 0..100.
 * `null` means FotMob does not publish that number for this competition, which is different
 * from a real zero.
 */
export interface StatLine {
  comp: CompKey;
  /** Clubs the minutes were played for, most minutes first. */
  teamIds: number[];
  minutes: number;
  apps: number;

  goals: number;
  assists: number;
  penGoals: number | null;
  /** Penalties taken, from the shot map. */
  penAtt: number | null;
  /** All shots including penalties (FotMob counts them). */
  shots: number | null;
  sot: number | null;
  /** Includes penalties. */
  xg: number | null;
  npxg: number | null;
  xa: number | null;
  xgot: number | null;
  chancesCreated: number | null;
  bigChancesCreated: number | null;
  bigChancesMissed: number | null;

  touches: number | null;
  touchesOppBox: number | null;
  lbp: number | null;
  passWon: number | null;
  passPct: number | null;
  longWon: number | null;
  longPct: number | null;
  crossWon: number | null;
  crossPct: number | null;
  dribblesWon: number | null;
  dribblePct: number | null;
  dispossessed: number | null;
  foulsWon: number | null;

  tackles: number | null;
  interceptions: number | null;
  recoveries: number | null;
  clearances: number | null;
  blocks: number | null;
  possWonF3: number | null;
  dribbledPast: number | null;
  aerialsWon: number | null;
  aerialPct: number | null;
  duelsWon: number | null;
  duelPct: number | null;
  fouls: number | null;
  yellow: number;
  red: number;
  gcOnPitch: number | null;
  xgaOnPitch: number | null;

  saves: number | null;
  savePct: number | null;
  goalsConceded: number | null;
  goalsPrevented: number | null;
  highClaims: number | null;
  sweeper: number | null;
  penSaves: number | null;
  cleanSheets: number | null;

  /** Average FotMob match rating. */
  rating: number | null;
}

export interface MatchLogEntry {
  matchId: number;
  /** ISO date-time (UTC). */
  date: string;
  compId: number;
  compName: string;
  teamId: number;
  opponent: string;
  home: boolean;
  homeScore: number;
  awayScore: number;
  minutes: number;
  goals: number;
  assists: number;
  yellow: number;
  red: number;
  /** null when unrated (FotMob sends "0"). */
  rating: number | null;
  potm: boolean;
  onBench: boolean;
  played: boolean;
  lineupPosId: number | null;
  /** True for a national-team match. Missing in data built before the flag existed. */
  intl?: boolean;
}

export type ShotOutcome = 'Goal' | 'Saved' | 'Miss' | 'Blocked' | 'Post' | 'Other';

export interface ShotEvent {
  matchId: number;
  min: number;
  x: number;
  y: number;
  xg: number;
  xgot: number | null;
  situation: string;
  outcome: ShotOutcome;
  isPen: boolean;
  bodyPart: string;
}

/** Season-wide league facts the stats need. */
export interface LeagueTier {
  id: number;
  tier: 'big5' | 'other';
}

/** One player as the scoring and ranking code sees them, in one competition scope. */
export interface PlayerCtx {
  id: string;
  name: string;
  shortName: string;
  pos: PositionProfile;
  /** League the line belongs to (null for UCL / all-comps lines). */
  leagueId: number | null;
  line: StatLine;
  /** Team possession share 0..1 (minutes-weighted across clubs), null if unknown. */
  poss: number | null;
  /** Minutes needed to enter a percentile pool, from minMinutesFor(). */
  minMinutes: number;
}

export interface FormLine {
  n: number;
  matches: number;
  minutes: number;
  goals: number;
  assists: number;
  /** null below 270 minutes. */
  gaPer90: number | null;
  avgRating: number | null;
  /** Last-n average rating minus the season average. */
  ratingDelta: number | null;
  lastMatchDate: string | null;
}
