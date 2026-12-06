import type { MetricEvaluation, RoleGroup } from '../types/player';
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

export interface ResultHeadline {
  /** Short and loud: "Raphinha clears". */
  headline: string;
  /** The receipt: "Leads 11 of 19 stats". */
  detail: string;
}

export function resultHeadline(
  lastNameA: string,
  lastNameB: string,
  winsA: number,
  winsB: number,
  total: number
): ResultHeadline {
  if (winsA === winsB) {
    return { headline: 'Dead level', detail: `${winsA} each across ${total} stats` };
  }
  const winner = winsA > winsB ? lastNameA : lastNameB;
  const top = Math.max(winsA, winsB);
  const gap = Math.abs(winsA - winsB);
  const share = total > 0 ? gap / total : 0;
  // A clear margin is a clearance; a narrow one is only an edge.
  const verb = share >= 0.2 ? 'clears' : 'edges it';
  return { headline: `${winner} ${verb}`, detail: `Leads ${top} of ${total} stats` };
}

export const ROLE_PLURAL: Record<RoleGroup, string> = {
  FWD: 'forwards',
  'WNG/AM': 'wingers and attacking mids',
  MID: 'midfielders',
  DEF: 'defenders',
  GK: 'goalkeepers',
};

export interface PlayerClaim {
  /** The loud part: "Top 4%". */
  kicker: string;
  /** The rest of the sentence: "of forwards for shots". */
  line: string;
  percentile: number;
}

/** Rankings nobody brags about, or that read backwards as a boast. */
const NOT_A_BOAST = new Set([
  'yellowCards',
  'secondYellowCards',
  'redCards',
  'foulsCommitted',
  'offsides',
  'ownGoals',
  'pkAtt',
  'pkGoals',
]);

/**
 * The player's single best real ranking among their position, as a headline.
 * Returns null when nothing clears the median, so a card never oversells.
 */
export function buildClaim(
  evaluations: MetricEvaluation[],
  roleGroup: RoleGroup,
  labelOf: (ev: MetricEvaluation) => string = (ev) => ev.metric.label
): PlayerClaim | null {
  let best: MetricEvaluation | null = null;
  for (const ev of evaluations) {
    if (ev.percentile === null || ev.metric.lowerIsBetter || NOT_A_BOAST.has(ev.metric.id)) continue;
    if (!best || ev.percentile > (best.percentile ?? 0)) best = ev;
  }
  if (!best || best.percentile === null || best.percentile < 60) return null;
  const pct = Math.round(best.percentile);
  const label = labelOf(best).toLowerCase();
  const peers = ROLE_PLURAL[roleGroup];
  if (pct >= 90) {
    return { kicker: `Top ${Math.max(1, 100 - pct)}%`, line: `of ${peers} for ${label}`, percentile: pct };
  }
  return { kicker: `Ahead of ${pct}%`, line: `of ${peers} for ${label}`, percentile: pct };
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
