import { describe, expect, it } from 'vitest';
import yamal from '../__fixtures__/player-yamal.json';
import { allCompsLine, computeForm, MATCH_LOG_CAP, windowForm } from '../form';
import { matchLogFromRecent } from '../fotmob';
import { bigChancesMissed, finishingStories, formStories, keeperStories, penaltyReliant, unluckyCreators } from '../stories';
import type { MatchLogEntry } from '../types';
import { makePlayer } from './helpers';

const SEASON = '2026-07-01T00:00:00Z';
const BARCA = 8634;

function match(over: Partial<MatchLogEntry>): MatchLogEntry {
  return {
    matchId: Math.random(),
    date: '2026-10-01T18:00:00Z',
    compId: 87,
    compName: 'LaLiga',
    teamId: BARCA,
    opponent: 'X',
    home: true,
    homeScore: 1,
    awayScore: 0,
    minutes: 90,
    goals: 0,
    assists: 0,
    yellow: 0,
    red: 0,
    rating: 7,
    potm: false,
    onBench: false,
    played: true,
    lineupPosId: null,
    ...over,
  };
}

describe('computeForm', () => {
  it('leaves internationals out unless they are asked for', () => {
    const log = [
      match({ date: '2026-11-15T19:00:00Z', teamId: 6720, compName: 'UEFA Nations League A', intl: true, goals: 2 }),
      match({ date: '2026-11-08T19:00:00Z', goals: 1 }),
      match({ date: '2026-11-01T19:00:00Z', goals: 0 }),
    ];
    const club = computeForm(log, 5, { seasonStart: SEASON });
    expect(club.matches).toBe(2);
    expect(club.goals).toBe(1);
    const all = computeForm(log, 5, { seasonStart: SEASON, includeInternational: true });
    expect(all.matches).toBe(3);
    expect(all.goals).toBe(3);
  });

  it('uses the most recent club matches from the real log', () => {
    const log = matchLogFromRecent(yamal.recentMatches as never);
    const form = computeForm(log, 5, { seasonStart: SEASON, clubTeamId: BARCA });
    expect(form.matches).toBe(5);
    expect(form.lastMatchDate).toBe('2026-12-02T20:30:00.000Z');
    // Nations League games for Spain are excluded by the club filter.
    const withIntl = computeForm(log, 24, { seasonStart: SEASON, clubTeamId: BARCA, includeInternational: true });
    const clubOnly = computeForm(log, 24, { seasonStart: SEASON, clubTeamId: BARCA });
    expect(withIntl.matches).toBeGreaterThan(clubOnly.matches);
  });

  it('skips friendlies, bench appearances and last season', () => {
    const log = [
      match({ date: '2026-11-01T18:00:00Z', goals: 1 }),
      match({ date: '2026-11-08T18:00:00Z', compName: 'Club Friendlies', goals: 3 }),
      match({ date: '2026-11-15T18:00:00Z', onBench: true, played: false, minutes: 0 }),
      match({ date: '2026-05-20T18:00:00Z', goals: 2 }),
    ];
    const form = computeForm(log, 5, { seasonStart: SEASON });
    expect(form.matches).toBe(1);
    expect(form.goals).toBe(1);
    expect(form.gaPer90).toBeNull(); // 90 minutes is too few
  });

  it('compares recent rating with the season average', () => {
    const log = Array.from({ length: 6 }, (_, i) =>
      match({ date: `2026-11-0${i + 1}T18:00:00Z`, rating: 8, goals: 1 })
    );
    const form = computeForm(log, 5, { seasonStart: SEASON }, 7.2);
    expect(form.avgRating).toBe(8);
    expect(form.ratingDelta).toBeCloseTo(0.8);
    expect(form.gaPer90).toBeCloseTo(1);
  });
});

describe('allCompsLine', () => {
  it('totals club matches across competitions', () => {
    const log = [
      match({ goals: 1, compName: 'LaLiga' }),
      match({ goals: 2, assists: 1, compName: 'Champions League', compId: 42, potm: true }),
      match({ compName: 'Club Friendlies', goals: 5 }),
    ];
    const line = allCompsLine(log, { seasonStart: SEASON });
    expect(line).toMatchObject({ apps: 2, goals: 3, assists: 1, potm: 1, truncated: false });
    expect(line.byComp).toEqual({ LaLiga: 1, 'Champions League': 1 });
  });

  it('flags a capped log that does not reach the season start', () => {
    const log = Array.from({ length: MATCH_LOG_CAP }, () => match({ date: '2026-10-01T18:00:00Z' }));
    expect(allCompsLine(log, { seasonStart: SEASON }).truncated).toBe(true);
  });
});

describe('stories', () => {
  type Options = NonNullable<Parameters<typeof makePlayer>[0]>;
  const forward = (line: Options['line'], over: Options = {}) =>
    makePlayer({ group: 'ST', ...over, line: { shots: 30, penAtt: 0, penGoals: 0, ...line } });

  it('finds hot and cold finishers only on a real sample', () => {
    const hot = forward({ goals: 10, npxg: 7.4 });
    const tooFewShots = forward({ goals: 10, npxg: 6, shots: 19 });
    const cold = forward({ goals: 2, npxg: 4.6 });
    const { hot: hots, cold: colds } = finishingStories([hot, tooFewShots, cold]);
    expect(hots.map((s) => s.playerId)).toEqual([hot.id]);
    expect(hots[0].stat).toBe('+2.6');
    expect(colds.map((s) => s.playerId)).toEqual([cold.id]);
  });

  it('ignores players under the minutes threshold', () => {
    const p = forward({ goals: 10, npxg: 5 }, { minutes: 300 });
    expect(finishingStories([p]).hot).toHaveLength(0);
  });

  it('finds unlucky creators and big-chance missers', () => {
    const creator = makePlayer({ line: { xa: 3.4, assists: 0 } });
    const unluckyButSmall = makePlayer({ line: { xa: 2.9, assists: 0 } });
    expect(unluckyCreators([creator, unluckyButSmall]).map((s) => s.playerId)).toEqual([creator.id]);
    const misser = forward({ bigChancesMissed: 5, npxg: 4, goals: 3 });
    const fewMisses = forward({ bigChancesMissed: 4 });
    expect(bigChancesMissed([misser, fewMisses]).map((s) => s.playerId)).toEqual([misser.id]);
  });

  it('rates keepers on goals prevented with enough shots faced', () => {
    const wall = makePlayer({ group: 'GK', line: { goalsPrevented: 6.6, saves: 29, goalsConceded: 9 } });
    const sieve = makePlayer({ group: 'GK', line: { goalsPrevented: -2.2, saves: 35, goalsConceded: 12 } });
    const quiet = makePlayer({ group: 'GK', line: { goalsPrevented: 3, saves: 20, goalsConceded: 9 } });
    const { wall: walls, sieve: sieves } = keeperStories([wall, sieve, quiet]);
    expect(walls.map((s) => s.playerId)).toEqual([wall.id]);
    expect(sieves.map((s) => s.playerId)).toEqual([sieve.id]);
  });

  it('flags penalty reliance at 35% of six or more goals', () => {
    const reliant = forward({ goals: 7, penGoals: 5 });
    const fiveGoals = forward({ goals: 5, penGoals: 4 });
    const balanced = forward({ goals: 10, penGoals: 3 });
    expect(penaltyReliant([reliant, fiveGoals, balanced]).map((s) => s.playerId)).toEqual([reliant.id]);
  });

  it('finds risers and sliders with enough recent minutes', () => {
    const base = { n: 5, matches: 5, minutes: 420, goals: 1, assists: 0, gaPer90: 0.2, avgRating: 7, lastMatchDate: null };
    const riser = { ...makePlayer(), form: { ...base, ratingDelta: 0.5 } };
    const slider = { ...makePlayer(), form: { ...base, ratingDelta: -0.6 } };
    const shortStint = { ...makePlayer(), form: { ...base, minutes: 250, ratingDelta: 1 } };
    const { risers, sliders } = formStories([riser, slider, shortStint]);
    expect(risers.map((s) => s.playerId)).toEqual([riser.id]);
    expect(sliders.map((s) => s.playerId)).toEqual([slider.id]);
  });
});

describe('windowForm', () => {
  const UNTIL = '2026-12-08T12:00:00Z';
  const log = [
    match({ date: '2026-12-06T18:00:00Z', goals: 1, assists: 1, rating: 8 }),
    match({ date: '2026-11-20T18:00:00Z', goals: 1, rating: 7 }),
    match({ date: '2026-11-01T18:00:00Z', goals: 2, rating: 9 }), // 37 days back: the window before
    match({ date: '2026-11-25T18:00:00Z', teamId: 6720, intl: true, goals: 3 }),
    match({ date: '2026-11-28T18:00:00Z', onBench: true, minutes: 0 }),
  ];

  it('counts club matches in the last n days', () => {
    const f = windowForm(log, UNTIL, 30, { seasonStart: SEASON });
    expect(f).toEqual({ matches: 2, minutes: 180, goals: 2, assists: 1, avgRating: 7.5 });
  });

  it('can look at the window before the current one', () => {
    const f = windowForm(log, UNTIL, 30, { seasonStart: SEASON }, 30);
    expect(f.matches).toBe(1);
    expect(f.goals).toBe(2);
  });

  it('is empty with no matches in the window', () => {
    const f = windowForm(log, '2027-03-01T00:00:00Z', 30, { seasonStart: SEASON });
    expect(f).toEqual({ matches: 0, minutes: 0, goals: 0, assists: 0, avgRating: null });
  });
});
