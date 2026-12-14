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
import { CalendarIcon, ClockIcon, LockIcon } from './ui';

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
