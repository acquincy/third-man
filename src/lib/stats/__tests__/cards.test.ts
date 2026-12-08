import { describe, expect, it } from 'vitest';
import { archetypeFor, rarityFor, skillScores, strengthsAndWeaknesses, type SkillScore } from '../cards';
import { poolForGroup } from '../percentiles';
import { makePlayer, spread } from './helpers';

const skill = (name: SkillScore['skill'], pct: number): SkillScore => ({ skill: name, name, pct });

describe('rarityFor', () => {
  it('steps up at the tuned cuts', () => {
    expect(rarityFor(49)).toBe('base');
    expect(rarityFor(50)).toBe('rare');
    expect(rarityFor(62)).toBe('elite');
    expect(rarityFor(72)).toBe('icon');
  });

  it('keeps unscored and low-sample players at Base', () => {
    expect(rarityFor(null)).toBe('base');
    expect(rarityFor(90, false)).toBe('base');
  });
});

describe('archetypeFor', () => {
  it('reads the two best skills', () => {
    const skills = [skill('carrying', 95), skill('creation', 88), skill('scoring', 40)];
    expect(archetypeFor('W', skills)).toBe('Creative dribbler');
    expect(archetypeFor('ST', [skill('scoring', 90), skill('aerial', 80), skill('creation', 30)])).toBe(
      'Penalty-box target'
    );
  });

  it('falls back to the best skill alone when the second does not stand out', () => {
    const skills = [skill('carrying', 95), skill('creation', 30), skill('scoring', 20)];
    expect(archetypeFor('W', skills)).toBe('Dribbler');
  });

  it('gives no label when nothing is above the median or data is thin', () => {
    expect(archetypeFor('W', [skill('carrying', 45), skill('creation', 30), skill('scoring', 20)])).toBeNull();
    expect(archetypeFor('W', [skill('carrying', 95), skill('creation', 90)])).toBeNull();
  });
});

describe('skill scores and standings', () => {
  // 40 wingers whose dribbling and goals both run from low to high.
  const field = spread(40, 'W', (_i, t) => ({
    goals: Math.round(t * 12),
    dribblesWon: Math.round(t * 40),
    dribblePct: 30 + t * 40,
    xa: 4 - t * 3.5,
    chancesCreated: Math.round(30 - t * 25),
  }));
  const pool = poolForGroup(field, 'W');

  it('averages percentiles within a skill and sorts strongest first', () => {
    const star = makePlayer({
      group: 'W',
      line: { goals: 1, dribblesWon: 40, dribblePct: 70, xa: 0.5, chancesCreated: 5 },
    });
    const scores = skillScores(star, pool);
    expect(scores[0].skill).toBe('carrying');
    expect(scores[0].name).toBe('Carrying');
    expect(scores[0].pct).toBeGreaterThan(90);
    const creation = scores.find((s) => s.skill === 'creation');
    expect(creation!.pct).toBeLessThan(15);
  });

  it('splits strengths and weaknesses at the median', () => {
    const star = makePlayer({
      group: 'W',
      line: { goals: 1, dribblesWon: 40, dribblePct: 70, xa: 0.5, chancesCreated: 5 },
    });
    const { strengths, weaknesses } = strengthsAndWeaknesses(star, pool);
    expect(strengths.length).toBeGreaterThan(0);
    expect(strengths.every((s) => s.pct >= 50)).toBe(true);
    expect(strengths.map((s) => s.metric.id)).toContain('dribbles');
    expect(weaknesses.length).toBeGreaterThan(0);
    expect(weaknesses.every((s) => s.pct < 50)).toBe(true);
  });
});
