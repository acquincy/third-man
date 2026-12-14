import { describe, expect, it } from 'vitest';
import { HEADLINE_BY_GROUP, METRICS_BY_ID, RADAR_BY_GROUP, ROUNDS_BY_GROUP, metric } from '../catalog';
import {
  attemptsFrom,
  finishingPerShot,
  npShots,
  npxg,
  npxgIsEstimated,
  per90,
  PENALTY_XG,
  rateWithMin,
  shotConversion,
  shotsOnTargetPct,
} from '../derived';
import { possessionFactor, possessionShare, weightedPossession } from '../possession';
import { POS_GROUPS } from '../types';
import { makePlayer } from './helpers';

describe('derived numbers', () => {
  it('per90 refuses missing data and zero minutes', () => {
    expect(per90(9, 810)).toBe(1);
    expect(per90(null, 810)).toBeNull();
    expect(per90(3, 0)).toBeNull();
  });

  it('estimates npxG from penalties taken when FotMob has no figure', () => {
    const { line } = makePlayer({ line: { xg: 5, npxg: null, penAtt: 2, penGoals: 1 } });
    expect(npxg(line)).toBeCloseTo(5 - 2 * PENALTY_XG);
    expect(npxgIsEstimated(line)).toBe(true);
  });

  it('falls back to penalty goals when penalties taken are unknown (UCL feeds)', () => {
    const { line } = makePlayer({ line: { xg: 3, npxg: null, penAtt: null, penGoals: 1, shots: 20 } });
    expect(npxg(line)).toBeCloseTo(3 - PENALTY_XG);
    expect(npShots(line)).toBe(19);
  });

  it('back-calculates attempts and gates rates on them', () => {
    expect(attemptsFrom(57, 79.2)).toBeCloseTo(71.97, 1);
    expect(attemptsFrom(0, 0)).toBe(0);
    expect(rateWithMin(60, 14, 15)).toBeNull();
    expect(rateWithMin(60, 15, 15)).toBe(60);
  });

  it('turns shots into accuracy rates, penalties left out, above a minimum', () => {
    const { line } = makePlayer({ line: { goals: 6, penGoals: 2, penAtt: 3, shots: 23, sot: 10, npxg: 3 } });
    // 4 non-penalty goals from 20 non-penalty shots.
    expect(shotConversion(line, 10)).toBeCloseTo(20);
    expect(finishingPerShot(line, 10)).toBeCloseTo(0.05);
    // The two scored penalties leave both sides: 8 of 21.
    expect(shotsOnTargetPct(line, 10)).toBeCloseTo((8 / 21) * 100);
    expect(shotConversion(line, 21)).toBeNull();
    expect(finishingPerShot(line, 21)).toBeNull();
    expect(shotsOnTargetPct(line, 22)).toBeNull();
  });

  it('gives no accuracy rate without the numbers behind it', () => {
    const { line: noShots } = makePlayer({ line: { goals: 0, shots: 0, sot: 0, npxg: 0 } });
    expect(shotConversion(noShots, 0)).toBeNull();
    expect(shotsOnTargetPct(noShots, 0)).toBeNull();
    expect(finishingPerShot(noShots, 0)).toBeNull();
    const { line: unpublished } = makePlayer({ line: { goals: 3, shots: 20, sot: null, npxg: null, xg: null } });
    expect(shotConversion(unpublished, 10)).toBeCloseTo(15);
    expect(shotsOnTargetPct(unpublished, 10)).toBeNull();
    expect(finishingPerShot(unpublished, 10)).toBeNull();
  });
});

describe('possession adjustment', () => {
  it('is neutral at 50% and boosts high-possession sides', () => {
    expect(possessionFactor(0.5)).toBe(1);
    expect(possessionFactor(0.65)).toBeCloseTo(1.4286, 3);
    expect(possessionFactor(0.35)).toBeCloseTo(0.769, 3);
  });

  it('clamps extremes and never invents an adjustment', () => {
    expect(possessionFactor(0.9)).toBeCloseTo(possessionFactor(0.7));
    expect(possessionFactor(0.1)).toBeCloseTo(possessionFactor(0.33));
    expect(possessionFactor(null)).toBe(1);
    expect(possessionShare(61.7)).toBeCloseTo(0.617);
  });

  it('weights possession by minutes across clubs', () => {
    expect(weightedPossession([{ poss: 0.6, minutes: 900 }, { poss: 0.4, minutes: 300 }])).toBeCloseTo(0.55);
    expect(weightedPossession([{ poss: null, minutes: 900 }])).toBeNull();
  });

  it('applies to defensive volume only', () => {
    const p = makePlayer({ minutes: 900, poss: 0.65, line: { tackles: 20, interceptions: 10, recoveries: 50 } });
    expect(metric('tklIntPadj').value(p.line, { poss: p.poss })).toBeCloseTo(3 * 1.4286, 3);
    expect(metric('lbp').possAdjusted).toBeFalsy();
  });
});

describe('the catalog', () => {
  it('judges every group only on scored, existing metrics', () => {
    for (const group of POS_GROUPS) {
      for (const id of ROUNDS_BY_GROUP[group]) {
        expect(METRICS_BY_ID[id], `${group}:${id}`).toBeDefined();
        expect(METRICS_BY_ID[id].displayOnly, `${group}:${id}`).toBeFalsy();
      }
      for (const id of [...RADAR_BY_GROUP[group], ...HEADLINE_BY_GROUP[group]]) {
        expect(METRICS_BY_ID[id], `${group}:${id}`).toBeDefined();
      }
    }
  });

  it('never repeats a round within a group', () => {
    for (const group of POS_GROUPS) {
      expect(new Set(ROUNDS_BY_GROUP[group]).size).toBe(ROUNDS_BY_GROUP[group].length);
    }
  });

  it('keeps team results and raw goal counts out of every round', () => {
    const banned = ['goals', 'goalContrib', 'assists', 'rating', 'ppm', 'plusMinus90', 'onOff', 'cleanSheets', 'savePct'];
    for (const group of POS_GROUPS) {
      for (const id of banned) expect(ROUNDS_BY_GROUP[group]).not.toContain(id);
    }
  });

  it('measures shot quality without penalties and with a minimum', () => {
    const def = metric('npxgPerShot');
    const enough = makePlayer({ line: { shots: 13, penAtt: 3, npxg: 1.5 } });
    const tooFew = makePlayer({ line: { shots: 12, penAtt: 3, npxg: 1.5 } });
    expect(def.value(enough.line, { poss: null })).toBeCloseTo(0.15);
    expect(def.value(tooFew.line, { poss: null })).toBeNull();
  });
});
