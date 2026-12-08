import { describe, expect, it } from 'vitest';
import haaland from '../__fixtures__/player-haaland.json';
import grimaldo from '../__fixtures__/player-grimaldo.json';
import hakimi from '../__fixtures__/player-hakimi.json';
import odegaard from '../__fixtures__/player-odegaard.json';
import raya from '../__fixtures__/player-raya.json';
import rice from '../__fixtures__/player-rice.json';
import saka from '../__fixtures__/player-saka.json';
import vandijk from '../__fixtures__/player-vandijk.json';
import { resolvePositionProfile, UnknownPositionKeyError } from '../positions';

const resolve = (fixture: { positionDescription: unknown }) =>
  resolvePositionProfile(fixture.positionDescription as never, { strict: true });

describe('resolvePositionProfile on real FotMob data', () => {
  it('puts Saka with the wingers, not the midfielders', () => {
    const p = resolve(saka)!;
    expect(p.primary).toBe('W');
    expect(p.secondary).toBeNull();
    expect(p.label).toBe('Right Winger');
  });

  it('separates centre-backs from full-backs', () => {
    expect(resolve(vandijk)!.primary).toBe('CB');
    expect(resolve(hakimi)!.primary).toBe('FB');
  });

  it('counts wing-back and full-back appearances together', () => {
    // Grimaldo: LB 18, LWB 28, LM 2.
    const p = resolve(grimaldo)!;
    expect(p.primary).toBe('FB');
    expect(p.shares.FB).toBeCloseTo(46 / 48);
  });

  it('records a real secondary position', () => {
    // Ødegaard: DM 1 + CM 24 = 25, AM 23.
    const p = resolve(odegaard)!;
    expect(p.primary).toBe('CM');
    expect(p.secondary).toBe('AM');
  });

  it('maps the other groups', () => {
    expect(resolve(rice)!.primary).toBe('CM');
    expect(resolve(raya)!.primary).toBe('GK');
    expect(resolve(haaland)!.primary).toBe('ST');
  });
});

describe('resolvePositionProfile rules', () => {
  const desc = (positions: Array<[string, number, boolean?]>) => ({
    positions: positions.map(([key, occurences, isMainPosition = false]) => ({
      strPos: { key, label: key },
      occurences,
      isMainPosition,
    })),
  });

  it('sums occurrences per group', () => {
    const p = resolvePositionProfile(desc([['rightback', 10], ['right_wing_back', 8], ['centerback', 3, true]]))!;
    expect(p.primary).toBe('FB');
    expect(p.secondary).toBeNull(); // CB is 3/21 = 14%
  });

  it('breaks ties toward the main position', () => {
    const p = resolvePositionProfile(desc([['centermidfielder', 10], ['centerattackingmidfielder', 10, true]]))!;
    expect(p.primary).toBe('AM');
    expect(p.secondary).toBe('CM');
  });

  it('lets an override win and keeps the reason', () => {
    const p = resolvePositionProfile(desc([['centermidfielder', 20, true]]), {
      override: { group: 'AM', note: 'plays as a 10' },
    })!;
    expect(p.primary).toBe('AM');
    expect(p.source).toBe('override');
    expect(p.note).toBe('plays as a 10');
  });

  it('throws on unknown keys in strict mode and skips them otherwise', () => {
    const raw = desc([['sweeperkeeper', 5], ['striker', 3]]);
    expect(() => resolvePositionProfile(raw, { strict: true })).toThrow(UnknownPositionKeyError);
    expect(resolvePositionProfile(raw)!.primary).toBe('ST');
  });

  it('falls back when FotMob lists nothing', () => {
    const p = resolvePositionProfile({ positions: [] }, { fallback: 'CB' })!;
    expect(p.primary).toBe('CB');
    expect(p.source).toBe('fallback');
    expect(resolvePositionProfile({ positions: [] })).toBeNull();
  });
});
