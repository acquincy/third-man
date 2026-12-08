import type { Player, StatMode } from '../types/player';
import {
  METRICS_BY_ID,
  formatValue,
  npGoals,
  npShots,
  per90,
  type MetricDef,
  type MetricFormat,
  type PosGroup,
  type Skill,
  type StatLine,
} from './stats';

/**
 * How the app displays the stats core's metrics: which value a mode shows, how it is
 * formatted, and how metrics are grouped on the profile and VS pages. Judgements (percentiles,
 * VS rounds) never come from here; they are always the catalog's per-90 / rate values.
 */

/** A plain fact: shown on the profile, never ranked and never scored. */
function fact(
  id: string,
  label: string,
  short: string,
  description: string,
  raw: (s: StatLine) => number | null,
  totalFormat: MetricFormat = 'integer'
): MetricDef {
  return {
    id,
    label,
    short,
    description,
    skill: 'scoring',
    kind: 'count',
    displayOnly: true,
    value: (s) => per90(raw(s), s.minutes),
    total: (s) => raw(s),
    format: 'decimal2',
    totalFormat,
  };
}

const FACTS: MetricDef[] = [
  fact('shots', 'Shots', 'Sh', 'All shots, including penalties', (s) => s.shots),
  fact('sot', 'Shots on target', 'SoT', 'Shots on target, including penalties', (s) => s.sot),
  fact('xg', 'Expected goals (xG)', 'xG', 'Expected goals, including penalties', (s) => s.xg, 'decimal1'),
  {
    id: 'conversion',
    label: 'Shot conversion',
    short: 'Conv',
    description: 'Non-penalty goals per non-penalty shot (minimum 10 shots)',
    skill: 'scoring',
    kind: 'rate',
    displayOnly: true,
    value: (s) => {
      const goals = npGoals(s);
      const shots = npShots(s);
      if (goals === null || shots === null || shots < 10) return null;
      return (goals / shots) * 100;
    },
    format: 'percent',
  },
  fact('fouls', 'Fouls committed', 'Fls', 'Fouls committed', (s) => s.fouls),
  fact('foulsWon', 'Fouls won', 'Fld', 'Fouls drawn from opponents', (s) => s.foulsWon),
  fact('yellow', 'Yellow cards', 'YC', 'Yellow cards', (s) => s.yellow),
  fact('red', 'Red cards', 'RC', 'Red cards', (s) => s.red),
  fact('saves', 'Saves', 'Sv', 'Shots saved', (s) => s.saves),
  fact('goalsConceded', 'Goals conceded', 'GA', 'Goals conceded while in goal', (s) => s.goalsConceded),
  fact('cleanSheets', 'Clean sheets', 'CS', 'Matches without conceding', (s) => s.cleanSheets),
  fact('penSaves', 'Penalty saves', 'PSv', 'Penalties saved', (s) => s.penSaves),
];

const FACT_IDS = new Set(FACTS.map((m) => m.id));

/** The catalog plus the plain facts, for display lookups. */
export const DISPLAY_METRICS: Record<string, MetricDef> = {
  ...Object.fromEntries(FACTS.map((m) => [m.id, m])),
  ...METRICS_BY_ID,
};

/** True for a plain fact: no percentile, neutral bar. */
export function isFact(def: MetricDef): boolean {
  return FACT_IDS.has(def.id);
}

/** A metric's value as displayed: season total for counts in Totals mode, else per 90 / rate. */
export function metricValue(player: Player, def: MetricDef, mode: StatMode): number | null {
  if (mode === 'total' && def.kind === 'count' && def.total) {
    // Totals show what actually happened, so no possession adjustment.
    return def.total(player.line, { poss: null });
  }
  return def.value(player.line, { poss: player.ctx.poss });
}

export function formatMetric(value: number | null, def: MetricDef, mode: StatMode): string {
  const format = mode === 'total' && def.kind === 'count' ? (def.totalFormat ?? 'integer') : def.format;
  return formatValue(value, format);
}

/** Label for a row: possession adjustment only applies to the per-90 value. */
export function metricLabel(def: MetricDef, mode: StatMode): string {
  return mode === 'total' ? def.label.replace(/ \(PAdj\)$/, '') : def.label;
}

/** Short axis names for radars, phrased so that further out is always better. */
const RADAR_LABELS: Record<string, string> = {
  npg: 'Non-penalty goals',
  npxg: 'Non-penalty xG',
  npxgPerShot: 'Shot quality',
  boxTouches: 'Box touches',
  xa: 'Expected assists',
  chancesCreated: 'Chances created',
  bigChancesCreated: 'Big chances created',
  crossesWon: 'Crosses',
  dribbles: 'Dribbles',
  dribblePct: 'Dribble success',
  lbp: 'Line breaks',
  longBalls: 'Long balls',
  passPct: 'Pass accuracy',
  dispPer100: 'Ball security',
  possWonF3: 'High regains',
  tklIntPadj: 'Tackles + int',
  recoveriesPadj: 'Recoveries',
  duelPct: 'Duels won',
  clearancesPadj: 'Clearances',
  blocksPadj: 'Blocks',
  aerialsWon: 'Aerials won',
  aerialPct: 'Aerial success',
  dribbledPast: 'Hard to beat',
  goalsPrevented: 'Goals prevented',
  savePct: 'Save %',
  highClaims: 'High claims',
  sweeper: 'Sweeping',
  gkLongPct: 'Long-ball accuracy',
  gkPassPct: 'Pass accuracy',
};

export function radarLabel(def: MetricDef): string {
  return RADAR_LABELS[def.id] ?? metricLabel(def, 'total');
}

export const GROUP_NAME: Record<PosGroup, string> = {
  GK: 'Goalkeeper',
  CB: 'Centre-back',
  FB: 'Full-back',
  CM: 'Central midfielder',
  AM: 'Attacking midfielder',
  W: 'Winger',
  ST: 'Striker',
};

export const GROUP_PLURAL: Record<PosGroup, string> = {
  GK: 'goalkeepers',
  CB: 'centre-backs',
  FB: 'full-backs',
  CM: 'central midfielders',
  AM: 'attacking midfielders',
  W: 'wingers',
  ST: 'strikers',
};

export interface StatSection {
  id: string;
  title: string;
  note?: string;
  /** Plain facts with no ranking: grey bars. */
  neutral?: boolean;
  metricIds: string[];
}

const DISCIPLINE: StatSection = {
  id: 'discipline',
  title: 'Discipline',
  neutral: true,
  metricIds: ['fouls', 'foulsWon', 'yellow', 'red'],
};

const OVERALL: StatSection = { id: 'overall', title: 'Overall', metricIds: ['rating'] };

const OUTFIELD_PROFILE: StatSection[] = [
  {
    id: 'scoring',
    title: 'Scoring',
    metricIds: ['goals', 'npg', 'goalContrib', 'npxg', 'finishing', 'npxgPerShot', 'boxTouches', 'bigChancesMissed'],
  },
  { id: 'shooting', title: 'Shooting', neutral: true, metricIds: ['shots', 'sot', 'conversion', 'xg'] },
  {
    id: 'creating',
    title: 'Creating',
    metricIds: ['assists', 'xa', 'chancesCreated', 'bigChancesCreated', 'crossesWon'],
  },
  {
    id: 'onBall',
    title: 'On the ball',
    metricIds: ['dribbles', 'dribblePct', 'lbp', 'longBalls', 'passPct', 'dispPer100'],
  },
  {
    id: 'defending',
    title: 'Defending',
    note: 'Per-90 defensive volume is adjusted for team possession.',
    metricIds: [
      'tklIntPadj',
      'recoveriesPadj',
      'possWonF3',
      'duelPct',
      'clearancesPadj',
      'blocksPadj',
      'aerialsWon',
      'aerialPct',
      'dribbledPast',
    ],
  },
  DISCIPLINE,
  OVERALL,
];

const GK_PROFILE: StatSection[] = [
  { id: 'shotStopping', title: 'Shot-stopping', metricIds: ['goalsPrevented', 'savePct'] },
  {
    id: 'keeping',
    title: 'In goal',
    neutral: true,
    metricIds: ['saves', 'goalsConceded', 'cleanSheets', 'penSaves'],
  },
  { id: 'command', title: 'Commanding the box', metricIds: ['highClaims', 'sweeper'] },
  { id: 'distribution', title: 'Distribution', metricIds: ['gkLongPct', 'gkPassPct'] },
  DISCIPLINE,
  OVERALL,
];

export function profileSections(group: PosGroup): StatSection[] {
  return group === 'GK' ? GK_PROFILE : OUTFIELD_PROFILE;
}

type VsSectionId = 'attack' | 'creating' | 'onBall' | 'defending' | 'goalkeeping';

const VS_SECTION_OF: Record<Skill, VsSectionId> = {
  scoring: 'attack',
  chanceGetting: 'attack',
  shotQuality: 'attack',
  creation: 'creating',
  carrying: 'onBall',
  progression: 'onBall',
  security: 'onBall',
  pressing: 'defending',
  ballWinning: 'defending',
  duels: 'defending',
  boxDefending: 'defending',
  aerial: 'defending',
  containment: 'defending',
  shotStopping: 'goalkeeping',
  claiming: 'goalkeeping',
  sweeping: 'goalkeeping',
  distribution: 'goalkeeping',
};

export const VS_SECTIONS: Array<{ id: VsSectionId; title: string }> = [
  { id: 'attack', title: 'Scoring' },
  { id: 'creating', title: 'Creating' },
  { id: 'onBall', title: 'On the ball' },
  { id: 'defending', title: 'Defending' },
  { id: 'goalkeeping', title: 'Goalkeeping' },
];

export function vsSectionOf(def: MetricDef): VsSectionId {
  return VS_SECTION_OF[def.skill];
}
