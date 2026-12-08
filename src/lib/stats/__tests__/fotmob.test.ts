import { describe, expect, it } from 'vitest';
import grimaldo from '../__fixtures__/player-grimaldo.json';
import raya from '../__fixtures__/player-raya.json';
import vandijk from '../__fixtures__/player-vandijk.json';
import yamal from '../__fixtures__/player-yamal.json';
import { matchLogFromRecent, shotsFromShotmap, statLineFromPlayerPage } from '../fotmob';
import { npGoals, npShots, npxg } from '../derived';

const lineOf = (fixture: { statsSection: unknown; shotmap: unknown }, comp: `league:${number}`) =>
  statLineFromPlayerPage(fixture.statsSection as never, fixture.shotmap as never, {
    comp,
    minutes: 1000,
    apps: 12,
    teamIds: [1],
  });

describe('statLineFromPlayerPage', () => {
  it('reads goals, penalties and non-penalty xG', () => {
    const s = lineOf(yamal, 'league:87');
    expect(s.goals).toBe(12);
    expect(s.penGoals).toBe(1);
    expect(s.npxg).toBeCloseTo(7.48);
    expect(s.shots).toBe(81);
    expect(s.penAtt).toBe(3); // the trimmed shot map keeps every penalty
    expect(npGoals(s)).toBe(11);
    expect(npShots(s)).toBe(78);
  });

  it('exposes a penalty-heavy scorer', () => {
    const s = lineOf(grimaldo, 'league:87');
    expect(s.goals).toBe(7);
    expect(s.penGoals).toBe(5);
    expect(npGoals(s)).toBe(2);
    expect(npxg(s)).toBeCloseTo(0.96);
  });

  it('records zero penalty goals when the block omits them', () => {
    expect(lineOf(vandijk, 'league:47').penGoals).toBe(0);
  });

  it('reads aerials, duels and defending for a centre-back', () => {
    const s = lineOf(vandijk, 'league:47');
    expect(s.aerialsWon).toBe(57);
    expect(s.aerialPct).toBeCloseTo(79.2);
    expect(s.clearances).toBe(96);
    expect(s.lbp).toBe(196);
    expect(s.dispossessed).toBe(0);
  });

  it('reads goalkeeping', () => {
    const s = lineOf(raya, 'league:47');
    expect(s.goalsPrevented).toBeCloseTo(0.59);
    expect(s.highClaims).toBe(19);
    expect(s.sweeper).toBe(14);
    expect(s.savePct).toBeCloseTo(73.2);
    expect(s.longPct).toBeCloseTo(38.1);
  });
});

describe('shotsFromShotmap', () => {
  it('flags penalties and maps outcomes', () => {
    const shots = shotsFromShotmap(grimaldo.shotmap as never);
    const pens = shots.filter((s) => s.isPen);
    expect(pens).toHaveLength(5);
    expect(pens.every((s) => s.outcome === 'Goal')).toBe(true);
    expect(pens[0].xg).toBeCloseTo(0.79, 1);
  });
});

describe('matchLogFromRecent', () => {
  it('normalises ratings and dates', () => {
    const log = matchLogFromRecent(yamal.recentMatches as never);
    expect(log[0]).toMatchObject({ compId: 87, goals: 1, minutes: 62, potm: true, rating: 8.5 });
    expect(log[0].date).toBe('2026-12-02T20:30:00.000Z');
    const unrated = matchLogFromRecent([{ ...(yamal.recentMatches[0] as object), ratingProps: { rating: '0' } } as never]);
    expect(unrated[0].rating).toBeNull();
  });
});
