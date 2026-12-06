import type { Player } from '../types/player';

/** Minutes the player's club has played this season, and the share of them the player was on the pitch. */
export function getMinutesBreakdown(player: Player): { totalPossible: number; fillPct: number } {
  const minPct = player.metrics['Min%'];
  if (minPct !== null && minPct !== undefined && Number.isFinite(minPct) && minPct > 0) {
    const derivedTeamMinutes =
      player.minutes > 0
        ? Math.max(player.minutes, Math.round(player.minutes / (minPct / 100) / 90) * 90)
        : Math.max(0, player.matchesPlayed * 90);
    return {
      totalPossible: derivedTeamMinutes,
      fillPct: Math.min(100, Math.max(0, minPct)),
    };
  }
  const fallbackTotal = Math.max(player.minutes, player.matchesPlayed * 90);
  const fillPct = fallbackTotal > 0 ? Math.min(100, (player.minutes / fallbackTotal) * 100) : 0;
  return { totalPossible: fallbackTotal, fillPct };
}
