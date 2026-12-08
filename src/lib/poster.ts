import type { MetricEvaluation } from '../types/player';
import { getClubColors } from './clubColors';

/**
 * Shared language of the poster: the club colour fields behind each player,
 * the result headline for a matchup and the one-line claim for a profile.
 * Used by the live heroes and by the export card so they always agree.
 */

const POSTER_BLACK = '#0C0C0D';

function luminance(color: string): number {
  const m = /^#([0-9a-f]{6})$/i.exec(color);
  if (!m) return 0.4;
  const n = parseInt(m[1], 16);
  return (0.2126 * ((n >> 16) & 255) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
}

export interface PosterField {
  /** Flat colour of the field behind the player. */
  fill: string;
  /** Text colour that reads on the field. */
  ink: string;
  /** The club's other colour, for a thin edge. */
  edge: string;
}

function fieldFor(fill: string, edge: string): PosterField {
  return { fill, ink: luminance(fill) > 0.55 ? POSTER_BLACK : '#FFFFFF', edge };
}

/** Field for one club: its primary colour unless that is near-black. */
export function posterField(squad: string): PosterField {
  const { primary, secondary } = getClubColors(squad);
  return luminance(primary) < 0.12 ? fieldFor(secondary, primary) : fieldFor(primary, secondary);
}

/** Fields for a matchup. Team-mates and same-coloured clubs get the second side flipped. */
export function posterFields(squadA: string, squadB: string): [PosterField, PosterField] {
  const a = posterField(squadA);
  let b = posterField(squadB);
  if (b.fill.toLowerCase() === a.fill.toLowerCase()) {
    const { primary, secondary } = getClubColors(squadB);
    const other = b.fill === primary ? secondary : primary;
    b = luminance(other) < 0.12 ? fieldFor('#2A2A2E', b.fill) : fieldFor(other, b.fill);
  }
  return [a, b];
}

export interface PlayerClaim {
  /** The loud part: "Top 4%". */
  kicker: string;
  /** The rest of the sentence: "of big-5 wingers for expected assists". */
  line: string;
  percentile: number;
}

/**
 * The player's single best ranking on a judged skill, as a headline. "Top X%" is only claimed
 * from the 90th percentile; 70–89 reads "Ahead of X%"; below that, or on a low sample, there is
 * no claim, so a card never oversells. Context stats (goals including penalties, rating) and
 * fewer-is-better stats never make the claim.
 */
export function buildClaim(
  evaluations: MetricEvaluation[],
  peerLabel: string,
  /** False while the player is under the minutes bar: an early read makes no claim. */
  qualified = true
): PlayerClaim | null {
  if (!qualified) return null;
  let best: MetricEvaluation | null = null;
  for (const ev of evaluations) {
    if (ev.percentile === null || ev.metric.lowerIsBetter || ev.metric.displayOnly) continue;
    if (!best || ev.percentile > (best.percentile ?? 0)) best = ev;
  }
  if (!best || best.percentile === null || best.percentile < 70) return null;
  const pct = Math.round(best.percentile);
  const label = best.metric.label.replace(/ \(PAdj\)$/, '').toLowerCase();
  const line = `of ${peerLabel} for ${label}`;
  if (pct >= 90) return { kicker: `Top ${Math.max(1, 100 - pct)}%`, line, percentile: pct };
  return { kicker: `Ahead of ${pct}%`, line, percentile: pct };
}

/** "Jr." and "III" are suffixes, not surnames: show the name before them. */
export function posterSurname(player: { name: string; lastName: string }): string {
  const parts = player.name.trim().split(/\s+/);
  const last = parts[parts.length - 1]?.toLowerCase() ?? '';
  if (parts.length > 1 && ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv'].includes(last)) {
    return parts[parts.length - 2];
  }
  return player.lastName;
}
