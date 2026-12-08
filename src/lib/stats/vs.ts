import { CROSS_GROUP_ROUNDS, METRICS_BY_ID, ROUNDS_BY_GROUP, SKILLS, type MetricDef, type Skill } from './catalog';
import { finishingDelta, npShots } from './derived';
import { computePercentileRank, leagueTier, meetsThreshold, type PeerPool } from './percentiles';
import type { PlayerCtx, PosGroup } from './types';

/**
 * Head-to-head scoring. Each round is one skill, decided on per-90 or rate values ranked in a
 * single shared pool, with a draw margin so noise never decides a round. Team results, fouls
 * and cards never score.
 */

export const DRAW_PCT_GAP = 5;
export const DRAW_RELATIVE_GAP = 0.05;
const CLEAR_MARGIN = 3;
const FINISHING_MIN_SHOTS = 15;
const FINISHING_MIN_GAP = 2;

export type RoundOutcome = 'A' | 'B' | 'draw' | 'void';

export interface RoundResult {
  metric: MetricDef;
  a: number | null;
  b: number | null;
  /** Percentiles in the shared reference pool (what decides the round). */
  pctA: number | null;
  pctB: number | null;
  outcome: RoundOutcome;
  voidReason?: 'missing' | 'sample';
}

export interface Verdict {
  /** "Yamal clears", "Dead level", "Early read: Yamal ahead". */
  headline: string;
  /** "Leads 5 of 8 rounds, 1 drawn". */
  detail: string;
  /** "Yamal creates more; Nusa finishes better." */
  line: string;
  winner: 'A' | 'B' | null;
  provisional: boolean;
  crossLeague: boolean;
  crossPosition: boolean;
}

export interface VsResult {
  rounds: RoundResult[];
  score: { a: number; b: number; draws: number; voided: number };
  verdict: Verdict;
}

export class IncompatibleMatchupError extends Error {
  constructor() {
    super('Goalkeepers can only be compared with goalkeepers.');
  }
}

/**
 * Which rounds a pairing is judged on. Different positions keep the rounds both are judged on,
 * topped up from the common outfield set so the contest is never decided on a handful of stats.
 */
export function roundsFor(a: PosGroup, b: PosGroup): string[] {
  if ((a === 'GK') !== (b === 'GK')) throw new IncompatibleMatchupError();
  if (a === b) return ROUNDS_BY_GROUP[a];
  const rounds = ROUNDS_BY_GROUP[a].filter((id) => ROUNDS_BY_GROUP[b].includes(id));
  for (const id of CROSS_GROUP_ROUNDS) {
    if (rounds.length >= CROSS_GROUP_ROUNDS.length) break;
    if (!rounds.includes(id)) rounds.push(id);
  }
  return rounds;
}

/** Groups the shared reference pool must cover so both players are ranked on one scale. */
export function referenceGroups(a: PlayerCtx, b: PlayerCtx): PosGroup[] {
  return a.pos.primary === b.pos.primary ? [a.pos.primary] : [a.pos.primary, b.pos.primary];
}

function decide(def: MetricDef, a: number | null, b: number | null, pctA: number | null, pctB: number | null): RoundResult {
  const base = { metric: def, a, b, pctA, pctB };
  if (a === null || b === null) {
    return { ...base, outcome: 'void', voidReason: def.kind === 'rate' ? 'sample' : 'missing' };
  }
  const maxMag = Math.max(Math.abs(a), Math.abs(b));
  const relativeGap = maxMag === 0 ? 0 : Math.abs(a - b) / maxMag;
  const pctGap = pctA !== null && pctB !== null ? Math.abs(pctA - pctB) : null;
  const tooClose =
    a === b || relativeGap < DRAW_RELATIVE_GAP || (pctGap !== null && pctGap < DRAW_PCT_GAP);
  if (tooClose) return { ...base, outcome: 'draw' };
  const aBetter = def.lowerIsBetter ? a < b : a > b;
  return { ...base, outcome: aBetter ? 'A' : 'B' };
}

/**
 * Scores a head-to-head. `reference` must be a pool over referenceGroups(A, B); scoring is
 * always on per-90 / rate values, whatever the display toggle shows.
 */
export function scoreVs(A: PlayerCtx, B: PlayerCtx, reference: PeerPool): VsResult {
  const ids = roundsFor(A.pos.primary, B.pos.primary);
  const rounds: RoundResult[] = [];
  for (const id of ids) {
    const def = METRICS_BY_ID[id];
    if (!def || def.displayOnly) continue;
    const a = def.value(A.line, { poss: A.poss });
    const b = def.value(B.line, { poss: B.poss });
    const dist = reference.distributions[id] ?? [];
    rounds.push(
      decide(
        def,
        a,
        b,
        computePercentileRank(a, dist, def.lowerIsBetter),
        computePercentileRank(b, dist, def.lowerIsBetter)
      )
    );
  }

  const score = { a: 0, b: 0, draws: 0, voided: 0 };
  for (const r of rounds) {
    if (r.outcome === 'A') score.a++;
    else if (r.outcome === 'B') score.b++;
    else if (r.outcome === 'draw') score.draws++;
    else score.voided++;
  }

  return { rounds, score, verdict: buildVerdict(A, B, rounds, score) };
}

interface SkillWin {
  skill: Skill;
  weight: number;
}

/** Skills a side won, strongest first (by total percentile gap, then rounds won). */
function skillsWon(rounds: RoundResult[], side: 'A' | 'B'): SkillWin[] {
  const bySkill = new Map<Skill, number>();
  for (const r of rounds) {
    if (r.outcome !== side) continue;
    const gap = r.pctA !== null && r.pctB !== null ? Math.abs(r.pctA - r.pctB) : 1;
    bySkill.set(r.metric.skill, (bySkill.get(r.metric.skill) ?? 0) + gap + 1);
  }
  return [...bySkill.entries()]
    .map(([skill, weight]) => ({ skill, weight }))
    .sort((x, y) => y.weight - x.weight);
}

function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** Who finishes better, when both have enough shots and the gap is real. */
function finishingEdge(A: PlayerCtx, B: PlayerCtx): 'A' | 'B' | null {
  const shotsA = npShots(A.line);
  const shotsB = npShots(B.line);
  const finA = finishingDelta(A.line);
  const finB = finishingDelta(B.line);
  if (shotsA === null || shotsB === null || finA === null || finB === null) return null;
  if (shotsA < FINISHING_MIN_SHOTS || shotsB < FINISHING_MIN_SHOTS) return null;
  if (Math.abs(finA - finB) < FINISHING_MIN_GAP) return null;
  return finA > finB ? 'A' : 'B';
}

export function buildVerdict(
  A: PlayerCtx,
  B: PlayerCtx,
  rounds: RoundResult[],
  score: VsResult['score']
): Verdict {
  const provisional = !meetsThreshold(A) || !meetsThreshold(B);
  const crossLeague = leagueTier(A.leagueId) !== leagueTier(B.leagueId);
  const crossPosition = A.pos.primary !== B.pos.primary;
  const decided = score.a + score.b + score.draws;

  const winner = score.a === score.b ? null : score.a > score.b ? 'A' : 'B';
  const winnerName = winner === 'A' ? A.shortName : winner === 'B' ? B.shortName : null;
  const margin = Math.abs(score.a - score.b);

  let headline: string;
  if (!winnerName) headline = 'Dead level';
  else if (provisional) headline = `Early read: ${winnerName} ahead`;
  else headline = margin >= CLEAR_MARGIN ? `${winnerName} clears` : `${winnerName} edges it`;

  const lead = winner === 'A' ? score.a : winner === 'B' ? score.b : score.a;
  const detailParts = [
    winner ? `Leads ${lead} of ${decided} rounds` : `${score.a} each across ${decided} rounds`,
  ];
  if (winner && score.draws > 0) detailParts.push(`${score.draws} drawn`);
  const detail = detailParts.join(', ');

  const winsA = skillsWon(rounds, 'A');
  const winsB = skillsWon(rounds, 'B');
  const edge = finishingEdge(A, B);
  const phraseFor = (wins: SkillWin[], side: 'A' | 'B'): string | null => {
    if (wins.length > 0) return SKILLS[wins[0].skill].verb;
    return edge === side ? 'finishes better' : null;
  };
  const phraseA = phraseFor(winsA, 'A');
  const phraseB = phraseFor(winsB, 'B');

  let line: string;
  if (phraseA && phraseB) {
    const both = `${A.shortName} ${phraseA}; ${B.shortName} ${phraseB}.`;
    line = winner ? both : `Too close to call. ${both}`;
  } else if (phraseA || phraseB) {
    const side = phraseA ? 'A' : 'B';
    const wins = side === 'A' ? winsA : winsB;
    const name = side === 'A' ? A.shortName : B.shortName;
    const names = wins.slice(0, 3).map((w) => SKILLS[w.skill].name);
    line = names.length > 0 ? `${name} wins on ${listJoin(names)}.` : `${name} ${side === 'A' ? phraseA : phraseB}.`;
  } else {
    line = decided === 0 ? 'Not enough shared data to split them.' : 'Nothing to split them.';
  }

  return { headline, detail, line, winner, provisional, crossLeague, crossPosition };
}
