import { METRICS_BY_ID, RADAR_BY_GROUP, RANKED_METRIC_IDS } from './catalog';
import type { PlayerCtx, PosGroup } from './types';

/** FotMob league ids for the big five. Everything else is ranked in its own league by default. */
export const BIG5_LEAGUE_IDS: readonly number[] = [47, 87, 54, 55, 53];
export const UCL_ID = 42;

export function leagueTier(leagueId: number | null): 'big5' | 'other' {
  return leagueId !== null && BIG5_LEAGUE_IDS.includes(leagueId) ? 'big5' : 'other';
}

/**
 * 0–99 percentile of a value against a sorted peer distribution. Ties take the midpoint rank;
 * returns null when the pool is too small or more than 90% of it shares one value (a
 * percentile there means nothing).
 */
export function computePercentileRank(
  value: number | null,
  sortedPeers: number[],
  lowerIsBetter = false
): number | null {
  if (value === null || !Number.isFinite(value) || sortedPeers.length <= 1) return null;

  let maxFreq = 1;
  let run = 1;
  for (let i = 1; i < sortedPeers.length; i++) {
    if (Math.abs(sortedPeers[i] - sortedPeers[i - 1]) < 1e-9) {
      run++;
      if (run > maxFreq) maxFreq = run;
    } else {
      run = 1;
    }
  }
  if (maxFreq / sortedPeers.length > 0.9) return null;

  let below = 0;
  let equal = 0;
  for (const v of sortedPeers) {
    if (v < value) below++;
    else if (v === value) equal++;
    else break;
  }
  const ratio = (below + equal * 0.5) / sortedPeers.length;
  const oriented = lowerIsBetter ? 1 - ratio : ratio;
  return Math.max(0, Math.min(99, Math.round(oriented * 99)));
}

export type Tier = 'elite' | 'strong' | 'average' | 'weak' | 'none';

export function tierFor(percentile: number | null): Tier {
  if (percentile === null) return 'none';
  if (percentile >= 90) return 'elite';
  if (percentile >= 70) return 'strong';
  if (percentile >= 30) return 'average';
  return 'weak';
}

const round45 = (x: number) => Math.round(x / 45) * 45;

/**
 * Minutes a player needs before they enter a percentile pool: a third of their team's
 * possible minutes, so the bar rises as the season goes on (405 at matchday 14, ~1,125 by May).
 */
export function minMinutesFor(teamMatches: number, scope: 'league' | 'ucl' = 'league'): number {
  const raw = round45(0.33 * Math.max(0, teamMatches) * 90);
  return scope === 'ucl' ? Math.min(600, Math.max(180, raw)) : Math.min(1350, Math.max(270, raw));
}

export function meetsThreshold(p: PlayerCtx): boolean {
  return p.line.minutes >= p.minMinutes;
}

/** Neighbouring groups to borrow from when a pool is too small to rank against. */
const MERGE_WITH: Record<PosGroup, PosGroup[]> = {
  GK: [],
  CB: ['FB'],
  FB: ['CB'],
  CM: ['AM'],
  AM: ['W'],
  W: ['AM'],
  ST: ['W'],
};

export const MIN_POOL_SIZE = 20;

export interface PeerPool {
  groups: PosGroup[];
  /** True when the pool was widened because the position alone had too few players. */
  merged: boolean;
  size: number;
  /** Sorted per-metric values of the pool's members. */
  distributions: Record<string, number[]>;
  medians: Record<string, number | null>;
}

function median(sorted: number[]): number | null {
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

/**
 * Ranks every catalog metric across qualified players in the given groups. Callers pick the
 * candidates (big-5, one league, or UCL); this only filters by group and minutes.
 */
export function buildPeerPool(
  candidates: PlayerCtx[],
  groups: PosGroup[],
  metricIds: readonly string[] = RANKED_METRIC_IDS
): PeerPool {
  const members = candidates.filter((p) => groups.includes(p.pos.primary) && meetsThreshold(p));
  const distributions: Record<string, number[]> = {};
  const medians: Record<string, number | null> = {};
  for (const id of metricIds) {
    const def = METRICS_BY_ID[id];
    if (!def) continue;
    const values: number[] = [];
    for (const p of members) {
      const v = def.value(p.line, { poss: p.poss });
      if (v !== null && Number.isFinite(v)) values.push(v);
    }
    values.sort((a, b) => a - b);
    distributions[id] = values;
    medians[id] = median(values);
  }
  return { groups: [...groups], merged: false, size: members.length, distributions, medians };
}

/** A position's pool, widened to neighbouring groups when it has fewer than 20 players. */
export function poolForGroup(
  candidates: PlayerCtx[],
  group: PosGroup,
  metricIds: readonly string[] = RANKED_METRIC_IDS
): PeerPool {
  const pool = buildPeerPool(candidates, [group], metricIds);
  if (pool.size >= MIN_POOL_SIZE || MERGE_WITH[group].length === 0) return pool;
  return { ...buildPeerPool(candidates, [group, ...MERGE_WITH[group]], metricIds), merged: true };
}

/** Percentile of one player on one metric against a pool. */
export function percentileIn(pool: PeerPool, metricId: string, p: PlayerCtx): number | null {
  const def = METRICS_BY_ID[metricId];
  if (!def) return null;
  return computePercentileRank(def.value(p.line, { poss: p.poss }), pool.distributions[metricId] ?? [], def.lowerIsBetter);
}

/**
 * A single 0–99 summary that does not double-count: radar percentiles are averaged within each
 * skill first, then the skills are averaged. Null with fewer than four skills to go on.
 */
export function roleScore(p: PlayerCtx, pool: PeerPool): number | null {
  const bySkill = new Map<string, number[]>();
  for (const id of RADAR_BY_GROUP[p.pos.primary]) {
    const pct = percentileIn(pool, id, p);
    if (pct === null) continue;
    const skill = METRICS_BY_ID[id].skill;
    bySkill.set(skill, [...(bySkill.get(skill) ?? []), pct]);
  }
  if (bySkill.size < 4) return null;
  const skillMeans = [...bySkill.values()].map((v) => v.reduce((a, b) => a + b, 0) / v.length);
  return Math.round(skillMeans.reduce((a, b) => a + b, 0) / skillMeans.length);
}
