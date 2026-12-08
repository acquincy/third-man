import type { CompKey, MatchLogEntry, ShotEvent, ShotOutcome, StatLine } from './types';

/**
 * Parsers from FotMob's raw player-page data (the `__NEXT_DATA__` player object) to the
 * stats-core shapes. Pure: the build script fetches, these functions only reshape.
 */

export interface RawStatItem {
  localizedTitleId?: string;
  title?: string;
  statValue?: string | number | null;
}

export interface RawStatsSection {
  items?: Array<{ title?: string; items?: RawStatItem[] }>;
}

export interface RawRecentMatch {
  id: number;
  teamId: number;
  opponentTeamName: string;
  isHomeTeam: boolean;
  matchDate?: { utcTime?: string };
  leagueId: number;
  leagueName: string;
  homeScore: number;
  awayScore: number;
  minutesPlayed?: number;
  goals?: number;
  assists?: number;
  yellowCards?: number;
  redCards?: number;
  ratingProps?: { rating?: string | number | null } | null;
  playerOfTheMatch?: boolean;
  onBench?: boolean;
  playedInMatch?: boolean;
  lineupPositionId?: number | null;
}

export interface RawShot {
  matchId: number;
  min?: number;
  x: number;
  y: number;
  expectedGoals?: number | null;
  expectedGoalsOnTarget?: number | null;
  situation?: string;
  eventType?: string;
  shotType?: string;
  isOwnGoal?: boolean;
  isBlocked?: boolean;
}

/** FotMob stat ids (localizedTitleId) → StatLine field. Ids keep FotMob's own spelling. */
const STAT_ID_TO_FIELD: Record<string, keyof StatLine> = {
  goals: 'goals',
  goals_subtitle: 'penGoals',
  expected_goals: 'xg',
  non_penalty_xg: 'npxg',
  expected_goals_on_target: 'xgot',
  shots: 'shots',
  ShotsOnTarget: 'sot',
  assists: 'assists',
  expected_assists: 'xa',
  successful_passes: 'passWon',
  successful_passes_accuracy: 'passPct',
  long_balls_accurate: 'longWon',
  long_ball_succeeeded_accuracy: 'longPct',
  line_breaking_passes: 'lbp',
  chances_created: 'chancesCreated',
  big_chance_created_team_title: 'bigChancesCreated',
  crosses_succeeeded: 'crossWon',
  crosses_succeeeded_accuracy: 'crossPct',
  dribbles_succeeded: 'dribblesWon',
  won_contest_subtitle: 'dribblePct',
  duel_won: 'duelsWon',
  duel_won_percent: 'duelPct',
  aerials_won: 'aerialsWon',
  aerials_won_percent: 'aerialPct',
  touches: 'touches',
  touches_opp_box: 'touchesOppBox',
  dispossessed: 'dispossessed',
  fouls_won: 'foulsWon',
  'matchstats.headers.tackles': 'tackles',
  interceptions: 'interceptions',
  blocked_shots: 'blocks',
  fouls: 'fouls',
  recoveries: 'recoveries',
  poss_won_att_3rd_team_title: 'possWonF3',
  dribbled_past: 'dribbledPast',
  clearances: 'clearances',
  clean_sheet_team_title: 'cleanSheets',
  goals_conceded_while_on_pitch: 'gcOnPitch',
  expected_goals_against_while_on_pitch: 'xgaOnPitch',
  yellow_cards: 'yellow',
  red_cards: 'red',
  saves: 'saves',
  save_percentage: 'savePct',
  goals_conceded: 'goalsConceded',
  goals_prevented: 'goalsPrevented',
  penalty_saves: 'penSaves',
  keeper_sweeper: 'sweeper',
  keeper_high_claim: 'highClaims',
};

/** Fields every StatLine starts with; nulls mean "not published", not zero. */
export function emptyStatLine(comp: CompKey): StatLine {
  return {
    comp,
    teamIds: [],
    minutes: 0,
    apps: 0,
    goals: 0,
    assists: 0,
    penGoals: null,
    penAtt: null,
    shots: null,
    sot: null,
    xg: null,
    npxg: null,
    xa: null,
    xgot: null,
    chancesCreated: null,
    bigChancesCreated: null,
    bigChancesMissed: null,
    touches: null,
    touchesOppBox: null,
    lbp: null,
    passWon: null,
    passPct: null,
    longWon: null,
    longPct: null,
    crossWon: null,
    crossPct: null,
    dribblesWon: null,
    dribblePct: null,
    dispossessed: null,
    foulsWon: null,
    tackles: null,
    interceptions: null,
    recoveries: null,
    clearances: null,
    blocks: null,
    possWonF3: null,
    dribbledPast: null,
    aerialsWon: null,
    aerialPct: null,
    duelsWon: null,
    duelPct: null,
    fouls: null,
    yellow: 0,
    red: 0,
    gcOnPitch: null,
    xgaOnPitch: null,
    saves: null,
    savePct: null,
    goalsConceded: null,
    goalsPrevented: null,
    highClaims: null,
    sweeper: null,
    penSaves: null,
    cleanSheets: null,
    rating: null,
  };
}

function toNumber(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Builds a league StatLine from a player page's season stats block and shot map.
 * Minutes and appearances are not in the block; they come from the league's mins_played feed.
 */
export function statLineFromPlayerPage(
  section: RawStatsSection | null | undefined,
  shotmap: RawShot[] | null | undefined,
  base: { comp: CompKey; minutes: number; apps: number; teamIds: number[]; rating?: number | null }
): StatLine {
  const line = emptyStatLine(base.comp);
  line.minutes = base.minutes;
  line.apps = base.apps;
  line.teamIds = [...base.teamIds];
  line.rating = base.rating ?? null;

  for (const group of section?.items ?? []) {
    for (const item of group.items ?? []) {
      const field = item.localizedTitleId ? STAT_ID_TO_FIELD[item.localizedTitleId] : undefined;
      if (!field) continue;
      const value = toNumber(item.statValue);
      if (value === null) continue;
      (line as unknown as Record<string, number | null>)[field] = value;
    }
  }

  // The block omits penalty goals when there are none.
  if (line.penGoals === null && section) line.penGoals = 0;

  if (shotmap) {
    const shots = shotmap.filter((s) => !s.isOwnGoal);
    line.penAtt = shots.filter((s) => s.situation === 'Penalty').length;
    if (line.npxg === null && line.xg !== null) {
      const penXg = shots
        .filter((s) => s.situation === 'Penalty')
        .reduce((sum, s) => sum + (s.expectedGoals ?? 0), 0);
      line.npxg = Math.max(0, line.xg - penXg);
    }
  }
  return line;
}

const OUTCOMES: Record<string, ShotOutcome> = {
  Goal: 'Goal',
  AttemptSaved: 'Saved',
  Miss: 'Miss',
  Post: 'Post',
};

export function shotsFromShotmap(shotmap: RawShot[] | null | undefined): ShotEvent[] {
  return (shotmap ?? [])
    .filter((s) => !s.isOwnGoal)
    .map((s) => ({
      matchId: s.matchId,
      min: s.min ?? 0,
      x: s.x,
      y: s.y,
      xg: s.expectedGoals ?? 0,
      xgot: s.expectedGoalsOnTarget ?? null,
      situation: s.situation ?? 'RegularPlay',
      outcome: s.isBlocked ? 'Blocked' : (OUTCOMES[s.eventType ?? ''] ?? 'Other'),
      isPen: s.situation === 'Penalty',
      bodyPart: s.shotType ?? 'Unknown',
    }));
}

export function matchLogFromRecent(recent: RawRecentMatch[] | null | undefined): MatchLogEntry[] {
  return (recent ?? []).map((m) => {
    const rating = toNumber(m.ratingProps?.rating ?? null);
    return {
      matchId: m.id,
      date: m.matchDate?.utcTime ?? '',
      compId: m.leagueId,
      compName: m.leagueName,
      teamId: m.teamId,
      opponent: m.opponentTeamName,
      home: m.isHomeTeam,
      homeScore: m.homeScore,
      awayScore: m.awayScore,
      minutes: m.minutesPlayed ?? 0,
      goals: m.goals ?? 0,
      assists: m.assists ?? 0,
      yellow: m.yellowCards ?? 0,
      red: m.redCards ?? 0,
      rating: rating !== null && rating > 0 ? rating : null,
      potm: Boolean(m.playerOfTheMatch),
      onBench: Boolean(m.onBench),
      played: m.playedInMatch ?? (m.minutesPlayed ?? 0) > 0,
      lineupPosId: m.lineupPositionId ?? null,
    };
  });
}
