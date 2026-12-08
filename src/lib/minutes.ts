import type { Player } from '../types/player';

/** Minutes the player's club has played in the league, and the share of them the player was on the pitch. */
export function getMinutesBreakdown(player: Player): { totalPossible: number; fillPct: number } {
  const totalPossible = Math.max(player.minutes, player.teamMatches * 90, player.matchesPlayed * 90);
  const fillPct = totalPossible > 0 ? Math.min(100, (player.minutes / totalPossible) * 100) : 0;
  return { totalPossible, fillPct };
}
