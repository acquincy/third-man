import type { Player } from '../types/player';
import { npGoals, type PosGroup } from './stats';

/**
 * Suggested matchups for the home page: the two leading players in each position, worked out
 * from whatever the dataset currently holds. Nothing is hard-coded, so the pairs move as the
 * season's numbers move.
 */

export interface SuggestedMatchup {
  id: string;
  /** Which argument this is: "Strikers", "Goalkeepers"... */
  label: string;
  playerA: Player;
  playerB: Player;
}

type Score = (player: Player, roleScore: (player: Player) => number | null) => number | null;

/** Goals without penalties, plus assists: the output fans argue about. */
const output: Score = (p) => (npGoals(p.line) ?? p.line.goals) + p.line.assists;

/**
 * What "leading" means in each position. Attackers lead on output; midfielders on output plus
 * ball-winning; defenders on the role score, which is possession-adjusted, so a busy defence
 * on a side without the ball is not rewarded for volume; goalkeepers on goals prevented.
 */
const GROUPS: Array<{ group: PosGroup; label: string; score: Score }> = [
  { group: 'ST', label: 'Strikers', score: output },
  { group: 'W', label: 'Wingers', score: output },
  { group: 'AM', label: 'Attacking midfielders', score: output },
  {
    group: 'CM',
    label: 'Central midfielders',
    score: (p, role) => output(p, role)! + ((p.line.tackles ?? 0) + (p.line.interceptions ?? 0)) / 4,
  },
  { group: 'FB', label: 'Full-backs', score: (p, role) => role(p) },
  { group: 'CB', label: 'Centre-backs', score: (p, role) => role(p) },
  { group: 'GK', label: 'Goalkeepers', score: (p) => p.line.goalsPrevented },
];

/**
 * `roleScoreOf` is the role score (0–99, null on thin data). Only big-5 players over the
 * minutes bar are considered, so every pair is ranked in the same pool.
 */
export function buildSuggestedMatchups(
  players: Player[],
  roleScoreOf: (player: Player) => number | null
): SuggestedMatchup[] {
  const out: SuggestedMatchup[] = [];
  for (const { group, label, score } of GROUPS) {
    const ranked = players
      .filter((p) => p.roleGroup === group && p.leagueTier === 'big5' && p.qualified)
      .map((p) => ({ p, s: score(p, roleScoreOf) }))
      .filter((r): r is { p: Player; s: number } => r.s !== null)
      .sort((a, b) => b.s - a.s || b.p.minutes - a.p.minutes);
    const [first, second] = ranked;
    if (first && second) {
      out.push({ id: `${group}:${first.p.id}:${second.p.id}`, label, playerA: first.p, playerB: second.p });
    }
  }
  return out;
}
