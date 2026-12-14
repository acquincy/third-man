import type {
  CompKey,
  FormLine,
  MatchLogEntry,
  MetricDef,
  PlayerCtx,
  PosGroup,
  PositionProfile,
  ShotEvent,
  StatLine,
  Tier,
  WindowForm,
} from '../lib/stats';

/** How a count is displayed. Judgements (percentiles, VS rounds) always use per 90. */
export type StatMode = 'total' | 'per90';

// ---- Data files (written by scripts/fotmob/build.mjs) -------------------------------------

/** One StatLine as stored: values in `statCols` order, `comp` taken from its key. */
export type PackedStatLine = Array<number | number[] | null>;

export interface CompMeta {
  id: number;
  name: string;
  short: string;
  country: string;
  kind: 'league' | 'ucl';
  tier: 'big5' | 'other' | null;
  seasonLabel: string;
  seasonId: string | number;
  seasonStart: string;
  /** Matches played per team in this competition. */
  teamMatches: Record<string, number>;
  /** Average possession share per team, 0..1. */
  teamPoss: Record<string, number>;
}

export interface TeamMeta {
  name: string;
  color: string | null;
  compIds: number[];
}

export interface PlayerIndexEntry {
  id: number;
  name: string;
  slug: string;
  birthDate: string | null;
  country: string | null;
  teamId: number | null;
  leagueId: number | null;
  pos: PositionProfile;
  headshot: boolean;
  injured: boolean;
  lines: Partial<Record<CompKey, PackedStatLine>>;
  allx: AllCompsExtras | null;
  form5: FormLine | null;
  /** Club matches in the 30 days before the build; missing in data built before it existed. */
  form30?: WindowForm | null;
  /** The 30 days before that, for spotting risers. */
  prev30?: WindowForm | null;
}

export interface IndexPayload {
  schema: number;
  season: string;
  generatedAt: string;
  source: string;
  statCols: Array<Exclude<keyof StatLine, 'comp'>>;
  comps: Record<string, CompMeta>;
  teams: Record<string, TeamMeta>;
  players: PlayerIndexEntry[];
}

interface PackedTable {
  cols: string[];
  rows: unknown[][];
}

/** players/{id}.json as stored. */
export interface PlayerDetailPayload {
  schema: number;
  id: number;
  name: string;
  height: number | null;
  foot: string | null;
  shirt: number | null;
  country: string | null;
  contractEnd: string | null;
  marketValue: { value: number; currency: string; date: string } | null;
  injury: { name: string; expectedReturn: string | null; updated: string | null } | null;
  matchLog: PackedTable;
  shots: PackedTable & { comp: CompKey | null };
  fotmobPercentiles: { comp: CompKey; items: Record<string, [number | null, number | null]> } | null;
}

/** A player's lazy detail, unpacked. */
export interface PlayerDetail extends Omit<PlayerDetailPayload, 'matchLog' | 'shots'> {
  matchLog: MatchLogEntry[];
  shots: ShotEvent[];
  shotsComp: CompKey | null;
}

// ---- App model ----------------------------------------------------------------------------

/** Extras for the all-competitions line, from the match log. */
export interface AllCompsExtras {
  /** Player-of-the-match awards. */
  potm: number;
  /** True when FotMob's log is capped and may miss early-season matches. */
  truncated: boolean;
  /** Matches per competition name. */
  byComp: Record<string, number>;
}

/** The kind of competition a set of numbers covers. */
export type ScopeKind = 'league' | 'ucl' | 'all';

/**
 * One player as the app shows them, in one competition: identity, plus the StatLine, club,
 * minutes bar and stats context of that competition. There is one default view per FotMob id
 * (their league, or the Champions League for players with no league line); the other
 * competitions are separate views of the same id (see viewIn in playerRepository).
 */
export interface Player {
  /** FotMob id as a string. */
  id: string;
  fotmobId: number;
  name: string;
  firstName: string;
  lastName: string;
  /** Three-letter country code. */
  nationCode: string;
  pos: PositionProfile;
  /** Primary position group (pos.primary). */
  roleGroup: PosGroup;
  /** Which competition this view's numbers come from. */
  comp: CompKey;
  /** "LaLiga", "Champions League", "All competitions". */
  compLabel: string;
  /** Every competition the player has numbers in: default first, all competitions last. */
  scopes: CompKey[];
  /** Club this view's minutes were played for, under the name the crests and colours know. */
  squad: string;
  teamId: number | null;
  /** The player's league: this view's for a league view, else their default league. */
  league: string;
  /** FotMob id of that league (42 for players with only Champions League minutes). */
  leagueId: number;
  leagueTier: 'big5' | 'other';
  age: number | null;
  minutes: number;
  matchesPlayed: number;
  /** Matches the club has played in this competition (0 for all competitions). */
  teamMatches: number;
  /** Minutes needed to enter a percentile pool (rises through the season). */
  minMinutes: number;
  /** False while the player is under the minutes bar: numbers are an early read. */
  qualified: boolean;
  /** This view's numbers. */
  line: StatLine;
  lines: Partial<Record<CompKey, StatLine>>;
  /** Extras for the all-competitions line; null when the player has none. */
  allx: AllCompsExtras | null;
  form5: FormLine | null;
  /** Club matches in the last 30 days (null when none, or in older data). */
  form30: WindowForm | null;
  /** The 30 days before that. */
  prev30: WindowForm | null;
  injured: boolean;
  headshotUrl: string | null;
  /** The same view as the stats core sees it. */
  ctx: PlayerCtx;
}

export interface MetricEvaluation {
  metric: MetricDef;
  /** Value as displayed in the chosen mode. */
  value: number | null;
  formattedValue: string;
  /** 0–99 against the player's peer pool, always on the per-90 / rate value. */
  percentile: number | null;
  peerMedian: number | null;
  peerCount: number;
  tier: Tier;
}

export interface PercentileProfile {
  player: Player;
  roleGroup: PosGroup;
  mode: StatMode;
  minMinutes: number;
  peerCount: number;
  /** "big-5 wingers", "Eredivisie strikers", "Champions League wingers". */
  peerLabel: string;
  meetsThreshold: boolean;
  evaluations: MetricEvaluation[];
  /** Role score: skill-averaged radar percentile, null on thin data. */
  averagePercentile: number | null;
}

export interface PlayerFilterOptions {
  roleGroup?: PosGroup | 'ALL';
  league?: string | 'ALL';
  squad?: string | 'ALL';
  searchQuery?: string;
  /**
   * Which numbers: league (default), the Champions League, all competitions, or 'other': what is
   * left of all competitions without the league and the Champions League (cups, Europa League).
   */
  scope?: ScopeKind | 'other';
  /**
   * With scope 'all': League + Champions League combined, which carries every stat, instead of
   * the all-competitions totals (goals, assists and ratings only).
   */
  detailed?: boolean;
}

export interface FilterMetadata {
  /** League filter options: the big five, the other leagues, then the Champions League. */
  leagues: string[];
  /** Clubs when no league is picked (the big five). */
  squads: string[];
  squadsByLeague: Record<string, string[]>;
  roleCounts: Record<PosGroup, number>;
  totalPlayers: number;
  seasonLabel: string;
  /** Big-5 league fixtures played so far, out of a full season. */
  seasonProgress: {
    matchesPlayed: number;
    matchesScheduled: number;
    pct: number;
  };
}
