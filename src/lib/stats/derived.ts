import type { StatLine } from './types';

/**
 * Derived numbers built from raw counts. Every per-90 and rate in the app goes through here,
 * so penalties and sample sizes are handled the same way everywhere.
 */

/** FotMob's xG for a penalty (Yamal: 3 pens = 2.37 xG; Grimaldo: 5 pens = 3.94). */
export const PENALTY_XG = 0.79;

/** Safe per-90: null when either side is missing or minutes are zero. */
export function per90(stat: number | null | undefined, minutes: number): number | null {
  if (stat === null || stat === undefined || !Number.isFinite(stat)) return null;
  if (!minutes || minutes <= 0) return null;
  return (stat / minutes) * 90;
}

/** Non-penalty goals. */
export function npGoals(s: StatLine): number | null {
  if (s.penGoals === null) return null;
  return Math.max(0, s.goals - s.penGoals);
}

/** Penalties taken: counted from the shot map, else at least the ones scored. */
function penaltiesTaken(s: StatLine): number | null {
  return s.penAtt ?? s.penGoals;
}

/**
 * Non-penalty xG. Uses FotMob's own figure when published; otherwise removes ~0.79 per
 * penalty taken, which is an estimate (see npxgIsEstimated).
 */
export function npxg(s: StatLine): number | null {
  if (s.npxg !== null) return s.npxg;
  if (s.xg === null) return null;
  const pens = penaltiesTaken(s);
  if (pens === null) return null;
  return Math.max(0, s.xg - PENALTY_XG * pens);
}

export function npxgIsEstimated(s: StatLine): boolean {
  return s.npxg === null && npxg(s) !== null;
}

/** Shots excluding penalties (FotMob's shot count includes them). */
export function npShots(s: StatLine): number | null {
  if (s.shots === null) return null;
  const pens = penaltiesTaken(s);
  if (pens === null) return null;
  return Math.max(0, s.shots - pens);
}

/** Non-penalty goals minus non-penalty xG: positive means finishing above the chances. */
export function finishingDelta(s: StatLine): number | null {
  const g = npGoals(s);
  const x = npxg(s);
  if (g === null || x === null) return null;
  return g - x;
}

/** Attempts behind a success percentage, e.g. 57 aerials won at 79.2% → 72 contested. */
export function attemptsFrom(won: number | null, pct: number | null): number | null {
  if (won === null || pct === null) return null;
  if (pct <= 0) return won === 0 ? 0 : null;
  return won / (pct / 100);
}

/** A percentage that only counts once there are enough attempts behind it. */
export function rateWithMin(
  pct: number | null,
  attempts: number | null,
  minAttempts: number
): number | null {
  if (pct === null || attempts === null || attempts < minAttempts) return null;
  return pct;
}
