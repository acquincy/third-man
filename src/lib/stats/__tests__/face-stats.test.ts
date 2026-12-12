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
import type { PosGroup } from '../types';
import { makePlayer, spread } from './helpers';

const pctOf = (stats: FaceStat[], id: string) => stats.find((s) => s.id === id)!.pct;

describe('face slots', () => {
  it('prints the FC outfield order, with pressing in the pace slot', () => {
    expect(FACE_SLOTS_OUTFIELD.map((s) => s.label)).toEqual(['PRS', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']);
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
    expect(face.map((s) => s.label)).toEqual(['PRS', 'SHO', 'PAS', 'DRI', 'DEF', 'PHY']);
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
