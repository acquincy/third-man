/**
 * Possession adjustment for defensive volume. A defender on a side that has the ball 65% of
 * the time gets far fewer chances to tackle than one on a 35% side; raw counts reward the
 * second. Adjusted value = raw × 0.5 / (opponent possession), the StatsBomb-style linear form.
 *
 * Team possession comes from FotMob's possession_percentage_team feed (0..100).
 */

const MIN_POSS = 0.33;
const MAX_POSS = 0.7;

/** Clamped team possession share (0..1) from a FotMob percentage (0..100). */
export function possessionShare(percent: number | null | undefined): number | null {
  if (percent === null || percent === undefined || !Number.isFinite(percent)) return null;
  return Math.min(MAX_POSS, Math.max(MIN_POSS, percent / 100));
}

/** Multiplier for defensive counts. 1 when possession is unknown, so nothing is invented. */
export function possessionFactor(poss: number | null): number {
  if (poss === null || !Number.isFinite(poss)) return 1;
  const clamped = Math.min(MAX_POSS, Math.max(MIN_POSS, poss));
  return 0.5 / (1 - clamped);
}

/** Minutes-weighted possession for a player who played for more than one club. */
export function weightedPossession(stints: Array<{ poss: number | null; minutes: number }>): number | null {
  let weight = 0;
  let total = 0;
  for (const { poss, minutes } of stints) {
    if (poss === null || !Number.isFinite(poss) || minutes <= 0) continue;
    weight += minutes;
    total += poss * minutes;
  }
  return weight > 0 ? total / weight : null;
}
