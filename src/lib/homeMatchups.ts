import type { Player, RoleGroup } from '../types/player';

/**
 * Suggested matchups for the home page: the two leading players in each of
 * the five positions, worked out from whatever the dataset currently holds.
 * Nothing is hard-coded, so the pairs move as the season's numbers move.
 */

export interface SuggestedMatchup {
  id: string;
  /** Which argument this is: "Forwards", "Goalkeepers"... */
  label: string;
  playerA: Player;
  playerB: Player;
}

const MIN_MINUTES = 450;

const m = (p: Player, key: string): number => p.metrics[key] ?? 0;

/** What "best" means in each position, in season totals fans recognise. */
const ROLES: Array<{ role: RoleGroup; label: string; score: (p: Player) => number }> = [
  { role: 'FWD', label: 'Forwards', score: (p) => m(p, 'Gls') + m(p, 'Ast') },
  { role: 'WNG/AM', label: 'Wingers and attacking mids', score: (p) => m(p, 'Gls') + m(p, 'Ast') },
  {
    role: 'MID',
    label: 'Midfielders',
    score: (p) => m(p, 'Gls') + m(p, 'Ast') + (m(p, 'TklW') + m(p, 'Int')) / 4,
  },
  { role: 'DEF', label: 'Defenders', score: (p) => m(p, 'TklW') + m(p, 'Int') },
  { role: 'GK', label: 'Goalkeepers', score: (p) => m(p, 'Saves') },
];

export function buildSuggestedMatchups(players: Player[]): SuggestedMatchup[] {
  const out: SuggestedMatchup[] = [];
  for (const { role, label, score } of ROLES) {
    const pool = players.filter((p) => p.roleGroup === role);
    const qualified = pool.filter((p) => p.minutes >= MIN_MINUTES);
    // Early in a season few players clear the minutes bar; fall back to everyone.
    const ranked = (qualified.length >= 2 ? qualified : pool)
      .map((p) => ({ p, s: score(p) }))
      .sort((a, b) => b.s - a.s || b.p.minutes - a.p.minutes);
    const first = ranked[0]?.p;
    // A player who moved clubs has two rows; never pair someone with themselves.
    const second = ranked.find((r) => first && r.p.name !== first.name)?.p;
    if (first && second) {
      out.push({ id: `${role}:${first.id}:${second.id}`, label, playerA: first, playerB: second });
    }
  }
  return out;
}
