import { describe, expect, it } from 'vitest';
import {
  buildPeerPool,
  computePercentileRank,
  leagueTier,
  minMinutesFor,
  percentileIn,
  poolForGroup,
  roleScore,
  tierFor,
} from '../percentiles';
import { makePlayer, spread } from './helpers';

describe('computePercentileRank', () => {
  const peers = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  it('ranks with midpoint ties', () => {
    expect(computePercentileRank(10, peers)).toBe(94); // (9 + 0.5) / 10 * 99
    expect(computePercentileRank(1, peers)).toBe(5);
    expect(computePercentileRank(5.5, peers)).toBe(50);
  });

  it('flips for lower-is-better stats', () => {
    expect(computePercentileRank(1, peers, true)).toBe(94);
  });

  it('returns null for tiny or degenerate pools', () => {
    expect(computePercentileRank(3, [3])).toBeNull();
    expect(computePercentileRank(0, [...Array(19).fill(0), 1])).toBeNull();
    expect(computePercentileRank(null, peers)).toBeNull();
  });
});

describe('tiers and thresholds', () => {
  it('only calls the top 10% elite', () => {
    expect(tierFor(90)).toBe('elite');
    expect(tierFor(89)).toBe('strong');
    expect(tierFor(75)).toBe('strong');
    expect(tierFor(30)).toBe('average');
    expect(tierFor(29)).toBe('weak');
    expect(tierFor(null)).toBe('none');
  });

  it('raises the minutes bar as the season goes on', () => {
    expect(minMinutesFor(14)).toBe(405);
    expect(minMinutesFor(2)).toBe(270);
    expect(minMinutesFor(38)).toBe(1125);
    expect(minMinutesFor(60)).toBe(1350);
    expect(minMinutesFor(6, 'ucl')).toBe(180);
    expect(minMinutesFor(13, 'ucl')).toBe(405);
  });

  it('knows the big five', () => {
    expect(leagueTier(47)).toBe('big5');
    expect(leagueTier(536)).toBe('other');
    expect(leagueTier(null)).toBe('other');
  });
});

describe('peer pools', () => {
  it('only includes qualified players in the right group', () => {
    const wingers = spread(25, 'W', (i) => ({ dribblesWon: i }));
    const lowMinutes = makePlayer({ group: 'W', minutes: 200, line: { dribblesWon: 99 } });
    const striker = makePlayer({ group: 'ST', line: { dribblesWon: 50 } });
    const pool = buildPeerPool([...wingers, lowMinutes, striker], ['W']);
    expect(pool.size).toBe(25);
    expect(Math.max(...pool.distributions.dribbles)).toBeCloseTo((24 / 900) * 90);
  });

  it('widens a thin position to its neighbour and says so', () => {
    const ams = spread(8, 'AM', (i) => ({ xa: i }));
    const wingers = spread(20, 'W', (i) => ({ xa: i }));
    const pool = poolForGroup([...ams, ...wingers], 'AM');
    expect(pool.merged).toBe(true);
    expect(pool.groups).toEqual(['AM', 'W']);
    expect(pool.size).toBe(28);
    expect(poolForGroup([...ams, ...wingers], 'W').merged).toBe(false);
  });

  it('ranks a player who is not in the pool against it', () => {
    const pool = buildPeerPool(spread(21, 'W', (i) => ({ xa: i })), ['W']);
    const newcomer = makePlayer({ group: 'W', minutes: 200, line: { xa: 10 } }); // 4.5 xA per 90
    expect(percentileIn(pool, 'xa', newcomer)).toBe(99);
  });
});

describe('roleScore', () => {
  it('averages within skills before across them', () => {
    // A centre-back who is top of the pool on everything gets a near-99 score.
    const cbs = spread(30, 'CB', (i) => ({
      aerialsWon: i * 2,
      aerialPct: 40 + i,
      tackles: i,
      interceptions: i,
      dribbledPast: 30 - i,
      clearances: i * 3,
      lbp: i * 4,
      longWon: i * 2,
      longPct: 50,
      passWon: 500 + i * 10,
      passPct: 70 + i / 2,
      npxg: i / 10,
    }));
    const pool = buildPeerPool(cbs, ['CB']);
    expect(roleScore(cbs[29], pool)).toBeGreaterThanOrEqual(95);
    expect(roleScore(cbs[0], pool)).toBeLessThanOrEqual(5);
  });

  it('needs at least four skills of data', () => {
    const wingers = spread(25, 'W', (i) => ({ xa: i }));
    const pool = buildPeerPool(wingers, ['W']);
    expect(roleScore(wingers[10], pool)).toBeNull();
  });
});
