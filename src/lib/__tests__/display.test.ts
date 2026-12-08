import { describe, expect, it } from 'vitest';
import { DISPLAY_METRICS, formatMetric, metricValue } from '../metrics';
import { buildClaim } from '../poster';
import { METRICS_BY_ID, emptyStatLine, tierFor, type StatLine } from '../stats';
import type { MetricEvaluation, Player } from '../../types/player';

function playerWith(line: Partial<StatLine>, poss: number | null = 0.65): Player {
  const full = { ...emptyStatLine('league:47'), ...line } as StatLine;
  const ctx = {
    id: '1',
    name: 'Test Player',
    shortName: 'Player',
    pos: { primary: 'FB', secondary: null, shares: { FB: 1 }, label: 'Left-Back', source: 'fotmob' },
    leagueId: 47,
    line: full,
    poss,
    minMinutes: 405,
  } as Player['ctx'];
  return { line: full, ctx } as Player;
}

const evaluation = (id: string, percentile: number | null): MetricEvaluation => ({
  metric: METRICS_BY_ID[id],
  value: 1,
  formattedValue: '1',
  percentile,
  peerMedian: null,
  peerCount: 100,
  tier: tierFor(percentile),
});

describe('metric display', () => {
  // Grimaldo-style line: 7 goals, 5 of them penalties, from 21 shots.
  const taker = playerWith({ minutes: 900, goals: 7, penGoals: 5, penAtt: 5, shots: 21, tackles: 30, interceptions: 20 });

  it('shot conversion leaves penalties out of goals and shots', () => {
    const value = metricValue(taker, DISPLAY_METRICS.conversion, 'per90');
    expect(value).toBeCloseTo((2 / 16) * 100, 5);
    expect(formatMetric(value, DISPLAY_METRICS.conversion, 'per90')).toBe('12.5%');
  });

  it('totals show the real count; only the per-90 value is possession-adjusted', () => {
    const def = METRICS_BY_ID.tklIntPadj;
    expect(metricValue(taker, def, 'total')).toBe(50);
    expect(formatMetric(50, def, 'total')).toBe('50');
    // 65% possession → factor 0.5 / 0.35
    expect(metricValue(taker, def, 'per90')).toBeCloseTo(5 * (0.5 / 0.35), 5);
  });

  it('a rate is the same in both modes', () => {
    const p = playerWith({ minutes: 900, passWon: 400, passPct: 88.1 });
    const def = METRICS_BY_ID.passPct;
    expect(metricValue(p, def, 'total')).toBe(metricValue(p, def, 'per90'));
  });
});

describe('profile claim', () => {
  it('says "Top X%" only from the 90th percentile', () => {
    expect(buildClaim([evaluation('xa', 96)], 'big-5 wingers')).toMatchObject({
      kicker: 'Top 4%',
      line: 'of big-5 wingers for expected assists',
    });
    expect(buildClaim([evaluation('xa', 82)], 'big-5 wingers')?.kicker).toBe('Ahead of 82%');
    expect(buildClaim([evaluation('xa', 69)], 'big-5 wingers')).toBeNull();
  });

  it('never claims on context stats, fewer-is-better stats or a low sample', () => {
    expect(buildClaim([evaluation('goals', 99), evaluation('dispPer100', 99)], 'big-5 wingers')).toBeNull();
    expect(buildClaim([evaluation('xa', 99)], 'big-5 wingers', false)).toBeNull();
  });
});
