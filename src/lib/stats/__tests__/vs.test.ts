import { describe, expect, it } from 'vitest';
import { CROSS_GROUP_ROUNDS, ROUNDS_BY_GROUP } from '../catalog';
import { buildPeerPool } from '../percentiles';
import type { StatLine } from '../types';
import { IncompatibleMatchupError, referenceGroups, roundsFor, scoreVs } from '../vs';
import { makePlayer, spread } from './helpers';

/** A full winger line where every round has data; `k` scales the player up or down. */
function wingerLine(k: number): Partial<StatLine> {
  return {
    goals: Math.round(6 * k),
    penGoals: 0,
    penAtt: 0,
    shots: Math.round(40 * k),
    xg: 5 * k,
    npxg: 5 * k,
    xa: 4 * k,
    chancesCreated: Math.round(25 * k),
    dribblesWon: Math.round(30 * k),
    touchesOppBox: Math.round(60 * k),
    possWonF3: Math.round(8 * k),
    tackles: Math.round(10 * k),
    interceptions: Math.round(4 * k),
  };
}

const wingerPool = spread(41, 'W', (_, t) => wingerLine(0.2 + t * 1.6));
const pool = buildPeerPool(wingerPool, ['W']);

describe('scoreVs', () => {
  it('scores identical players as all draws, dead level', () => {
    const a = makePlayer({ name: 'Ann Alpha', line: wingerLine(1) });
    const b = makePlayer({ name: 'Bo Beta', line: wingerLine(1) });
    const r = scoreVs(a, b, pool);
    expect(r.score).toEqual({ a: 0, b: 0, draws: ROUNDS_BY_GROUP.W.length, voided: 0 });
    expect(r.verdict.headline).toBe('Dead level');
    expect(r.verdict.winner).toBeNull();
  });

  it('gives a clean sweep to the clearly better player', () => {
    const a = makePlayer({ name: 'Ann Alpha', line: wingerLine(1.6) });
    const b = makePlayer({ name: 'Bo Beta', line: wingerLine(0.6) });
    const r = scoreVs(a, b, pool);
    expect(r.score.a).toBe(ROUNDS_BY_GROUP.W.length);
    expect(r.verdict.headline).toBe('Alpha clears');
    expect(r.verdict.line).toMatch(/^Alpha wins on /);
  });

  it('calls small gaps a draw instead of a win', () => {
    const a = makePlayer({ line: { ...wingerLine(1), xa: 4.0 } });
    const b = makePlayer({ line: { ...wingerLine(1), xa: 4.15 } }); // under 5% apart
    const xa = scoreVs(a, b, pool).rounds.find((r) => r.metric.id === 'xa')!;
    expect(xa.outcome).toBe('draw');
  });

  it('decides on rates, so more minutes cannot buy a win', () => {
    // Same per-90 output; B has played twice as long.
    const a = makePlayer({ minutes: 900, line: wingerLine(1) });
    const b = makePlayer({ minutes: 1800, line: wingerLine(2) });
    const r = scoreVs(a, b, pool);
    expect(r.score.a).toBe(0);
    expect(r.score.b).toBe(0);
  });

  it('voids a round when the sample is too small and leaves it out of the score', () => {
    const line = { ...wingerLine(1), shots: 12, penAtt: 3 }; // 9 non-penalty shots
    const a = makePlayer({ group: 'ST', line });
    const b = makePlayer({ group: 'ST', line: { ...wingerLine(1.2), shots: 40 } });
    const stPool = buildPeerPool(spread(30, 'ST', (_, t) => wingerLine(0.2 + t)), ['ST']);
    const r = scoreVs(a, b, stPool);
    const quality = r.rounds.find((x) => x.metric.id === 'npxgPerShot')!;
    expect(quality.outcome).toBe('void');
    expect(quality.voidReason).toBe('sample');
    expect(r.score.voided).toBeGreaterThanOrEqual(1);
    expect(r.score.a + r.score.b + r.score.draws + r.score.voided).toBe(r.rounds.length);
  });

  it('splits the verdict by skill when both players win something', () => {
    const a = makePlayer({ name: 'Lamine Yamal', line: { ...wingerLine(1), xa: 7, chancesCreated: 50 } });
    const b = makePlayer({ name: 'Antonio Nusa', line: { ...wingerLine(1), goals: 12, npxg: 9, touchesOppBox: 110 } });
    const r = scoreVs(a, b, pool);
    expect(r.verdict.line).toBe('Yamal creates more; Nusa gets into better chances.');
  });

  it('marks an under-threshold player as an early read and never "clears"', () => {
    const a = makePlayer({ name: 'Ann Alpha', minutes: 300, line: wingerLine(0.53) });
    const b = makePlayer({ name: 'Bo Beta', line: wingerLine(0.6) });
    const r = scoreVs(a, b, pool);
    expect(r.verdict.provisional).toBe(true);
    expect(r.verdict.headline).toMatch(/^Early read: /);
  });

  it('flags cross-league comparisons', () => {
    const a = makePlayer({ leagueId: 47, line: wingerLine(1) });
    const b = makePlayer({ leagueId: 536, line: wingerLine(1.1) });
    expect(scoreVs(a, b, pool).verdict.crossLeague).toBe(true);
  });

  it('reports draws in the detail line', () => {
    const a = makePlayer({ name: 'Ann Alpha', line: { ...wingerLine(1.4), xa: 4 } });
    const b = makePlayer({ name: 'Bo Beta', line: { ...wingerLine(1), xa: 4 } });
    const r = scoreVs(a, b, pool);
    expect(r.verdict.detail).toBe(`Leads ${r.score.a} of ${r.rounds.length} rounds, 1 drawn`);
  });
});

describe('which rounds a pairing uses', () => {
  it('uses the group list for like-for-like', () => {
    expect(roundsFor('CB', 'CB')).toEqual(ROUNDS_BY_GROUP.CB);
  });

  it('keeps the shared rounds and tops up from the common set', () => {
    const wAm = roundsFor('W', 'AM');
    expect(wAm.slice(0, 5)).toEqual(['npg', 'npxg', 'xa', 'dribbles', 'possWonF3']);
    expect(wAm).toHaveLength(CROSS_GROUP_ROUNDS.length);
    expect(new Set(wAm).size).toBe(wAm.length);
    // A centre-back and a striker share only aerial duels.
    expect(roundsFor('CB', 'ST')).toEqual(['aerialsWon', ...CROSS_GROUP_ROUNDS.slice(0, 7)]);
  });

  it('refuses goalkeeper against outfielder', () => {
    expect(() => roundsFor('GK', 'ST')).toThrow(IncompatibleMatchupError);
  });

  it('ranks cross-position pairs on one shared pool', () => {
    const a = makePlayer({ group: 'W' });
    const b = makePlayer({ group: 'AM' });
    expect(referenceGroups(a, b)).toEqual(['W', 'AM']);
    expect(referenceGroups(a, makePlayer({ group: 'W' }))).toEqual(['W']);
  });
});
