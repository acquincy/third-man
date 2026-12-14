import { beforeAll, describe, expect, it, vi } from 'vitest';
import { emptyStatLine, type CompKey, type StatLine } from '../../lib/stats';
import type { IndexPayload, PlayerIndexEntry } from '../../types/player';
import {
  canRankAgainstBig5,
  combineLines,
  getFilterMetadata,
  getPlayerById,
  getPlayers,
  loadDataset,
  otherCompsView,
  peerLabelFor,
  poolFor,
  resolveVsScope,
  scoreMatchup,
  sharedScopeKinds,
  viewForKind,
  viewIn,
} from '../playerRepository';

const COLS = Object.keys(emptyStatLine('all')).filter((k) => k !== 'comp') as IndexPayload['statCols'];
const PL_CLUB = 1;
const ERE_CLUB = 2;
const UCL_ONLY_CLUB = 3;

function pack(comp: CompKey, line: Partial<StatLine>) {
  const full = { ...emptyStatLine(comp), penGoals: 0, penAtt: 0, ...line } as StatLine;
  return COLS.map((col) => (full[col] ?? null) as number | number[] | null);
}

function entry(
  id: number,
  name: string,
  leagueId: number | null,
  lines: PlayerIndexEntry['lines'],
  teamId = PL_CLUB
): PlayerIndexEntry {
  return {
    id,
    name,
    slug: name.toLowerCase().replace(/\s+/g, '-'),
    birthDate: '2000-01-01',
    country: 'ENG',
    teamId,
    leagueId,
    pos: { primary: 'W', secondary: null, shares: { W: 1 }, label: 'Right Winger', source: 'fotmob' },
    headshot: false,
    injured: false,
    lines,
    allx: lines.all ? { potm: 1, truncated: false, byComp: { 'Premier League': 10 } } : null,
    form5: null,
  };
}

function comp(id: number, name: string, kind: 'league' | 'ucl', tier: 'big5' | 'other' | null, teamMatches: Record<string, number>) {
  return {
    id,
    name,
    short: name,
    country: 'X',
    kind,
    tier,
    seasonLabel: '2026/2027',
    seasonId: 1,
    seasonStart: '2026-07-01',
    teamMatches,
    teamPoss: Object.fromEntries(Object.keys(teamMatches).map((team) => [team, 0.5])),
  };
}

// 30 Premier League wingers (the first five also played in the Champions League), one
// Eredivisie winger, and one winger whose club is only covered through the Champions League.
const players: PlayerIndexEntry[] = [];
for (let i = 0; i < 30; i++) {
  const lines: PlayerIndexEntry['lines'] = {
    'league:47': pack('league:47', { teamIds: [PL_CLUB], minutes: 900, apps: 10, goals: i, assists: 2 }),
    all: pack('all', { teamIds: [PL_CLUB], minutes: 1200, apps: 14, goals: i + 1, assists: 3 }),
  };
  if (i < 5) lines.ucl = pack('ucl', { teamIds: [PL_CLUB], minutes: 300, apps: 4, goals: i, assists: 1 });
  players.push(entry(100 + i, `League Winger ${i}`, 47, lines));
}
players.push(
  entry(
    200,
    'Dutch Winger',
    57,
    {
      'league:57': pack('league:57', { teamIds: [ERE_CLUB], minutes: 1000, apps: 12, goals: 8, assists: 4 }),
      all: pack('all', { teamIds: [ERE_CLUB, 99], minutes: 1100, apps: 13, goals: 9, assists: 4 }),
    },
    ERE_CLUB
  )
);
players.push(
  entry(
    300,
    'Cup Winger',
    null,
    {
      ucl: pack('ucl', { teamIds: [UCL_ONLY_CLUB], minutes: 120, apps: 2, goals: 1, assists: 0 }),
      all: pack('all', { teamIds: [UCL_ONLY_CLUB], minutes: 120, apps: 2, goals: 1, assists: 0 }),
    },
    UCL_ONLY_CLUB
  )
);

const index: IndexPayload = {
  schema: 1,
  season: '2026-27',
  generatedAt: '2026-12-08T00:00:00Z',
  source: 'test',
  statCols: COLS,
  comps: {
    '47': comp(47, 'Premier League', 'league', 'big5', { [PL_CLUB]: 14 }),
    '57': comp(57, 'Eredivisie', 'league', 'other', { [ERE_CLUB]: 15 }),
    '42': comp(42, 'Champions League', 'ucl', null, { [PL_CLUB]: 5, [UCL_ONLY_CLUB]: 5 }),
  },
  teams: {
    [PL_CLUB]: { name: 'London FC', color: null, compIds: [47, 42] },
    [ERE_CLUB]: { name: 'Dutch FC', color: null, compIds: [57] },
    [UCL_ONLY_CLUB]: { name: 'Cup FC', color: null, compIds: [42] },
  },
  players,
};

const byId = (id: number) => getPlayerById(String(id))!;

beforeAll(async () => {
  vi.stubGlobal('fetch', async () => ({ ok: true, status: 200, json: async () => index }));
  await loadDataset();
});

describe('competition views', () => {
  it('gives a player with no league line a Champions League default view', () => {
    const cup = byId(300);
    expect(cup.comp).toBe('ucl');
    expect(cup.league).toBe('Champions League');
    expect(cup.squad).toBe('Cup FC');
    expect(cup.scopes).toEqual(['ucl', 'all']);
  });

  it('builds a Champions League view with its own minutes bar and no league', () => {
    const base = byId(100);
    expect(base.comp).toBe('league:47');
    expect(base.minMinutes).toBe(405);
    const ucl = viewIn(base, 'ucl')!;
    expect(ucl.minutes).toBe(300);
    expect(ucl.minMinutes).toBe(180);
    expect(ucl.ctx.leagueId).toBeNull();
    expect(ucl.compLabel).toBe('Champions League');
    // Still filed under their own league.
    expect(ucl.league).toBe('Premier League');
    expect(viewIn(byId(110), 'ucl')).toBeNull();
  });

  it('never ranks all competitions', () => {
    const all = viewIn(byId(100), 'all')!;
    expect(all.qualified).toBe(true);
    expect(poolFor(all).size).toBe(0);
    const { result } = scoreMatchup(all, viewIn(byId(101), 'all')!);
    expect(result.score).toMatchObject({ a: 0, b: 0, draws: 0 });
    expect(result.rounds.every((r) => r.outcome === 'void')).toBe(true);
  });
});

describe('league and Champions League combined', () => {
  const line = (comp: CompKey, part: Partial<StatLine>): StatLine => ({ ...emptyStatLine(comp), ...part }) as StatLine;

  it('adds counts, re-weights rates by attempts and weights the rating by minutes', () => {
    const merged = combineLines([
      line('league:47', { minutes: 900, apps: 10, goals: 6, tackles: 9, passWon: 80, passPct: 80, rating: 7 }),
      line('ucl', { minutes: 300, apps: 4, goals: 2, tackles: 3, passWon: 40, passPct: 50, rating: 8 }),
    ])!;
    expect(merged.comp).toBe('combined');
    expect(merged).toMatchObject({ minutes: 1200, apps: 14, goals: 8, tackles: 12, passWon: 120 });
    // 80 of 100 and 40 of 80: 120 of 180.
    expect(merged.passPct).toBeCloseTo(66.67, 1);
    expect(merged.rating).toBeCloseTo(7.25, 5);
  });

  it('lets the league rate stand in where the Champions League publishes nothing', () => {
    const merged = combineLines([
      line('league:47', { minutes: 900, apps: 10, aerialsWon: 9, aerialPct: 50 }),
      line('ucl', { minutes: 300, apps: 4, aerialsWon: null, aerialPct: null }),
    ])!;
    // 1 per 100 minutes in the league, carried over all 1,200.
    expect(merged.aerialsWon).toBeCloseTo(12, 5);
    expect(merged.aerialPct).toBe(50);
  });

  it('scores all competitions on the combined numbers', () => {
    const a = viewForKind(byId(104), 'all')!;
    const b = viewForKind(byId(103), 'all')!;
    expect(a.comp).toBe('combined');
    expect(a).toMatchObject({ minutes: 1200, matchesPlayed: 14, minMinutes: 585 });
    expect(a.line.goals).toBe(8);
    // Ranked among every Premier League winger's combined numbers.
    expect(poolFor(a).size).toBe(30);
    expect(peerLabelFor(a)).toBe('big-5 wingers');
    const { result } = scoreMatchup(a, b);
    expect(result.score.a + result.score.b + result.score.draws).toBeGreaterThan(0);
    // A player without Champions League minutes keeps their league numbers.
    expect(viewForKind(byId(110), 'all')!.line.minutes).toBe(900);
  });
});

describe('head-to-head scopes', () => {
  it('offers only the competitions both players have', () => {
    expect(sharedScopeKinds(byId(100), byId(101))).toEqual(['league', 'ucl', 'all']);
    expect(sharedScopeKinds(byId(100), byId(110))).toEqual(['league', 'all']);
    expect(sharedScopeKinds(byId(100), byId(300))).toEqual(['ucl', 'all']);
    expect(sharedScopeKinds(byId(110), byId(300))).toEqual(['all']);
  });

  it('falls back to the first shared competition', () => {
    expect(resolveVsScope(byId(100), byId(101), 'ucl')).toBe('ucl');
    expect(resolveVsScope(byId(100), byId(110), 'ucl')).toBe('league');
    expect(resolveVsScope(byId(100), byId(300), 'league')).toBe('ucl');
    expect(viewForKind(byId(300), 'league')).toBeNull();
  });
});

describe('filters and pools', () => {
  it('lists the big five, the other leagues, then the Champions League', () => {
    const meta = getFilterMetadata();
    expect(meta.leagues).toEqual(['Premier League', 'Eredivisie', 'Champions League']);
    expect(meta.squadsByLeague['Champions League']).toEqual(['Cup FC', 'London FC']);
    // With no league picked the club list is the big five's.
    expect(meta.squads).toEqual(['London FC']);
  });

  it('returns each competition as views of that competition', () => {
    expect(getPlayers().every((p) => p.leagueTier === 'big5')).toBe(true);
    expect(getPlayers({ league: 'Eredivisie' }).map((p) => p.name)).toEqual(['Dutch Winger']);
    const ucl = getPlayers({ league: 'Champions League' });
    expect(ucl).toHaveLength(6);
    expect(ucl.every((p) => p.comp === 'ucl')).toBe(true);
  });

  it('ranks a player outside the big five in their own league, or against the big five on request', () => {
    const dutch = byId(200);
    expect(canRankAgainstBig5(dutch)).toBe(true);
    expect(canRankAgainstBig5(byId(100))).toBe(false);
    expect(poolFor(dutch).size).toBe(1);
    const big5 = poolFor(dutch, 'big5');
    expect(big5.size).toBe(30);
    expect(peerLabelFor(dutch, big5, 'big5')).toBe('big-5 wingers');
    expect(peerLabelFor(dutch)).toMatch(/^Eredivisie /);
  });

  it('ranks a Champions League view among Champions League players', () => {
    const ucl = viewIn(byId(100), 'ucl')!;
    // Five qualify (300 min); the cup-only winger has 120 of the 180 needed.
    expect(poolFor(ucl).size).toBe(5);
    expect(peerLabelFor(ucl)).toMatch(/^Champions League /);
    expect(byId(300).qualified).toBe(false);
  });
});

describe('other competitions', () => {
  it('is what is left of all competitions without the league and the Champions League', () => {
    // League 10 games, all competitions 14: four cup games with one goal and one assist.
    const other = otherCompsView(byId(110))!;
    expect(other.compLabel).toBe('Other competitions');
    expect(other.line.apps).toBe(4);
    expect(other.line.goals).toBe(1);
    expect(other.line.assists).toBe(1);
    expect(other.minutes).toBe(300);
  });

  it('is empty when the league and the Champions League account for every game', () => {
    // 10 league and 4 Champions League games make up all 14.
    expect(otherCompsView(byId(100))).toBeNull();
  });

  it('leaves out players with games for another club', () => {
    // The Dutch winger's all-competitions games include one for a club outside his league line.
    expect(otherCompsView(byId(200))).toBeNull();
  });

  it('feeds the home boards for the big five', () => {
    const list = getPlayers({ scope: 'other' });
    expect(list).toHaveLength(25);
    expect(list.every((p) => p.compLabel === 'Other competitions')).toBe(true);
  });
});
