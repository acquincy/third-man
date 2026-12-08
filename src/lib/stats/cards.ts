import { METRICS_BY_ID, RADAR_BY_GROUP, ROUNDS_BY_GROUP, type MetricDef, type Skill } from './catalog';
import { percentileIn, type PeerPool } from './percentiles';
import type { PlayerCtx, PosGroup } from './types';

/**
 * The card layer: rarity, skill bars, archetype, strengths and weaknesses. All of it is read
 * straight off percentiles in the player's pool, so a card is a picture of the stats and
 * never a made-up rating.
 */

export type Rarity = 'base' | 'rare' | 'elite' | 'icon';

/**
 * Role-score cuts, tuned on the December 2026 build (2,660 scored players): half the field is
 * Base, about 19% reach Elite and about 5% are Icon.
 */
export const RARITY_CUTS: Record<Exclude<Rarity, 'base'>, number> = { rare: 50, elite: 62, icon: 72 };

export const RARITY_LABEL: Record<Rarity, string> = {
  base: 'Base',
  rare: 'Rare',
  elite: 'Elite',
  icon: 'Icon',
};

/** A player under the minutes bar, or with too little data for a role score, stays Base. */
export function rarityFor(roleScore: number | null, qualified = true): Rarity {
  if (roleScore === null || !qualified) return 'base';
  if (roleScore >= RARITY_CUTS.icon) return 'icon';
  if (roleScore >= RARITY_CUTS.elite) return 'elite';
  if (roleScore >= RARITY_CUTS.rare) return 'rare';
  return 'base';
}

/** Skill names as printed on a card. */
export const CARD_SKILL_NAME: Record<Skill, string> = {
  scoring: 'Finishing',
  chanceGetting: 'Chance-getting',
  shotQuality: 'Shot selection',
  creation: 'Creation',
  carrying: 'Carrying',
  progression: 'Progression',
  security: 'Security',
  pressing: 'Pressing',
  ballWinning: 'Ball-winning',
  duels: 'Duels',
  boxDefending: 'Box defending',
  aerial: 'Aerial',
  containment: '1v1 defending',
  shotStopping: 'Shot-stopping',
  claiming: 'Claiming',
  sweeping: 'Sweeping',
  distribution: 'Distribution',
};

/** Every metric a position is judged on: its VS rounds and its radar axes. */
export function judgedMetricIds(group: PosGroup): string[] {
  return [...new Set([...ROUNDS_BY_GROUP[group], ...RADAR_BY_GROUP[group]])];
}

export interface SkillScore {
  skill: Skill;
  name: string;
  /** Mean percentile of the skill's metrics, 0–99. */
  pct: number;
}

/** One score per skill the position is judged on, strongest first. Skills with no data are left out. */
export function skillScores(p: PlayerCtx, pool: PeerPool): SkillScore[] {
  const bySkill = new Map<Skill, number[]>();
  for (const id of judgedMetricIds(p.pos.primary)) {
    const pct = percentileIn(pool, id, p);
    if (pct === null) continue;
    const { skill } = METRICS_BY_ID[id];
    bySkill.set(skill, [...(bySkill.get(skill) ?? []), pct]);
  }
  return [...bySkill.entries()]
    .map(([skill, values]) => ({
      skill,
      name: CARD_SKILL_NAME[skill],
      pct: Math.round(values.reduce((a, b) => a + b, 0) / values.length),
    }))
    .sort((a, b) => b.pct - a.pct);
}

type ArchetypeRule = { label: string; with?: Partial<Record<Skill, string>> };

/** Keyed by a position's best skill; `with` refines the label by the second-best skill. */
const ARCHETYPES: Record<PosGroup, Partial<Record<Skill, ArchetypeRule>>> = {
  ST: {
    scoring: {
      label: 'Goalscorer',
      with: {
        aerial: 'Penalty-box target',
        chanceGetting: 'Penalty-box poacher',
        creation: 'Complete forward',
        carrying: 'Solo striker',
        shotQuality: 'Clinical finisher',
        pressing: 'Pressing goalscorer',
      },
    },
    chanceGetting: { label: 'Poacher', with: { scoring: 'Penalty-box poacher', aerial: 'Penalty-box target' } },
    shotQuality: { label: 'Selective finisher' },
    creation: { label: 'Link-up forward', with: { carrying: 'Roaming forward' } },
    carrying: { label: 'Running forward', with: { creation: 'Roaming forward' } },
    aerial: { label: 'Target man', with: { scoring: 'Penalty-box target' } },
    pressing: { label: 'Pressing forward' },
    security: { label: 'Hold-up forward' },
  },
  W: {
    scoring: { label: 'Goalscoring winger', with: { carrying: 'Direct winger', chanceGetting: 'Inside forward' } },
    chanceGetting: { label: 'Inside forward' },
    creation: { label: 'Creative winger', with: { carrying: 'Creative dribbler' } },
    carrying: { label: 'Dribbler', with: { creation: 'Creative dribbler', scoring: 'Direct winger' } },
    pressing: { label: 'Pressing winger' },
    ballWinning: { label: 'Two-way winger' },
    security: { label: 'Safe outlet' },
  },
  AM: {
    scoring: { label: 'Goalscoring ten' },
    chanceGetting: { label: 'Shadow striker' },
    creation: { label: 'Playmaker', with: { carrying: 'Creative dribbler', progression: 'Deep-lying creator' } },
    progression: { label: 'Line-breaker', with: { creation: 'Deep-lying creator' } },
    carrying: { label: 'Ball-carrying ten', with: { creation: 'Creative dribbler' } },
    pressing: { label: 'Pressing ten' },
    security: { label: 'Tidy link player' },
  },
  CM: {
    progression: { label: 'Deep playmaker', with: { ballWinning: 'Complete midfielder' } },
    creation: { label: 'Creative midfielder' },
    chanceGetting: { label: 'Box-crashing midfielder' },
    ballWinning: { label: 'Ball-winner', with: { progression: 'Complete midfielder', duels: 'Destroyer' } },
    duels: { label: 'Duel-winner', with: { ballWinning: 'Destroyer' } },
    carrying: { label: 'Ball-carrying midfielder' },
    security: { label: 'Metronome' },
  },
  FB: {
    creation: { label: 'Creative full-back', with: { carrying: 'Attacking full-back' } },
    progression: { label: 'Build-up full-back' },
    carrying: { label: 'Overlapping runner', with: { creation: 'Attacking full-back' } },
    ballWinning: { label: 'Ball-winning full-back' },
    containment: { label: 'Lockdown full-back' },
    duels: { label: 'Combative full-back' },
    chanceGetting: { label: 'Attacking wing-back' },
  },
  CB: {
    aerial: { label: 'Aerial stopper' },
    ballWinning: { label: 'Front-foot defender' },
    containment: { label: 'Lockdown defender' },
    boxDefending: { label: 'Box defender', with: { aerial: 'Aerial stopper' } },
    progression: { label: 'Ball-playing defender' },
    security: { label: 'Safe passer', with: { progression: 'Ball-playing defender' } },
    chanceGetting: { label: 'Set-piece threat' },
  },
  GK: {
    shotStopping: { label: 'Shot-stopper' },
    claiming: { label: 'Commanding keeper' },
    sweeping: { label: 'Sweeper-keeper' },
    distribution: { label: 'Ball-playing keeper' },
  },
};

/** An archetype needs this many skills with data, and a best skill above the median. */
const ARCHETYPE_MIN_SKILLS = 3;
const ARCHETYPE_MIN_PCT = 50;

/**
 * A two-word read of the player's style from their two best skills, e.g. a winger who leads on
 * carrying then creation is a "Creative dribbler". Null when nothing stands out.
 */
export function archetypeFor(group: PosGroup, skills: SkillScore[]): string | null {
  if (skills.length < ARCHETYPE_MIN_SKILLS) return null;
  const [first, second] = skills;
  if (first.pct < ARCHETYPE_MIN_PCT) return null;
  const rule = ARCHETYPES[group][first.skill];
  if (!rule) return null;
  return (second && second.pct >= ARCHETYPE_MIN_PCT && rule.with?.[second.skill]) || rule.label;
}

export interface MetricStanding {
  metric: MetricDef;
  pct: number;
}

/**
 * The player's best three and worst two judged metrics. A strength is at or above the median
 * and a weakness below it, so an all-round weak player gets no "strengths".
 */
export function strengthsAndWeaknesses(
  p: PlayerCtx,
  pool: PeerPool
): { strengths: MetricStanding[]; weaknesses: MetricStanding[] } {
  const standings: MetricStanding[] = [];
  for (const id of judgedMetricIds(p.pos.primary)) {
    const pct = percentileIn(pool, id, p);
    if (pct !== null) standings.push({ metric: METRICS_BY_ID[id], pct });
  }
  const best = [...standings].sort((a, b) => b.pct - a.pct);
  const worst = [...standings].sort((a, b) => a.pct - b.pct);
  return {
    strengths: best.filter((s) => s.pct >= 50).slice(0, 3),
    weaknesses: worst.filter((s) => s.pct < 50).slice(0, 2),
  };
}
