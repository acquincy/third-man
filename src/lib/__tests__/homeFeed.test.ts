import { describe, expect, it } from 'vitest';
import type { WindowForm } from '../stats';
import type { Player } from '../../types/player';
import { inFormBoard } from '../homeFeed';

const win = (goals: number, assists: number, over: Partial<WindowForm> = {}): WindowForm => ({
  matches: 4,
  minutes: 360,
  goals,
  assists,
  avgRating: 7,
  ...over,
});

function player(id: string, form30: WindowForm | null, prev30: WindowForm | null, over: Partial<Player> = {}): Player {
  return {
    id,
    name: id,
    roleGroup: 'W',
    leagueTier: 'big5',
    form5: null,
    form30,
    prev30,
    ...over,
  } as Player;
}

describe('inFormBoard', () => {
  const players = [
    player('hot1', win(5, 2), win(4, 2)),
    player('hot2', win(4, 1), win(1, 0)),
    player('riser', win(3, 0), win(0, 0)),
    player('steady', win(2, 0), win(2, 1)),
    player('newcomer', win(3, 0), null),
    player('thin', win(9, 0, { matches: 1, minutes: 90 }), win(0, 0)),
    player('keeper', win(0, 3), win(0, 0), { roleGroup: 'GK' }),
    player('abroad', win(8, 0), win(0, 0), { leagueTier: 'other' }),
  ];

  it('ranks the hottest by goals and assists over the window', () => {
    const board = inFormBoard(players, 2, 4);
    expect(board.window).toBe('days30');
    expect(board.hot.map((l) => l.player.id)).toEqual(['hot1', 'hot2']);
  });

  it('lists risers by the goals and assists gained on the window before, leaving out the hot ones', () => {
    const board = inFormBoard(players, 2, 4);
    // riser +3; steady -1 and newcomer (no earlier window) do not count.
    expect(board.rising.map((l) => [l.player.id, l.gain])).toEqual([['riser', 3]]);
  });

  it('needs two games and 180 minutes, outfield players in the big five', () => {
    const ids = inFormBoard(players, 10, 10).hot.map((l) => l.player.id);
    expect(ids).not.toContain('thin');
    expect(ids).not.toContain('keeper');
    expect(ids).not.toContain('abroad');
  });

  it('falls back to each player’s last five when the data has no 30-day windows', () => {
    const old = players.map((p) => ({ ...p, form30: null, prev30: null }));
    const board = inFormBoard(old);
    expect(board.window).toBe('last5');
    expect(board.rising).toEqual([]);
  });
});
