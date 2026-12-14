import {
  attemptsFrom,
  finishingDelta,
  finishingPerShot,
  npGoals,
  npShots,
  npxg,
  per90,
  rateWithMin,
  shotConversion,
  shotsOnTargetPct,
} from './derived';
import { possessionFactor } from './possession';
import type { PosGroup, StatLine } from './types';

/**
 * The metric catalog: what each stat means, how it is computed per 90 or as a rate, and which
 * stats each position is judged on. Every judgement in the app (VS rounds, radars, headline
 * stats, percentiles) reads from here.
 */

/** The football skill a metric evidences. VS verdicts are phrased by skill, not by stat. */
export type Skill =
  | 'scoring'
  | 'chanceGetting'
  | 'shotQuality'
  | 'creation'
  | 'carrying'
  | 'progression'
  | 'security'
  | 'pressing'
  | 'ballWinning'
  | 'duels'
  | 'boxDefending'
  | 'aerial'
  | 'containment'
  | 'shotStopping'
  | 'claiming'
  | 'sweeping'
  | 'distribution';

export const SKILLS: Record<Skill, { name: string; verb: string }> = {
  scoring: { name: 'scoring', verb: 'scores more' },
  chanceGetting: { name: 'getting chances', verb: 'gets into better chances' },
  shotQuality: { name: 'shot selection', verb: 'picks better shots' },
  creation: { name: 'creating', verb: 'creates more' },
  carrying: { name: 'dribbling', verb: 'beats more players' },
  progression: { name: 'progression', verb: 'moves the ball forward better' },
  security: { name: 'ball security', verb: 'keeps the ball better' },
  pressing: { name: 'pressing', verb: 'wins it back higher up' },
  ballWinning: { name: 'ball-winning', verb: 'wins the ball more' },
  duels: { name: 'duels', verb: 'wins more duels' },
  boxDefending: { name: 'box defending', verb: 'defends the box better' },
  aerial: { name: 'aerial ability', verb: 'dominates in the air' },
  containment: { name: 'one-on-one defending', verb: 'is harder to get past' },
  shotStopping: { name: 'shot-stopping', verb: 'keeps more out' },
  claiming: { name: 'claiming crosses', verb: 'commands the box' },
  sweeping: { name: 'sweeping', verb: 'sweeps up behind better' },
  distribution: { name: 'distribution', verb: 'distributes better' },
};

export type MetricFormat = 'decimal2' | 'decimal1' | 'integer' | 'percent' | 'signed2';

export interface MetricContext {
  /** Team possession share 0..1, for possession-adjusted metrics. */
  poss: number | null;
}

export interface MetricDef {
  id: string;
  label: string;
  short: string;
  description: string;
  skill: Skill;
  /** count → shown per 90 or as a season total; rate → a ratio, same in both modes. */
  kind: 'count' | 'rate';
  lowerIsBetter?: boolean;
  possAdjusted?: boolean;
  /** Never decides a VS round (context and display stats). */
  displayOnly?: boolean;
  /** The per-90 (count) or rate (rate) value, or null when unavailable / too small a sample. */
  value(s: StatLine, ctx: MetricContext): number | null;
  /** Season total for the Totals display; only for counts. */
  total?(s: StatLine, ctx: MetricContext): number | null;
  format: MetricFormat;
  totalFormat?: MetricFormat;
}

const pAdj = (raw: number | null, ctx: MetricContext) =>
  raw === null ? null : raw * possessionFactor(ctx.poss);

function sumOrNull(...values: Array<number | null>): number | null {
  if (values.some((v) => v === null)) return null;
  return (values as number[]).reduce((a, b) => a + b, 0);
}

/** A per-90 count metric. */
function count(
  def: Omit<MetricDef, 'kind' | 'value' | 'total' | 'format' | 'totalFormat'> & {
    raw: (s: StatLine, ctx: MetricContext) => number | null;
    format?: MetricFormat;
    totalFormat?: MetricFormat;
  }
): MetricDef {
  const { raw, format = 'decimal2', totalFormat = 'integer', ...rest } = def;
  return {
    ...rest,
    kind: 'count',
    value: (s, ctx) => per90(raw(s, ctx), s.minutes),
    total: raw,
    format,
    totalFormat,
  };
}

const MIN_ATTEMPTS = {
  aerial: 15,
  duel: 30,
  dribble: 15,
  pass: 300,
  longBall: 50,
  /** Outfield players hit far fewer long balls than keepers. */
  longBallOutfield: 30,
  shotsForQuality: 10,
  shotsForAccuracy: 10,
  touchesForSecurity: 300,
  savesFaced: 30,
};

const METRICS: MetricDef[] = [
  // Scoring and shooting
  count({
    id: 'npg',
    label: 'Non-penalty goals',
    short: 'npG',
    description: 'Goals excluding penalties',
    skill: 'scoring',
    raw: (s) => npGoals(s),
  }),
  count({
    id: 'npxg',
    label: 'Non-penalty xG',
    short: 'npxG',
    description: 'Expected goals from open play and set pieces, excluding penalties',
    skill: 'chanceGetting',
    raw: (s) => npxg(s),
    totalFormat: 'decimal1',
  }),
  {
    id: 'npxgPerShot',
    label: 'npxG per shot',
    short: 'xG/Sh',
    description: 'Average quality of each non-penalty shot (minimum 10 shots)',
    skill: 'shotQuality',
    kind: 'rate',
    value: (s) => {
      const shots = npShots(s);
      const x = npxg(s);
      if (shots === null || x === null || shots < MIN_ATTEMPTS.shotsForQuality) return null;
      return x / shots;
    },
    format: 'decimal2',
  },
  count({
    id: 'boxTouches',
    label: 'Touches in opposition box',
    short: 'Box tch',
    description: 'Touches inside the opposition penalty area',
    skill: 'chanceGetting',
    raw: (s) => s.touchesOppBox,
  }),
  {
    id: 'finishing',
    label: 'Finishing (npG − npxG)',
    short: 'G−xG',
    description: 'Non-penalty goals minus non-penalty xG. Display only: it combines two rounds.',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => finishingDelta(s),
    format: 'signed2',
  },

  // Shooting accuracy: what happens to the shots a player takes, whatever their number.
  {
    id: 'conversion',
    label: 'Shot conversion',
    short: 'Conv',
    description: 'Non-penalty goals per non-penalty shot (minimum 10 shots)',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => shotConversion(s, MIN_ATTEMPTS.shotsForAccuracy),
    format: 'percent',
  },
  {
    id: 'sotPct',
    label: 'Shots on target %',
    short: 'SoT%',
    description: 'Share of shots that were on target, scored penalties left out (minimum 10 shots)',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => shotsOnTargetPct(s, MIN_ATTEMPTS.shotsForAccuracy),
    format: 'percent',
  },
  {
    id: 'finishingPerShot',
    label: 'Finishing per shot',
    short: 'G−xG/Sh',
    description:
      'Non-penalty goals minus non-penalty xG, per shot: conversion with the quality of the chances taken out (minimum 10 shots)',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => finishingPerShot(s, MIN_ATTEMPTS.shotsForAccuracy),
    format: 'signed2',
  },

  // Creation
  count({
    id: 'xa',
    label: 'Expected assists',
    short: 'xA',
    description: 'Expected goal value of the shots a player set up',
    skill: 'creation',
    raw: (s) => s.xa,
    totalFormat: 'decimal1',
  }),
  count({
    id: 'chancesCreated',
    label: 'Chances created',
    short: 'KP',
    description: 'Passes leading directly to a shot',
    skill: 'creation',
    raw: (s) => s.chancesCreated,
  }),
  count({
    id: 'bigChancesCreated',
    label: 'Big chances created',
    short: 'BCC',
    description: 'Passes that set up a clear scoring chance',
    skill: 'creation',
    raw: (s) => s.bigChancesCreated,
  }),
  count({
    id: 'crossesWon',
    label: 'Successful crosses',
    short: 'Crs',
    description: 'Crosses that found a teammate',
    skill: 'creation',
    raw: (s) => s.crossWon,
  }),

  // Carrying and progression
  count({
    id: 'dribbles',
    label: 'Successful dribbles',
    short: 'Drib',
    description: 'Take-ons completed past an opponent',
    skill: 'carrying',
    raw: (s) => s.dribblesWon,
  }),
  {
    id: 'dribblePct',
    label: 'Dribble success',
    short: 'Drib%',
    description: 'Share of take-ons completed (minimum 15 attempts)',
    skill: 'carrying',
    kind: 'rate',
    value: (s) => rateWithMin(s.dribblePct, attemptsFrom(s.dribblesWon, s.dribblePct), MIN_ATTEMPTS.dribble),
    format: 'percent',
  },
  count({
    id: 'lbp',
    label: 'Line-breaking passes',
    short: 'LBP',
    description: 'Passes that go through or around an opposition line',
    skill: 'progression',
    raw: (s) => s.lbp,
  }),
  count({
    id: 'longBalls',
    label: 'Accurate long balls',
    short: 'Long',
    description: 'Long passes that reached a teammate',
    skill: 'progression',
    raw: (s) => s.longWon,
  }),

  // Security
  {
    id: 'passPct',
    label: 'Pass accuracy',
    short: 'Pass%',
    description: 'Share of passes completed (minimum 300 attempts)',
    skill: 'security',
    kind: 'rate',
    value: (s) => rateWithMin(s.passPct, attemptsFrom(s.passWon, s.passPct), MIN_ATTEMPTS.pass),
    format: 'percent',
  },
  {
    id: 'longPct',
    label: 'Long-ball accuracy',
    short: 'Long%',
    description:
      'Share of long balls that reached a teammate (minimum 30 attempts, from players with 300 passes)',
    skill: 'security',
    kind: 'rate',
    displayOnly: true,
    // It refines pass accuracy and never stands in for it: without a pass sample, 30 clearances
    // down the line would be a player's whole passing record.
    value: (s) => {
      if (rateWithMin(s.passPct, attemptsFrom(s.passWon, s.passPct), MIN_ATTEMPTS.pass) === null) return null;
      return rateWithMin(s.longPct, attemptsFrom(s.longWon, s.longPct), MIN_ATTEMPTS.longBallOutfield);
    },
    format: 'percent',
  },
  {
    id: 'dispPer100',
    label: 'Dispossessed per 100 touches',
    short: 'Disp',
    description: 'Times losing the ball to a tackle, per 100 touches (minimum 300 touches)',
    skill: 'security',
    kind: 'rate',
    lowerIsBetter: true,
    value: (s) => {
      if (s.dispossessed === null || s.touches === null || s.touches < MIN_ATTEMPTS.touchesForSecurity) {
        return null;
      }
      return (s.dispossessed / s.touches) * 100;
    },
    format: 'decimal2',
  },

  // Defending
  count({
    id: 'possWonF3',
    label: 'Possession won in final third',
    short: 'F3 won',
    description: 'Times the ball was won back in the attacking third',
    skill: 'pressing',
    raw: (s) => s.possWonF3,
  }),
  count({
    id: 'tklIntPadj',
    label: 'Tackles + interceptions (PAdj)',
    short: 'Tkl+Int',
    description: 'Tackles and interceptions, adjusted for how much of the ball the team has',
    skill: 'ballWinning',
    possAdjusted: true,
    raw: (s, ctx) => pAdj(sumOrNull(s.tackles, s.interceptions), ctx),
  }),
  count({
    id: 'recoveriesPadj',
    label: 'Recoveries (PAdj)',
    short: 'Rec',
    description: 'Loose balls won back, adjusted for team possession',
    skill: 'ballWinning',
    possAdjusted: true,
    raw: (s, ctx) => pAdj(s.recoveries, ctx),
  }),
  {
    id: 'duelPct',
    label: 'Duels won',
    short: 'Duel%',
    description: 'Share of ground and aerial duels won (minimum 30 duels)',
    skill: 'duels',
    kind: 'rate',
    value: (s) => rateWithMin(s.duelPct, attemptsFrom(s.duelsWon, s.duelPct), MIN_ATTEMPTS.duel),
    format: 'percent',
  },
  count({
    id: 'clearancesPadj',
    label: 'Clearances (PAdj)',
    short: 'Clr',
    description: 'Balls cleared from danger, adjusted for team possession',
    skill: 'boxDefending',
    possAdjusted: true,
    raw: (s, ctx) => pAdj(s.clearances, ctx),
  }),
  count({
    id: 'blocksPadj',
    label: 'Shots blocked (PAdj)',
    short: 'Blk',
    description: 'Shots blocked, adjusted for team possession',
    skill: 'boxDefending',
    possAdjusted: true,
    raw: (s, ctx) => pAdj(s.blocks, ctx),
  }),
  count({
    id: 'aerialsWon',
    label: 'Aerial duels won',
    short: 'Aer',
    description: 'Headed duels won',
    skill: 'aerial',
    raw: (s) => s.aerialsWon,
  }),
  {
    id: 'aerialPct',
    label: 'Aerial win %',
    short: 'Aer%',
    description: 'Share of aerial duels won (minimum 15)',
    skill: 'aerial',
    kind: 'rate',
    value: (s) => rateWithMin(s.aerialPct, attemptsFrom(s.aerialsWon, s.aerialPct), MIN_ATTEMPTS.aerial),
    format: 'percent',
  },
  count({
    id: 'dribbledPast',
    label: 'Dribbled past',
    short: 'Beaten',
    description: 'Times an opponent dribbled past them (fewer is better)',
    skill: 'containment',
    lowerIsBetter: true,
    raw: (s) => s.dribbledPast,
  }),

  // Goalkeeping
  count({
    id: 'goalsPrevented',
    label: 'Goals prevented',
    short: 'GP',
    description: 'Expected goals on target faced minus goals conceded',
    skill: 'shotStopping',
    raw: (s) => s.goalsPrevented,
    format: 'signed2',
    totalFormat: 'signed2',
  }),
  {
    id: 'savePct',
    label: 'Save percentage',
    short: 'Save%',
    description: 'Share of shots on target saved (minimum 30 faced). Shown, not scored: goals prevented already judges this.',
    skill: 'shotStopping',
    kind: 'rate',
    displayOnly: true,
    value: (s) => {
      const faced = sumOrNull(s.saves, s.goalsConceded);
      return rateWithMin(s.savePct, faced, MIN_ATTEMPTS.savesFaced);
    },
    format: 'percent',
  },
  count({
    id: 'highClaims',
    label: 'High claims',
    short: 'Claims',
    description: 'Crosses and high balls caught',
    skill: 'claiming',
    raw: (s) => s.highClaims,
  }),
  count({
    id: 'sweeper',
    label: 'Sweeper actions',
    short: 'Sweep',
    description: 'Times off the line to clear or intercept',
    skill: 'sweeping',
    raw: (s) => s.sweeper,
  }),
  {
    id: 'gkLongPct',
    label: 'Long-ball accuracy',
    short: 'Long%',
    description: 'Share of long balls completed (minimum 50)',
    skill: 'distribution',
    kind: 'rate',
    value: (s) => rateWithMin(s.longPct, attemptsFrom(s.longWon, s.longPct), MIN_ATTEMPTS.longBall),
    format: 'percent',
  },
  {
    id: 'gkPassPct',
    label: 'Pass accuracy',
    short: 'Pass%',
    description: 'Share of passes completed (minimum 300)',
    skill: 'distribution',
    kind: 'rate',
    value: (s) => rateWithMin(s.passPct, attemptsFrom(s.passWon, s.passPct), MIN_ATTEMPTS.pass),
    format: 'percent',
  },

  // Display-only context: shown, never scored
  count({
    id: 'goals',
    label: 'Goals',
    short: 'Gls',
    description: 'All goals, penalties included',
    skill: 'scoring',
    displayOnly: true,
    raw: (s) => s.goals,
  }),
  count({
    id: 'assists',
    label: 'Assists',
    short: 'Ast',
    description: 'Passes leading directly to a goal',
    skill: 'creation',
    displayOnly: true,
    raw: (s) => s.assists,
  }),
  count({
    id: 'goalContrib',
    label: 'Goals + assists',
    short: 'G+A',
    description: 'Goals (incl. penalties) plus assists',
    skill: 'scoring',
    displayOnly: true,
    raw: (s) => s.goals + s.assists,
  }),
  count({
    id: 'bigChancesMissed',
    label: 'Big chances missed',
    short: 'BCM',
    description: 'Clear chances not converted',
    skill: 'scoring',
    displayOnly: true,
    lowerIsBetter: true,
    raw: (s) => s.bigChancesMissed,
  }),
  {
    id: 'rating',
    label: 'FotMob rating',
    short: 'Rating',
    description: 'Average FotMob match rating',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => s.rating,
    format: 'decimal2',
  },
];

export const METRICS_BY_ID: Record<string, MetricDef> = Object.fromEntries(METRICS.map((m) => [m.id, m]));
export const ALL_METRICS: readonly MetricDef[] = METRICS;

export function metric(id: string): MetricDef {
  const def = METRICS_BY_ID[id];
  if (!def) throw new Error(`Unknown metric "${id}"`);
  return def;
}

/** VS rounds per group: each is one judgement, none is a re-count of another. */
export const ROUNDS_BY_GROUP: Record<PosGroup, string[]> = {
  ST: ['npg', 'npxg', 'npxgPerShot', 'xa', 'dribbles', 'aerialsWon', 'possWonF3', 'dispPer100'],
  W: ['npg', 'npxg', 'xa', 'chancesCreated', 'dribbles', 'boxTouches', 'possWonF3', 'tklIntPadj'],
  AM: ['npg', 'npxg', 'xa', 'bigChancesCreated', 'lbp', 'dribbles', 'possWonF3', 'dispPer100'],
  CM: ['lbp', 'longBalls', 'xa', 'npxg', 'tklIntPadj', 'recoveriesPadj', 'duelPct', 'dribbles', 'dispPer100'],
  FB: ['xa', 'crossesWon', 'lbp', 'dribbles', 'tklIntPadj', 'dribbledPast', 'duelPct', 'recoveriesPadj'],
  CB: ['aerialPct', 'aerialsWon', 'tklIntPadj', 'dribbledPast', 'clearancesPadj', 'blocksPadj', 'lbp', 'longBalls', 'passPct'],
  GK: ['goalsPrevented', 'highClaims', 'sweeper', 'gkLongPct', 'gkPassPct'],
};

/** Common set for comparing players from different outfield groups. */
export const CROSS_GROUP_ROUNDS = ['npg', 'npxg', 'xa', 'lbp', 'dribbles', 'tklIntPadj', 'recoveriesPadj', 'dispPer100'];

export const RADAR_BY_GROUP: Record<PosGroup, string[]> = {
  ST: ['npg', 'npxg', 'npxgPerShot', 'boxTouches', 'xa', 'aerialPct', 'possWonF3'],
  W: ['npg', 'npxg', 'xa', 'dribbles', 'dribblePct', 'boxTouches', 'possWonF3', 'dispPer100'],
  AM: ['npg', 'npxg', 'xa', 'chancesCreated', 'lbp', 'dribbles', 'possWonF3'],
  CM: ['lbp', 'longBalls', 'passPct', 'xa', 'tklIntPadj', 'recoveriesPadj', 'duelPct', 'dribbles'],
  FB: ['xa', 'crossesWon', 'lbp', 'dribbles', 'tklIntPadj', 'dribbledPast', 'duelPct', 'boxTouches'],
  CB: ['aerialPct', 'tklIntPadj', 'dribbledPast', 'clearancesPadj', 'lbp', 'longBalls', 'passPct', 'npxg'],
  GK: ['goalsPrevented', 'savePct', 'highClaims', 'sweeper', 'gkLongPct', 'gkPassPct'],
};

export const HEADLINE_BY_GROUP: Record<PosGroup, string[]> = {
  ST: ['npg', 'npxg', 'finishing'],
  W: ['npg', 'xa', 'dribbles'],
  AM: ['xa', 'npxg', 'chancesCreated'],
  CM: ['lbp', 'tklIntPadj', 'xa'],
  FB: ['xa', 'tklIntPadj', 'lbp'],
  CB: ['aerialPct', 'tklIntPadj', 'lbp'],
  GK: ['goalsPrevented', 'savePct', 'highClaims'],
};

/**
 * The six stat slots on the face of a card, FC-style. Face stats are display only: they never
 * decide a VS round, a rarity or a story. Each slot averages its metrics' percentiles within each
 * skill first, then across skills (see faceStats in cards.ts).
 *
 * FotMob has no speed data, so the outfield's first slot is accuracy (ACC) rather than pace, and
 * the keeper's sixth is short passing (PAS) rather than positioning.
 *
 * ACC asks one question of every outfield player: when he shoots or passes, how often does the
 * ball go where it was meant to? It is two skills, each counted once:
 *   - shooting accuracy ('scoring'): shot conversion, shots on target % and finishing per shot
 *     (goals minus xG, per shot), all without penalties and from 10 shots up;
 *   - passing accuracy ('security'): pass completion (300 passes up) and, for those players,
 *     long-ball completion (30 long balls up).
 * Every part is a rate, so volume never enters: SHO and PAS already reward how much a player
 * shoots and creates. A centre-back with too few shots is read on his passing alone, a striker
 * with too few passes on his shooting alone.
 */
export interface FaceSlot {
  id: string;
  /** Three letters, as printed on the card. */
  label: string;
  /** What the slot measures, in words. */
  name: string;
  metrics: readonly string[];
}

export const FACE_SLOTS_OUTFIELD: readonly FaceSlot[] = [
  {
    id: 'acc',
    label: 'ACC',
    name: 'Accuracy',
    metrics: ['conversion', 'sotPct', 'finishingPerShot', 'passPct', 'longPct'],
  },
  { id: 'sho', label: 'SHO', name: 'Shooting', metrics: ['npg', 'npxg', 'boxTouches', 'npxgPerShot'] },
  {
    id: 'pas',
    label: 'PAS',
    name: 'Passing',
    metrics: ['xa', 'chancesCreated', 'bigChancesCreated', 'crossesWon', 'lbp', 'longBalls', 'passPct'],
  },
  { id: 'dri', label: 'DRI', name: 'Dribbling', metrics: ['dribbles', 'dribblePct', 'dispPer100'] },
  {
    id: 'def',
    label: 'DEF',
    name: 'Defending',
    metrics: ['tklIntPadj', 'recoveriesPadj', 'dribbledPast', 'clearancesPadj', 'blocksPadj'],
  },
  { id: 'phy', label: 'PHY', name: 'Physical', metrics: ['duelPct', 'aerialsWon', 'aerialPct'] },
];

export const FACE_SLOTS_GK: readonly FaceSlot[] = [
  { id: 'div', label: 'DIV', name: 'Shot-stopping', metrics: ['goalsPrevented'] },
  { id: 'han', label: 'HAN', name: 'Claiming', metrics: ['highClaims'] },
  { id: 'kic', label: 'KIC', name: 'Long distribution', metrics: ['gkLongPct'] },
  { id: 'ref', label: 'REF', name: 'Save rate', metrics: ['savePct'] },
  { id: 'spd', label: 'SPD', name: 'Sweeping', metrics: ['sweeper'] },
  { id: 'gkpas', label: 'PAS', name: 'Short distribution', metrics: ['gkPassPct'] },
];

export function faceSlotsFor(group: PosGroup): readonly FaceSlot[] {
  return group === 'GK' ? FACE_SLOTS_GK : FACE_SLOTS_OUTFIELD;
}

/** Every metric a pool must rank so percentiles exist wherever the app shows one. */
export const RANKED_METRIC_IDS: readonly string[] = [
  ...new Set([
    ...Object.values(ROUNDS_BY_GROUP).flat(),
    ...Object.values(RADAR_BY_GROUP).flat(),
    ...Object.values(HEADLINE_BY_GROUP).flat(),
    ...CROSS_GROUP_ROUNDS,
    ...FACE_SLOTS_OUTFIELD.flatMap((s) => s.metrics),
    ...FACE_SLOTS_GK.flatMap((s) => s.metrics),
  ]),
];

export function formatValue(value: number | null, format: MetricFormat): string {
  if (value === null || !Number.isFinite(value)) return '—';
  switch (format) {
    case 'integer':
      return Math.round(value).toLocaleString('en-US');
    case 'decimal1':
      return value.toFixed(1);
    case 'percent':
      return `${value.toFixed(1)}%`;
    case 'signed2':
      return `${value > 0 ? '+' : ''}${value.toFixed(2)}`;
    case 'decimal2':
    default:
      return value.toFixed(2);
  }
}
