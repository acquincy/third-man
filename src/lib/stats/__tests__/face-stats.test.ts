import { describe, expect, it } from 'vitest';
import grimaldo from '../__fixtures__/player-grimaldo.json';
import haaland from '../__fixtures__/player-haaland.json';
import hakimi from '../__fixtures__/player-hakimi.json';
import odegaard from '../__fixtures__/player-odegaard.json';
import raya from '../__fixtures__/player-raya.json';
import rice from '../__fixtures__/player-rice.json';
import saka from '../__fixtures__/player-saka.json';
import vandijk from '../__fixtures__/player-vandijk.json';
import yamal from '../__fixtures__/player-yamal.json';
import {
  FACE_SLOTS_GK,
  FACE_SLOTS_OUTFIELD,
  METRICS_BY_ID,
  RANKED_METRIC_IDS,
  faceSlotsFor,
} from '../catalog';
import {
  OUTFIELD_GROUPS,
  faceStatGroups,
  faceStats,
  rawFaceStats,
  signatureSkills,
  type FaceStat,
  type SkillScore,
} from '../cards';
import { statLineFromPlayerPage } from '../fotmob';
import { buildPeerPool, poolForGroup } from '../percentiles';
import type { PosGroup, StatLine } from '../types';
import { makePlayer, spread } from './helpers';

const pctOf = (stats: FaceStat[], id: string) => stats.find((s) => s.id === id)!.pct;

describe('face slots', () => {
  it('prints the FC outfield order, with accuracy in the pace slot', () => {
    expect(FACE_SLOTS_OUTFIELD.map((s) => s.label)).toEqual(['ACC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']);
    expect(FACE_SLOTS_OUTFIELD[0]).toMatchObject({ id: 'acc', label: 'ACC', name: 'Accuracy' });
    expect(FACE_SLOTS_OUTFIELD.map((s) => s.id)).not.toContain('prs');
    expect(FACE_SLOTS_GK.map((s) => s.label)).toEqual(['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'PAS']);
    expect(faceSlotsFor('GK')).toBe(FACE_SLOTS_GK);
    expect(faceSlotsFor('CB')).toBe(FACE_SLOTS_OUTFIELD);
  });

  it('only uses catalog metrics that pools rank', () => {
    for (const slot of [...FACE_SLOTS_OUTFIELD, ...FACE_SLOTS_GK]) {
      expect(slot.metrics.length).toBeGreaterThan(0);
      for (const id of slot.metrics) {
        expect(METRICS_BY_ID[id], id).toBeDefined();
        expect(RANKED_METRIC_IDS).toContain(id);
      }
    }
  });

  it('builds ACC from rates only, as two skills: shooting accuracy and passing accuracy', () => {
    const acc = FACE_SLOTS_OUTFIELD[0];
    expect(acc.metrics).toEqual(['conversion', 'sotPct', 'finishingPerShot', 'passPct', 'longPct']);
    const defs = acc.metrics.map((id) => METRICS_BY_ID[id]);
    expect(defs.every((d) => d.kind === 'rate')).toBe(true);
    expect(defs.map((d) => d.skill)).toEqual(['scoring', 'scoring', 'scoring', 'security', 'security']);
    // The new measures are shown and ranked but never decide a VS round.
    for (const id of ['conversion', 'sotPct', 'finishingPerShot', 'longPct']) {
      expect(METRICS_BY_ID[id].displayOnly, id).toBe(true);
    }
  });

  it('keeps pressing out of the card face but in the judged skills', () => {
    expect(FACE_SLOTS_OUTFIELD.flatMap((s) => s.metrics)).not.toContain('possWonF3');
    expect(METRICS_BY_ID.possWonF3.skill).toBe('pressing');
    expect(RANKED_METRIC_IDS).toContain('possWonF3');
  });

  it('ranks keepers among keepers and everyone else across the outfield', () => {
    expect(faceStatGroups('GK')).toEqual(['GK']);
    expect(faceStatGroups('ST')).toEqual(OUTFIELD_GROUPS);
    expect(OUTFIELD_GROUPS).not.toContain('GK');
    expect(OUTFIELD_GROUPS).toHaveLength(6);
  });
});

describe('faceStats', () => {
  // 30 strikers who shoot a lot and defend little, 30 centre-backs the other way round.
  const strikers = spread(30, 'ST', (_i, t) => ({
    goals: Math.round(4 + t * 10),
    npxg: 4 + t * 8,
    touchesOppBox: Math.round(80 + t * 80),
    tackles: Math.round(3 + t * 5),
    interceptions: Math.round(1 + t * 3),
    clearances: Math.round(2 + t * 6),
  }));
  const centreBacks = spread(30, 'CB', (_i, t) => ({
    goals: Math.round(t * 3),
    npxg: t * 2.5,
    touchesOppBox: Math.round(5 + t * 20),
    tackles: Math.round(15 + t * 15),
    interceptions: Math.round(10 + t * 10),
    clearances: Math.round(40 + t * 40),
  }));
  const outfield = buildPeerPool([...strikers, ...centreBacks], [...OUTFIELD_GROUPS]);

  it('gives a striker a high SHO and a low DEF across the outfield', () => {
    const face = faceStats(strikers[29], outfield);
    expect(face.map((s) => s.label)).toEqual(['ACC', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']);
    expect(pctOf(face, 'sho')).toBeGreaterThan(90);
    expect(pctOf(face, 'def')!).toBeLessThan(50);
    expect(face.find((s) => s.id === 'sho')!.value).toBe(String(pctOf(face, 'sho')));
  });

  it('keeps the best-scoring centre-back modest on SHO, unlike his position pool', () => {
    const best = centreBacks[29];
    const amongCentreBacks = faceStats(best, poolForGroup(centreBacks, 'CB'));
    const acrossOutfield = faceStats(best, outfield);
    expect(pctOf(amongCentreBacks, 'sho')).toBeGreaterThan(90);
    expect(pctOf(acrossOutfield, 'sho')!).toBeLessThan(60);
    expect(pctOf(acrossOutfield, 'def')).toBeGreaterThan(90);
  });

  it('lists a slot’s metrics one skill at a time', () => {
    const face = faceStats(strikers[29], outfield);
    // SHO: scoring (npg), chanceGetting (npxg, boxTouches); npxgPerShot has no shots, so drops out.
    expect(face.find((s) => s.id === 'sho')!.parts.map((p) => p.metric.id)).toEqual(['npg', 'npxg', 'boxTouches']);
    expect(face.find((s) => s.id === 'phy')!.parts).toEqual([]);
  });

  it('prints a dash for a slot with no data', () => {
    const face = faceStats(strikers[10], outfield);
    const phy = face.find((s) => s.id === 'phy')!;
    expect(phy.pct).toBeNull();
    expect(phy.value).toBe('–');
  });

  it('averages within a skill before averaging skills', () => {
    // DRI = mean(carrying, security). Carrying has two metrics; security has one.
    const field = spread(40, 'W', (_i, t) => ({
      dribblesWon: Math.round(t * 40),
      dribblePct: 30 + t * 40,
      dispossessed: Math.round(60 - t * 50),
      touches: 1500,
    }));
    const pool = buildPeerPool(field, [...OUTFIELD_GROUPS]);
    const top = field[39];
    const dri = pctOf(faceStats(top, pool), 'dri')!;
    // Top on all three metrics: the slot sits at the top whichever way it is averaged.
    expect(dri).toBeGreaterThan(95);

    // Best dribbler, worst ball security: carrying ~98 and security ~1 give about 50, not ~66.
    const mixed = makePlayer({ group: 'W', line: { dribblesWon: 40, dribblePct: 70, dispossessed: 60, touches: 1500 } });
    const mixedDri = pctOf(faceStats(mixed, pool), 'dri')!;
    expect(mixedDri).toBeGreaterThanOrEqual(45);
    expect(mixedDri).toBeLessThanOrEqual(55);
  });
});

describe('ACC (accuracy)', () => {
  const ctx = { poss: null };
  const value = (id: string, line: Partial<StatLine>) =>
    METRICS_BY_ID[id].value(makePlayer({ line }).line, ctx);

  it('measures shots without penalties', () => {
    // 7 goals, 5 of them penalties, from 21 shots: 2 from 16 in open play.
    const taker = { goals: 7, penGoals: 5, penAtt: 5, shots: 21, sot: 11, npxg: 1.2 };
    expect(value('conversion', taker)).toBeCloseTo(12.5);
    // On target: the five scored penalties leave both sides, 6 of 16.
    expect(value('sotPct', taker)).toBeCloseTo(37.5);
    expect(value('finishingPerShot', taker)).toBeCloseTo((2 - 1.2) / 16);
  });

  it('never ranks a handful of shots', () => {
    const oneFromOne = { goals: 1, shots: 1, sot: 1, npxg: 0.1 };
    const nine = { goals: 3, shots: 9, sot: 6, npxg: 1 };
    const ten = { goals: 3, shots: 10, sot: 6, npxg: 1 };
    for (const id of ['conversion', 'sotPct', 'finishingPerShot']) {
      expect(value(id, oneFromOne), id).toBeNull();
      expect(value(id, nine), id).toBeNull();
      expect(value(id, ten), id).not.toBeNull();
    }
    // Penalties do not buy a sample: 12 shots, 3 of them penalties, is 9.
    expect(value('conversion', { goals: 4, penGoals: 3, penAtt: 3, shots: 12, sot: 6, npxg: 1 })).toBeNull();
    expect(value('conversion', { goals: 0, shots: 0, sot: 0, npxg: 0 })).toBeNull();
  });

  it('needs a pass sample for either passing rate', () => {
    // 200 of 250 passes: under the 300 minimum, so 40 long balls do not count on their own.
    expect(value('passPct', { passWon: 200, passPct: 80, longWon: 20, longPct: 50 })).toBeNull();
    expect(value('longPct', { passWon: 200, passPct: 80, longWon: 20, longPct: 50 })).toBeNull();
    // 400 of 500 passes; 10 of 20 long balls is too few, 20 of 40 is enough.
    expect(value('longPct', { passWon: 400, passPct: 80, longWon: 10, longPct: 50 })).toBeNull();
    expect(value('longPct', { passWon: 400, passPct: 80, longWon: 20, longPct: 50 })).toBe(50);
  });

  // 40 forwards whose finishing runs from wasteful to clinical on the same 40 shots, and 40
  // centre-backs who barely shoot and whose passing runs from loose to tidy.
  const forwards = spread(40, 'ST', (_i, t) => ({
    shots: 40,
    goals: Math.round(2 + t * 10),
    sot: Math.round(10 + t * 14),
    npxg: 6,
  }));
  const centreBacks = spread(40, 'CB', (_i, t) => ({
    shots: 3,
    sot: 1,
    goals: 0,
    npxg: 0.2,
    passWon: 600,
    passPct: 80 + t * 15,
    longWon: 30,
    longPct: 35 + t * 30,
  }));
  const pool = buildPeerPool([...forwards, ...centreBacks], [...OUTFIELD_GROUPS]);
  const accOf = (p: (typeof forwards)[number]) => faceStats(p, pool).find((s) => s.id === 'acc')!;

  it('puts a clinical finisher above a wasteful one, whatever the volume', () => {
    const clinical = accOf(forwards[39]);
    const wasteful = accOf(forwards[0]);
    expect(clinical.pct!).toBeGreaterThan(90);
    expect(wasteful.pct!).toBeLessThan(10);
    expect(clinical.parts.map((p) => p.metric.id)).toEqual(['conversion', 'sotPct', 'finishingPerShot']);

    // Twice the shots for the same rates is the same accuracy: ACC is not a volume stat.
    const { line } = forwards[39];
    const busier = makePlayer({
      group: 'ST',
      line: { shots: line.shots! * 2, goals: line.goals * 2, sot: line.sot! * 2, npxg: line.npxg! * 2 },
    });
    expect(Math.abs(accOf(busier).pct! - clinical.pct!)).toBeLessThanOrEqual(1);
  });

  it('reads a defender with no shots to speak of on his passing alone', () => {
    const tidy = accOf(centreBacks[39]);
    const loose = accOf(centreBacks[0]);
    expect(tidy.parts.map((p) => p.metric.id)).toEqual(['passPct', 'longPct']);
    expect(tidy.pct!).toBeGreaterThan(90);
    expect(loose.pct!).toBeLessThan(10);
    expect(tidy.value).toBe(String(tidy.pct));
  });

  it('counts shooting and passing once each', () => {
    // Best finisher in the pool on all three shooting rates, worst passer on the one he has.
    const { line } = forwards[39];
    const mixed = makePlayer({
      group: 'ST',
      line: { shots: line.shots, goals: line.goals, sot: line.sot, npxg: line.npxg, passWon: 300, passPct: 70 },
    });
    const acc = accOf(mixed);
    // (shooting ~98 + passing ~0) / 2, not (98 × 3 + 0) / 4.
    expect(acc.pct!).toBeGreaterThanOrEqual(45);
    expect(acc.pct!).toBeLessThanOrEqual(55);
    expect(acc.parts.map((p) => p.metric.id)).toEqual(['conversion', 'passPct', 'sotPct', 'finishingPerShot']);
  });

  it('prints a dash when neither shots nor passes reach a sample', () => {
    const bitPart = makePlayer({ group: 'W', line: { shots: 4, goals: 2, sot: 3, npxg: 0.3, passWon: 90, passPct: 90 } });
    const acc = accOf(bitPart);
    expect(acc.pct).toBeNull();
    expect(acc.value).toBe('–');
    expect(acc.parts).toEqual([]);
  });
});

describe('face stats on real FotMob players', () => {
  type Fixture = { statsSection: unknown; shotmap: unknown };
  const ctxOf = (fixture: Fixture, name: string, group: PosGroup, leagueId: number) =>
    makePlayer({
      name,
      group,
      leagueId,
      poss: null,
      minutes: 1000,
      line: statLineFromPlayerPage(fixture.statsSection as never, fixture.shotmap as never, {
        comp: `league:${leagueId}`,
        minutes: 1000,
        apps: 12,
        teamIds: [1],
      }),
    });

  const players = {
    haaland: ctxOf(haaland, 'Haaland', 'ST', 47),
    saka: ctxOf(saka, 'Saka', 'W', 47),
    yamal: ctxOf(yamal, 'Yamal', 'W', 87),
    odegaard: ctxOf(odegaard, 'Odegaard', 'AM', 47),
    rice: ctxOf(rice, 'Rice', 'CM', 47),
    hakimi: ctxOf(hakimi, 'Hakimi', 'FB', 53),
    grimaldo: ctxOf(grimaldo, 'Grimaldo', 'FB', 87),
    vandijk: ctxOf(vandijk, 'Van Dijk', 'CB', 47),
  };
  const pool = buildPeerPool(Object.values(players), [...OUTFIELD_GROUPS]);

  it('reads Haaland as a shooter, not a defender', () => {
    const face = faceStats(players.haaland, pool);
    expect(pctOf(face, 'sho')!).toBeGreaterThan(pctOf(face, 'def')!);
  });

  it('gives every outfield fixture an ACC', () => {
    for (const p of Object.values(players)) {
      const acc = faceStats(p, pool)[0];
      expect(acc.id, p.name).toBe('acc');
      expect(acc.pct, p.name).not.toBeNull();
    }
  });

  it('reads Van Dijk as a defender and a physical presence', () => {
    const face = faceStats(players.vandijk, pool);
    expect(pctOf(face, 'def')!).toBeGreaterThan(pctOf(face, 'sho')!);
    expect(pctOf(face, 'phy')!).toBeGreaterThan(pctOf(face, 'sho')!);
  });

  it('gives a keeper the six keeper slots', () => {
    const keeper = ctxOf(raya, 'Raya', 'GK', 47);
    const face = faceStats(keeper, buildPeerPool([keeper], ['GK']));
    expect(face.map((s) => s.label)).toEqual(['DIV', 'HAN', 'KIC', 'REF', 'SPD', 'PAS']);
    // A pool of one ranks nothing.
    expect(face.every((s) => s.pct === null && s.value === '–')).toBe(true);
  });
});

describe('rawFaceStats', () => {
  it('fills the six slots with season figures and no percentiles', () => {
    const face = rawFaceStats({ apps: 21, minutes: 1834, goals: 14, assists: 5, rating: 7.512, potm: 3 });
    expect(face.map((s) => s.label)).toEqual(['APP', 'MIN', 'GLS', 'AST', 'RAT', 'POTM']);
    expect(face.map((s) => s.value)).toEqual(['21', '1,834', '14', '5', '7.51', '3']);
    expect(face.every((s) => s.pct === null)).toBe(true);
  });

  it('prints a dash for what is unknown', () => {
    const face = rawFaceStats({ apps: 0, minutes: 0, goals: 0, assists: 0, rating: null, potm: null });
    expect(face.find((s) => s.id === 'rat')!.value).toBe('–');
    expect(face.find((s) => s.id === 'potm')!.value).toBe('–');
  });
});

describe('signatureSkills', () => {
  const skill = (name: SkillScore['skill'], pct: number): SkillScore => ({ skill: name, name, pct });

  it('keeps up to three elite skills, strongest first, with a ring from 97', () => {
    const picked = signatureSkills([
      skill('creation', 91),
      skill('carrying', 98),
      skill('scoring', 89),
      skill('pressing', 95),
      skill('security', 92),
    ]);
    expect(picked.map((s) => s.skill)).toEqual(['carrying', 'pressing', 'security']);
    expect(picked.map((s) => s.plus)).toEqual([true, false, false]);
  });

  it('gives nothing when no skill is elite', () => {
    expect(signatureSkills([skill('creation', 89), skill('carrying', 70)])).toEqual([]);
  });
});
