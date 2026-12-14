import { describe, expect, it } from 'vitest';
import type { FormLine, WindowForm } from '../stats';
import type { Player } from '../../types/player';
import { HOT_FORM, hotFormVia, inFormBoard, inFormLeaders } from '../homeFeed';

/** A window of four full games unless said otherwise. */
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

describe('hotFormVia', () => {
  it('lets in strong output: 5 goals + assists at 1.2 per 90', () => {
    expect(hotFormVia(win(4, 1), null)).toBe('output'); // 5 in 360 min = 1.25
    expect(hotFormVia(win(5, 2), win(6, 3))).toBe('output'); // a dip does not rule a player out
  });

  it('turns away strong totals at a low rate', () => {
    // 5 in 450 minutes is 1.0 per 90, and nothing to show a jump.
    expect(hotFormVia(win(3, 2, { matches: 5, minutes: 450 }), null)).toBeNull();
  });

  it('lets in a clear jump: 4 at 1.0 per 90, up 0.6 per 90 on the window before', () => {
    expect(hotFormVia(win(3, 1), win(1, 0))).toBe('jump'); // 1.0 against 0.25
    expect(hotFormVia(win(3, 1), win(0, 0))).toBe('jump');
    expect(hotFormVia(win(3, 1), win(1, 1))).toBeNull(); // 1.0 against 0.5: up 0.5 only
    expect(hotFormVia(win(2, 1), win(0, 0))).toBeNull(); // three is not enough, however big the jump
  });

  it('counts a jump of exactly 0.6 per 90', () => {
    // 1.0 against 0.4 (two in 450 minutes).
    expect(hotFormVia(win(3, 1), win(1, 1, { matches: 5, minutes: 450 }))).toBe('jump');
  });

  it('needs the window before to hold 180 minutes before calling anything a jump', () => {
    expect(hotFormVia(win(3, 1), win(0, 0, { matches: 2, minutes: 120 }))).toBeNull();
    expect(hotFormVia(win(3, 1), null)).toBeNull();
  });

  it('needs 3 games and 270 minutes in the window', () => {
    expect(hotFormVia(win(9, 0, { matches: 2, minutes: 180 }), win(0, 0))).toBeNull();
    expect(hotFormVia(win(6, 0, { matches: 4, minutes: 269 }), win(0, 0))).toBeNull();
    expect(hotFormVia(win(6, 0, { matches: 3, minutes: 270 }), null)).toBe('output');
    expect(hotFormVia(null, win(0, 0))).toBeNull();
  });
});

describe('inFormBoard', () => {
  const players = [
    player('hot1', win(5, 2), win(4, 2)), // 1.75, was 1.5
    player('hot2', win(4, 1), win(1, 0)), // 1.25, was 0.25
    player('dipper', win(4, 2), win(7, 2)), // 1.5, was 2.25
    player('jumper', win(3, 1), win(0, 0)), // 1.0, was 0
    player('steady', win(3, 1), win(2, 1)), // 1.0, was 0.75: neither
    player('newcomer', win(3, 1), null), // 1.0 with nothing before: neither
    player('fresh', win(6, 0), win(1, 0, { matches: 1, minutes: 60 })), // 1.5, too little before to compare
    player('thin', win(9, 0, { matches: 2, minutes: 180 }), win(0, 0)),
    player('keeper', win(4, 3), win(0, 0), { roleGroup: 'GK' }),
    player('abroad', win(8, 0), win(0, 0), { leagueTier: 'other' }),
  ];

  it('lists only players on hot form, the highest goals + assists per 90 first', () => {
    const board = inFormBoard(players);
    expect(board.window).toBe('days30');
    // dipper and fresh are level on 1.5 and on six goals + assists; the name settles it.
    expect(board.leaders.map((l) => l.player.id)).toEqual(['hot1', 'dipper', 'fresh', 'hot2', 'jumper']);
    expect(board.leaders.map((l) => l.via)).toEqual(['output', 'output', 'output', 'output', 'jump']);
  });

  it('leaves out thin windows, keepers and players outside the big five', () => {
    const ids = inFormBoard(players).leaders.map((l) => l.player.id);
    for (const id of ['steady', 'newcomer', 'thin', 'keeper', 'abroad']) expect(ids).not.toContain(id);
  });

  it('carries the window before on the same measure, with the change', () => {
    const byId = new Map(inFormBoard(players).leaders.map((l) => [l.player.id, l]));
    const hot2 = byId.get('hot2')!;
    expect(hot2.per90).toBeCloseTo(1.25);
    expect(hot2.prevPer90).toBeCloseTo(0.25);
    expect(hot2.change).toBeCloseTo(1);
    expect(hot2.prev).toEqual({ matches: 4, minutes: 360, goals: 1, assists: 0, rating: 7 });

    expect(byId.get('dipper')!.change).toBeCloseTo(-0.75);
  });

  it('draws no marker when the window before is under 180 minutes, but keeps its numbers', () => {
    const fresh = inFormBoard(players).leaders.find((l) => l.player.id === 'fresh')!;
    expect(fresh.prevPer90).toBeNull();
    expect(fresh.change).toBeNull();
    expect(fresh.prev?.minutes).toBe(60);
  });

  it('has no window before for a player who did not play in it', () => {
    const board = inFormBoard([player('a', win(6, 0), null), player('b', win(6, 1), win(0, 0, { matches: 0, minutes: 0 }))]);
    expect(board.leaders.map((l) => l.prev)).toEqual([null, null]);
  });

  it('ends the shared scale on the next half above the longest bar or marker', () => {
    // Longest is dipper's window before: 2.25.
    expect(inFormBoard(players).scaleMax).toBe(2.5);
    expect(inFormBoard([player('a', win(5, 0), null)]).scaleMax).toBe(1.5);
    expect(inFormBoard([player('quiet', win(0, 0), win(0, 0))]).scaleMax).toBe(1);
  });

  it('keeps the top of the list when more qualify than fit', () => {
    const many = Array.from({ length: 14 }, (_, i) => player(`p${i}`, win(5 + i, 0), null));
    const board = inFormBoard(many);
    expect(board.leaders).toHaveLength(HOT_FORM.limit);
    expect(board.leaders[0].player.id).toBe('p13');
    expect(inFormBoard(many, 3).leaders.map((l) => l.player.id)).toEqual(['p13', 'p12', 'p11']);
  });

  it('is empty, on the 30-day window, when nobody is on hot form', () => {
    const board = inFormBoard([player('quiet', win(1, 0), win(1, 0))]);
    expect(board).toEqual({ window: 'days30', leaders: [], scaleMax: 1 });
  });
});

describe('the last-five fallback', () => {
  const run = (goals: number, assists: number, over: Partial<FormLine> = {}): FormLine => ({
    n: 5,
    matches: 5,
    minutes: 450,
    goals,
    assists,
    gaPer90: ((goals + assists) / 450) * 90,
    avgRating: 7.2,
    ratingDelta: 0,
    lastMatchDate: '2026-12-06',
    ...over,
  });
  const old = [
    player('five', null, null, { form5: run(4, 1) }),
    player('four', null, null, { form5: run(2, 2) }),
    player('three', null, null, { form5: run(2, 1) }),
    player('short', null, null, { form5: run(5, 0, { matches: 3, minutes: 250 }) }),
    player('stale', null, null, { form5: run(6, 0, { lastMatchDate: '2026-10-01' }) }),
    player('keeper', null, null, { form5: run(4, 0), roleGroup: 'GK' }),
  ];

  it('is used when the data has no 30-day windows, with nothing to compare against', () => {
    const board = inFormBoard(old);
    expect(board.window).toBe('last5');
    expect(board.leaders.map((l) => l.player.id)).toEqual(['five', 'four']);
    expect(board.leaders.every((l) => l.prev === null && l.prevPer90 === null && l.change === null)).toBe(true);
    expect(board.leaders[0].per90).toBeCloseTo(1);
    expect(board.scaleMax).toBe(1);
  });

  it('needs four games, 270 minutes, a recent game and 4 goals + assists', () => {
    const ids = inFormLeaders(old).map((l) => l.player.id);
    for (const id of ['three', 'short', 'stale', 'keeper']) expect(ids).not.toContain(id);
  });
});
