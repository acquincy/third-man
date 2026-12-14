import type { Skill } from '../../lib/stats';
import type { IconComponent } from './Icon';
import { BoltIcon } from './brand';
import {
  AerialIcon,
  BallIcon,
  BlockIcon,
  BootIcon,
  ClaimIcon,
  ClearanceIcon,
  CrosshairIcon,
  CupIcon,
  DribbleIcon,
  DuelIcon,
  FlameIcon,
  GloveIcon,
  GoalNetIcon,
  LayersIcon,
  MedalIcon,
  PassIcon,
  PenaltyIcon,
  PitchIcon,
  PressIcon,
  ProgressIcon,
  RedCardIcon,
  ShieldIcon,
  SparkIcon,
  StarIcon,
  TackleIcon,
  TargetIcon,
  TrophyIcon,
  WallIcon,
  WhistleIcon,
  YellowCardIcon,
} from './football';
import { CalendarIcon, ClockIcon, CloseIcon, LockIcon, ResetIcon } from './ui';

/** One glyph per skill a card is judged on (the Skill ids of lib/stats/catalog.ts). */
export const skillIcons: Record<Skill, IconComponent> = {
  scoring: BallIcon,
  chanceGetting: CrosshairIcon,
  shotQuality: TargetIcon,
  creation: SparkIcon,
  carrying: DribbleIcon,
  progression: ProgressIcon,
  security: LockIcon,
  pressing: PressIcon,
  ballWinning: TackleIcon,
  duels: DuelIcon,
  boxDefending: ShieldIcon,
  aerial: AerialIcon,
  containment: WallIcon,
  shotStopping: GloveIcon,
  claiming: ClaimIcon,
  sweeping: BoltIcon,
  distribution: PassIcon,
};

/** The families a stat can belong to, for headings, table groups and stat rows. */
export type StatFamily =
  | 'goals'
  | 'assists'
  | 'shots'
  | 'accuracy'
  | 'passing'
  | 'creation'
  | 'dribbling'
  | 'defending'
  | 'tackles'
  | 'duels'
  | 'pressing'
  | 'physical'
  | 'aerial'
  | 'goalkeeping'
  | 'minutes'
  | 'games'
  | 'rating'
  | 'form'
  | 'potm'
  | 'discipline'
  | 'yellow'
  | 'red'
  | 'blocks'
  | 'clearances'
  | 'conceded'
  | 'penalties';

export const statIcons: Record<StatFamily, IconComponent> = {
  goals: BallIcon,
  assists: BootIcon,
  shots: TargetIcon,
  accuracy: CrosshairIcon,
  passing: PassIcon,
  creation: SparkIcon,
  dribbling: DribbleIcon,
  defending: ShieldIcon,
  tackles: TackleIcon,
  duels: DuelIcon,
  pressing: PressIcon,
  physical: AerialIcon,
  aerial: AerialIcon,
  goalkeeping: GloveIcon,
  minutes: ClockIcon,
  games: CalendarIcon,
  rating: StarIcon,
  form: FlameIcon,
  potm: MedalIcon,
  discipline: WhistleIcon,
  yellow: YellowCardIcon,
  red: RedCardIcon,
  blocks: BlockIcon,
  clearances: ClearanceIcon,
  conceded: GoalNetIcon,
  penalties: PenaltyIcon,
};

/** The competition scopes of the competition dropdowns; anything else is a league. */
export const competitionIcons = {
  all: LayersIcon,
  combined: LayersIcon,
  league: TrophyIcon,
  ucl: StarIcon,
  cup: CupIcon,
} satisfies Record<string, IconComponent>;

/**
 * The icon beside each stat's name in a head-to-head, by metric id (and the ids of the
 * all-competitions rows). The VS page and the share poster both read it.
 */
export const rowIcons: Record<string, IconComponent> = {
  // Scoring
  goals: statIcons.goals,
  npg: statIcons.goals,
  goalContrib: statIcons.goals,
  npxg: statIcons.accuracy,
  finishing: statIcons.conceded,
  npxgPerShot: statIcons.accuracy,
  boxTouches: PitchIcon,
  bigChancesMissed: CloseIcon,
  // Shooting
  shots: statIcons.shots,
  sot: statIcons.shots,
  xg: statIcons.accuracy,
  conversion: statIcons.conceded,
  sotPct: statIcons.shots,
  finishingPerShot: statIcons.conceded,
  // Creating
  assists: statIcons.assists,
  xa: statIcons.assists,
  chancesCreated: statIcons.creation,
  bigChancesCreated: statIcons.creation,
  crossesWon: statIcons.passing,
  // On the ball
  dribbles: statIcons.dribbling,
  dribblePct: statIcons.dribbling,
  lbp: ProgressIcon,
  longBalls: statIcons.passing,
  passPct: statIcons.passing,
  longPct: statIcons.passing,
  dispPer100: LockIcon,
  // Defending
  tklIntPadj: statIcons.tackles,
  recoveriesPadj: ResetIcon,
  possWonF3: statIcons.pressing,
  duelPct: statIcons.duels,
  clearancesPadj: statIcons.clearances,
  blocksPadj: statIcons.blocks,
  aerialsWon: statIcons.aerial,
  aerialPct: statIcons.aerial,
  dribbledPast: WallIcon,
  // Discipline and rating
  fouls: statIcons.discipline,
  foulsWon: statIcons.discipline,
  yellow: statIcons.yellow,
  red: statIcons.red,
  rating: statIcons.rating,
  // Goalkeeping
  goalsPrevented: statIcons.goalkeeping,
  savePct: statIcons.goalkeeping,
  saves: statIcons.goalkeeping,
  goalsConceded: statIcons.conceded,
  cleanSheets: LockIcon,
  penSaves: statIcons.penalties,
  highClaims: ClaimIcon,
  sweeper: BoltIcon,
  gkLongPct: statIcons.passing,
  gkPassPct: statIcons.passing,
  // All competitions
  games: statIcons.games,
  minutes: statIcons.minutes,
  ga90: statIcons.goals,
  potm: statIcons.potm,
  'f-goals': statIcons.goals,
  'f-assists': statIcons.assists,
  'f-games': statIcons.games,
  'f-rating': statIcons.rating,
};
