import { withBase } from '../lib/base';
import { registerTeamColors } from '../lib/clubColors';
import { splitPlayerName, squadNameFor } from '../lib/clubs';
import { headshotUrlFor } from '../lib/headshots';
import { GROUP_PLURAL, formatMetric, metricValue, radarLabel } from '../lib/metrics';
import {
  ALL_METRICS,
  BIG5_LEAGUE_IDS,
  RADAR_BY_GROUP,
  METRICS_BY_ID,
  UCL_ID,
  archetypeFor,
  buildPeerPool,
  faceStatGroups,
  faceStats,
  rawFaceStats,
  signatureSkills,
  buildVerdict,
  emptyStatLine,
  leagueTier,
  meetsThreshold,
  minMinutesFor,
  percentileIn,
  poolForGroup,
  rarityFor,
  referenceGroups,
  roleScore,
  scoreVs,
  skillScores,
  strengthsAndWeaknesses,
  type CompKey,
  type FaceStat,
  type MatchLogEntry,
  type PeerPool,
  type PlayerCtx,
  type PosGroup,
  type Rarity,
  type ShotEvent,
  type SignatureSkill,
  type SkillScore,
  type StatLine,
  type VsResult,
} from '../lib/stats';
import type {
  CompMeta,
  FilterMetadata,
  IndexPayload,
  PackedStatLine,
  Player,
  PlayerDetail,
  PlayerDetailPayload,
  PlayerFilterOptions,
  PlayerIndexEntry,
  ScopeKind,
  TeamMeta,
} from '../types/player';

/**
 * The app's only data source: the static FotMob build in /data/{season}/ (see
 * docs/data-pipeline.md). index.json holds every player and is loaded once; a player's match
 * log and shots are fetched on demand from players/{id}.json.
 *
 * A Player object is one player in one competition. dataset.players holds everybody's default
 * view (their league, or the Champions League when they have no league line); viewIn() gives
 * the same player in another competition.
 */

const SEASON_DIR = '2026-27';
const SEASON_LABEL = '2026/27';
const DATA_ROOT = `/data/${SEASON_DIR}`;
const UCL_KEY = String(UCL_ID);
/** Leagues outside the big five, in the order the filters list them. */
const OTHER_LEAGUE_ORDER: readonly number[] = [61, 57, 536, 130];

/** Every catalog metric is ranked, so the profile can show a percentile wherever one exists. */
const POOL_METRIC_IDS = ALL_METRICS.map((m) => m.id);

/** One player's identity and every competition line they have. */
interface Person {
  entry: PlayerIndexEntry;
  id: string;
  firstName: string;
  lastName: string;
  shortName: string;
  age: number | null;
  lines: Partial<Record<CompKey, StatLine>>;
  defaultComp: CompKey;
  scopes: CompKey[];
}

export interface Dataset {
  /** Everybody's default view. */
  players: Player[];
  byId: Map<string, Player>;
  comps: Record<string, CompMeta>;
  teams: Record<string, TeamMeta>;
  generatedAt: string;
}

interface Store extends Dataset {
  people: Map<string, Person>;
  /** Views by "id|comp", built on first use. */
  views: Map<string, Player>;
  /** Everybody with a line in a competition. */
  byComp: Map<CompKey, Player[]>;
}

let datasetPromise: Promise<Dataset> | null = null;
let store: Store | null = null;

function unpackLine(cols: IndexPayload['statCols'], row: PackedStatLine, comp: CompKey): StatLine {
  const line: Record<string, unknown> = { comp };
  for (let i = 0; i < cols.length; i++) line[cols[i]] = row[i] ?? null;
  return line as unknown as StatLine;
}

function ageOn(birthDate: string | null, now: Date): number | null {
  if (!birthDate) return null;
  const born = new Date(`${birthDate}T00:00:00Z`);
  if (Number.isNaN(born.getTime())) return null;
  let age = now.getUTCFullYear() - born.getUTCFullYear();
  const hadBirthday =
    now.getUTCMonth() > born.getUTCMonth() ||
    (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() >= born.getUTCDate());
  if (!hadBirthday) age -= 1;
  return age;
}

/** "Jr." and "III" are suffixes, not surnames. */
function shortNameOf(name: string, lastName: string): string {
  const parts = name.trim().split(/\s+/);
  const last = parts[parts.length - 1]?.toLowerCase() ?? '';
  if (parts.length > 1 && ['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv'].includes(last)) {
    return parts[parts.length - 2];
  }
  return lastName;
}

// ---- Competitions -------------------------------------------------------------------------

export function scopeKindOf(comp: CompKey): ScopeKind {
  return comp === 'ucl' ? 'ucl' : comp === 'all' || comp === 'combined' ? 'all' : 'league';
}

function leagueIdOf(comp: CompKey): number | null {
  return comp.startsWith('league:') ? Number(comp.slice('league:'.length)) : null;
}

/** "LaLiga", "Champions League", "All competitions". */
export function compLabelOf(comp: CompKey): string {
  const { comps } = loaded();
  if (comp === 'all') return 'All competitions';
  if (comp === 'combined') return COMBINED_LABEL;
  if (comp === 'ucl') return comps[UCL_KEY]?.name ?? 'Champions League';
  return comps[String(leagueIdOf(comp))]?.name ?? 'League';
}

/** A league's country as a FotMob nation code ("ENG", "ESP"), by its name; null when unknown. */
export function leagueCountryOf(leagueName: string): string | null {
  const comp = Object.values(loaded().comps).find((c) => c.name === leagueName && c.kind === 'league');
  return comp?.country ?? null;
}

/** The short code a card prints for a view's competition ("PL", "UCL"); the home league for all competitions. */
export function compShortOf(player: Pick<Player, 'comp' | 'leagueId'>): string {
  const { comps } = loaded();
  if (player.comp === 'ucl') return comps[UCL_KEY]?.short ?? 'UCL';
  const id = player.comp.startsWith('league:') ? leagueIdOf(player.comp) : player.leagueId;
  return comps[String(id)]?.short ?? '';
}

function buildPerson(entry: PlayerIndexEntry, index: IndexPayload, now: Date): Person | null {
  const lines: Partial<Record<CompKey, StatLine>> = {};
  for (const [key, row] of Object.entries(entry.lines)) {
    if (row) lines[key as CompKey] = unpackLine(index.statCols, row, key as CompKey);
  }
  const leagueKey: CompKey | null = entry.leagueId !== null ? `league:${entry.leagueId}` : null;
  const hasLeague = leagueKey !== null && Boolean(lines[leagueKey]) && Boolean(index.comps[String(entry.leagueId)]);
  // No league line means a club outside the covered leagues: the Champions League is all we have.
  const defaultComp: CompKey | null = hasLeague ? leagueKey : lines.ucl ? 'ucl' : null;
  if (!defaultComp) return null;

  const otherLeagues = (Object.keys(lines) as CompKey[])
    .filter((key) => key.startsWith('league:') && key !== defaultComp && index.comps[key.slice('league:'.length)])
    .sort((a, b) => (lines[b]?.minutes ?? 0) - (lines[a]?.minutes ?? 0));
  const scopes: CompKey[] = [defaultComp, ...otherLeagues];
  if (lines.ucl && defaultComp !== 'ucl') scopes.push('ucl');
  if (lines.all) scopes.push('all');

  const { firstName, lastName } = splitPlayerName(entry.name);
  return {
    entry,
    id: String(entry.id),
    firstName,
    lastName,
    shortName: shortNameOf(entry.name, lastName),
    age: ageOn(entry.birthDate, now),
    lines,
    defaultComp,
    scopes,
  };
}

function buildView(person: Person, comp: CompKey, data: Pick<Dataset, 'comps' | 'teams'>): Player | null {
  const line = person.lines[comp];
  if (!line) return null;
  const { entry } = person;
  const kind = scopeKindOf(comp);
  const defaultLine = person.lines[person.defaultComp]!;

  // The league the player is filed under: this view's own league, else their default one.
  const homeLeagueId = leagueIdOf(kind === 'league' ? comp : person.defaultComp) ?? UCL_ID;
  const homeLeague = data.comps[String(homeLeagueId)];
  const compMeta =
    kind === 'league' ? data.comps[String(homeLeagueId)] : kind === 'ucl' ? data.comps[UCL_KEY] : undefined;

  // The club these minutes were played for; FotMob's "current team" can be a club outside the
  // competition (a later transfer) or a national team. All competitions keeps the default club.
  const clubLine = kind === 'all' ? defaultLine : line;
  const clubId = clubLine.teamIds[0] ?? entry.teamId;
  const team = clubId !== null ? data.teams[String(clubId)] : undefined;
  const teamMatches = compMeta
    ? Math.max(0, ...line.teamIds.map((id) => compMeta.teamMatches[String(id)] ?? 0))
    : 0;
  const poss = compMeta && clubId !== null ? (compMeta.teamPoss[String(clubId)] ?? null) : null;
  // All competitions is never ranked, so it has no minutes bar.
  const minMinutes = kind === 'all' ? 0 : minMinutesFor(teamMatches, kind === 'ucl' ? 'ucl' : 'league');

  const ctx: PlayerCtx = {
    id: person.id,
    name: entry.name,
    shortName: person.shortName,
    pos: entry.pos,
    leagueId: kind === 'league' ? homeLeagueId : null,
    line,
    poss,
    minMinutes,
  };

  return {
    id: person.id,
    fotmobId: entry.id,
    name: entry.name,
    firstName: person.firstName,
    lastName: person.lastName,
    nationCode: entry.country ?? '',
    pos: entry.pos,
    roleGroup: entry.pos.primary,
    comp,
    compLabel:
      kind === 'all' ? 'All competitions' : (compMeta?.name ?? (kind === 'ucl' ? 'Champions League' : 'League')),
    scopes: person.scopes,
    squad: squadNameFor(team?.name),
    teamId: clubId,
    league: homeLeague?.name ?? 'Champions League',
    leagueId: homeLeagueId,
    leagueTier: leagueTier(homeLeagueId),
    age: person.age,
    minutes: line.minutes,
    matchesPlayed: line.apps,
    teamMatches,
    minMinutes,
    qualified: meetsThreshold(ctx),
    line,
    lines: person.lines,
    allx: entry.allx,
    form5: entry.form5,
    form30: entry.form30 ?? null,
    prev30: entry.prev30 ?? null,
    injured: entry.injured,
    headshotUrl: headshotUrlFor(entry.id, entry.headshot),
    ctx,
  };
}

function buildStore(index: IndexPayload): Store {
  const now = new Date();
  const teamColors: Record<string, string> = {};
  for (const team of Object.values(index.teams)) {
    if (team.color) teamColors[squadNameFor(team.name)] = team.color;
  }
  registerTeamColors(teamColors);

  const people = new Map<string, Person>();
  const views = new Map<string, Player>();
  const players: Player[] = [];
  for (const entry of index.players) {
    const person = buildPerson(entry, index, now);
    if (!person) continue;
    const view = buildView(person, person.defaultComp, index);
    if (!view) continue;
    people.set(person.id, person);
    views.set(`${person.id}|${person.defaultComp}`, view);
    players.push(view);
  }

  return {
    players,
    byId: new Map(players.map((p) => [p.id, p])),
    comps: index.comps,
    teams: index.teams,
    generatedAt: index.generatedAt,
    people,
    views,
    byComp: new Map(),
  };
}

/** Loads and caches the player index. */
export function loadDataset(): Promise<Dataset> {
  if (!datasetPromise) {
    datasetPromise = fetch(withBase(`${DATA_ROOT}/index.json`))
      .then((res) => {
        if (!res.ok) {
          throw new Error(
            `Player data is missing (${res.status}). Run "npm run data:pull" to download it.`
          );
        }
        return res.json() as Promise<IndexPayload>;
      })
      .then((index) => {
        store = buildStore(index);
        poolCache.clear();
        combinedCandidates.clear();
        otherCache.clear();
        roleScoreCache.clear();
        cardCache.clear();
        return store;
      })
      .catch((err) => {
        datasetPromise = null;
        throw err;
      });
  }
  return datasetPromise;
}

function loaded(): Store {
  if (!store) throw new Error('Player data has not loaded yet.');
  return store;
}

/** A player's default view. */
export function getPlayerById(id: string): Player | null {
  return loaded().byId.get(id) ?? null;
}

/** The default view of whichever view is passed in. */
export function defaultViewOf(player: Player): Player {
  return loaded().byId.get(player.id) ?? player;
}

/** The same player in another competition; null when they have no numbers there. */
export function viewIn(player: Player, comp: CompKey): Player | null {
  if (player.comp === comp) return player;
  const data = loaded();
  const key = `${player.id}|${comp}`;
  const cached = data.views.get(key);
  if (cached) return cached;
  const person = data.people.get(player.id);
  const view = person ? buildView(person, comp, data) : null;
  if (view) data.views.set(key, view);
  return view;
}

// ---- League + Champions League ------------------------------------------------------------

const COMBINED_LABEL = 'League + Champions League';

/** Success rates and the count of successes each is a share of. */
const RATE_PAIRS = [
  ['passPct', 'passWon'],
  ['longPct', 'longWon'],
  ['crossPct', 'crossWon'],
  ['dribblePct', 'dribblesWon'],
  ['aerialPct', 'aerialsWon'],
  ['duelPct', 'duelsWon'],
] as const satisfies ReadonlyArray<readonly [keyof StatLine, keyof StatLine]>;

/** Fields that are not plain counts. */
const NOT_COUNTS = new Set<string>(['comp', 'teamIds', 'minutes', 'apps', 'rating', 'savePct', ...RATE_PAIRS.flat()]);

/** Attempts behind a success rate, or null when either number is missing. */
function attemptsOf(won: number | null, pct: number | null): number | null {
  if (won === null || pct === null) return null;
  return pct > 0 ? won / (pct / 100) : won === 0 ? 0 : null;
}

/**
 * Two competitions' lines added together. Counts are summed and rates re-weighted by attempts.
 * When one side does not publish a number (FotMob gives the Champions League fewer stats), the
 * other side's per-minute rate stands in for those minutes, so per-90 values stay honest.
 */
export function combineLines(lines: StatLine[]): StatLine | null {
  const parts = lines.filter((l) => l.minutes > 0 || l.apps > 0);
  if (parts.length === 0) return null;
  if (parts.length === 1) return { ...parts[0], comp: 'combined' };
  const minutes = parts.reduce((sum, l) => sum + l.minutes, 0);
  const out: Record<string, unknown> = {
    comp: 'combined',
    teamIds: [...new Set(parts.flatMap((l) => l.teamIds))],
    minutes,
    apps: parts.reduce((sum, l) => sum + l.apps, 0),
  };

  // A count summed over the parts that publish it, scaled up to every minute played.
  const scaledSum = (pick: (l: StatLine) => number | null): number | null => {
    let value = 0;
    let covered = 0;
    for (const l of parts) {
      const v = pick(l);
      if (v === null || v === undefined) continue;
      value += v;
      covered += l.minutes;
    }
    if (covered === 0) return null;
    return covered === minutes ? value : value * (minutes / covered);
  };

  for (const key of Object.keys(parts[0]) as Array<keyof StatLine>) {
    if (NOT_COUNTS.has(key)) continue;
    out[key] = scaledSum((l) => l[key] as number | null);
  }

  for (const [pctKey, wonKey] of RATE_PAIRS) {
    let won = 0;
    let attempts = 0;
    let covered = 0;
    for (const l of parts) {
      const tries = attemptsOf(l[wonKey] as number | null, l[pctKey] as number | null);
      if (tries === null) continue;
      won += l[wonKey] as number;
      attempts += tries;
      covered += l.minutes;
    }
    const scale = covered > 0 ? minutes / covered : 0;
    out[pctKey] = covered === 0 ? null : attempts > 0 ? (won / attempts) * 100 : 0;
    out[wonKey] = covered === 0 ? null : won * scale;
  }

  const faced = (l: StatLine) => (l.saves !== null && l.goalsConceded !== null ? l.saves + l.goalsConceded : null);
  const savesFaced = parts.filter((l) => faced(l) !== null);
  const totalFaced = savesFaced.reduce((sum, l) => sum + faced(l)!, 0);
  out.savePct =
    savesFaced.length === 0 ? null : totalFaced > 0 ? (savesFaced.reduce((s, l) => s + l.saves!, 0) / totalFaced) * 100 : null;

  const rated = parts.filter((l) => l.rating !== null && l.minutes > 0);
  const ratedMinutes = rated.reduce((sum, l) => sum + l.minutes, 0);
  out.rating = ratedMinutes > 0 ? rated.reduce((sum, l) => sum + l.rating! * l.minutes, 0) / ratedMinutes : null;

  return out as unknown as StatLine;
}

/**
 * A player's league and Champions League numbers as one view, ranked against everybody's
 * combined numbers from the same leagues. Null when the player has neither line.
 */
export function combinedViewOf(player: Player): Player | null {
  const data = loaded();
  const key = `${player.id}|combined`;
  const cached = data.views.get(key);
  if (cached) return cached;
  const base = defaultViewOf(player);
  const leagueView = scopeKindOf(base.comp) === 'league' ? base : null;
  const uclView = viewIn(base, 'ucl');
  const views = [leagueView, uclView].filter((v): v is Player => v !== null);
  const line = combineLines(views.map((v) => v.line));
  if (!line || views.length === 0) return null;

  const minMinutes = views.reduce((sum, v) => sum + v.minMinutes, 0);
  const ctx: PlayerCtx = {
    ...base.ctx,
    leagueId: leagueView ? leagueView.ctx.leagueId : null,
    line,
    poss: leagueView?.ctx.poss ?? uclView?.ctx.poss ?? null,
    minMinutes,
  };
  const view: Player = {
    ...base,
    comp: 'combined',
    compLabel: COMBINED_LABEL,
    minutes: line.minutes,
    matchesPlayed: line.apps,
    teamMatches: views.reduce((sum, v) => sum + v.teamMatches, 0),
    minMinutes,
    qualified: meetsThreshold(ctx),
    line,
    ctx,
  };
  data.views.set(key, view);
  return view;
}

/**
 * The view a head-to-head uses for a kind of competition: the player's own league, the
 * Champions League, or all competitions (league and Champions League combined, so it can be
 * scored). Null when the player has no such line.
 */
export function viewForKind(player: Player, kind: ScopeKind): Player | null {
  if (kind === 'league') {
    const base = defaultViewOf(player);
    return scopeKindOf(base.comp) === 'league' ? base : null;
  }
  if (kind === 'all') return combinedViewOf(player);
  return viewIn(player, kind);
}

const SCOPE_KINDS: readonly ScopeKind[] = ['league', 'ucl', 'all'];

/** The kinds of competition both players have numbers in, in toggle order. */
export function sharedScopeKinds(a: Player, b: Player): ScopeKind[] {
  return SCOPE_KINDS.filter((kind) => viewForKind(a, kind) !== null && viewForKind(b, kind) !== null);
}

/** The scope a head-to-head opens in: the one asked for when both have it, else the first shared one. */
export function resolveVsScope(a: Player, b: Player, wanted: ScopeKind): ScopeKind {
  const shared = sharedScopeKinds(a, b);
  return shared.includes(wanted) ? wanted : (shared[0] ?? 'all');
}

/** Everybody with a line in one competition, as views of that competition. */
function viewsOf(comp: CompKey): Player[] {
  const data = loaded();
  let list = data.byComp.get(comp);
  if (!list) {
    list = [];
    for (const base of data.players) {
      if (!base.lines[comp]) continue;
      const view = viewIn(base, comp);
      if (view) list.push(view);
    }
    data.byComp.set(comp, list);
  }
  return list;
}

const otherCache = new Map<string, Player | null>();

/**
 * A player's numbers outside their league and the Champions League (domestic cups, the Europa
 * League and so on): the all-competitions totals minus those two lines. Counts only, like the
 * all-competitions line; null when nothing is left, or when some of the games were for another
 * club, which the subtraction cannot tell apart from cup games.
 */
export function otherCompsView(player: Player): Player | null {
  const cached = otherCache.get(player.id);
  if (cached !== undefined) return cached;
  const all = viewIn(player, 'all');
  const base = defaultViewOf(player);
  let view: Player | null = null;
  if (all) {
    const league = scopeKindOf(base.comp) === 'league' ? base.line : null;
    const ucl = player.lines.ucl ?? null;
    // Games for another club (a loan, a transfer, a reserve side in a lower league) would be
    // counted as cup games by the subtraction, so those players are left out.
    const clubs = new Set([...(league?.teamIds ?? []), ...(ucl?.teamIds ?? [])]);
    const otherClub = all.line.teamIds.some((id) => !clubs.has(id));
    const left = (k: 'apps' | 'minutes' | 'goals' | 'assists' | 'yellow' | 'red') =>
      Math.max(0, (all.line[k] ?? 0) - (league?.[k] ?? 0) - (ucl?.[k] ?? 0));
    const apps = left('apps');
    if (apps > 0 && !otherClub) {
      const line: StatLine = {
        ...emptyStatLine('all'),
        teamIds: all.line.teamIds,
        apps,
        minutes: left('minutes'),
        goals: left('goals'),
        assists: left('assists'),
        yellow: left('yellow'),
        red: left('red'),
      };
      view = {
        ...all,
        compLabel: 'Other competitions',
        line,
        minutes: line.minutes,
        matchesPlayed: apps,
        ctx: { ...all.ctx, line },
      };
    }
  }
  otherCache.set(player.id, view);
  return view;
}

/** The competition a league filter option names. */
function compKeyForLeagueName(name: string): CompKey | null {
  const meta = Object.values(loaded().comps).find((c) => c.name === name);
  if (!meta) return null;
  return meta.kind === 'ucl' ? 'ucl' : `league:${meta.id}`;
}

/** When the player's season began: the form strip ignores anything earlier. */
export function seasonStartOf(player: Player): string {
  return loaded().comps[String(player.leagueId)]?.seasonStart ?? '2026-07-01';
}

/**
 * Players for the home page. With no league picked that is the big five (default views);
 * picking a league or the Champions League gives everybody's numbers in that competition.
 * `scope` switches the numbers: 'ucl' is everybody's Champions League line, 'all' the
 * all-competitions totals of the chosen league's players (the big five with none picked), or
 * with `detailed` their League + Champions League numbers combined.
 */
export function getPlayers(filters: PlayerFilterOptions = {}): Player[] {
  const {
    roleGroup = 'ALL',
    league = 'ALL',
    squad = 'ALL',
    searchQuery = '',
    scope = 'league',
    detailed = false,
  } = filters;
  const q = searchQuery.trim().toLowerCase();
  let base: Player[];
  if (scope === 'ucl') {
    base = viewsOf('ucl');
  } else if (scope === 'all' && detailed) {
    const comp = league === 'ALL' ? null : compKeyForLeagueName(league);
    const leaguePlayers =
      league === 'ALL' ? loaded().players.filter((p) => p.leagueTier === 'big5') : comp ? viewsOf(comp) : [];
    base = leaguePlayers.map(combinedViewOf).filter((p): p is Player => p !== null);
  } else if (scope === 'other') {
    base = viewsOf('all')
      .filter((p) => (league === 'ALL' ? p.leagueTier === 'big5' : p.league === league))
      .map(otherCompsView)
      .filter((p): p is Player => p !== null);
  } else if (scope === 'all') {
    base = viewsOf('all').filter((p) => (league === 'ALL' ? p.leagueTier === 'big5' : p.league === league));
  } else if (league === 'ALL') {
    base = loaded().players.filter((p) => p.leagueTier === 'big5');
  } else {
    const comp = compKeyForLeagueName(league);
    base = comp ? viewsOf(comp) : [];
  }
  return base.filter((p) => {
    if (roleGroup !== 'ALL' && p.roleGroup !== roleGroup) return false;
    if (squad !== 'ALL' && p.squad !== squad) return false;
    if (q && !`${p.name} ${p.squad} ${p.league} ${p.nationCode}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function getFilterMetadata(): FilterMetadata {
  const { players, comps } = loaded();
  const roleCounts: Record<PosGroup, number> = { GK: 0, CB: 0, FB: 0, CM: 0, AM: 0, W: 0, ST: 0 };
  for (const p of players) {
    if (p.leagueTier === 'big5') roleCounts[p.roleGroup] += 1;
  }

  // The big five, the other leagues, then the Champions League.
  const otherIds = Object.values(comps)
    .filter((c) => c.kind === 'league' && c.tier !== 'big5')
    .map((c) => c.id)
    .sort((a, b) => {
      const ia = OTHER_LEAGUE_ORDER.indexOf(a);
      const ib = OTHER_LEAGUE_ORDER.indexOf(b);
      return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib) || a - b;
    });
  const leagueComps: CompKey[] = [...BIG5_LEAGUE_IDS, ...otherIds]
    .filter((id) => comps[String(id)])
    .map((id): CompKey => `league:${id}`);
  if (comps[UCL_KEY]) leagueComps.push('ucl');

  const leagues: string[] = [];
  const squadsByLeague: Record<string, string[]> = {};
  const big5Squads = new Set<string>();
  for (const comp of leagueComps) {
    const views = viewsOf(comp);
    if (views.length === 0) continue;
    const name = compLabelOf(comp);
    const squads = [...new Set(views.map((p) => p.squad))].sort((a, b) => a.localeCompare(b));
    leagues.push(name);
    squadsByLeague[name] = squads;
    const id = leagueIdOf(comp);
    if (id !== null && BIG5_LEAGUE_IDS.includes(id)) squads.forEach((s) => big5Squads.add(s));
  }

  // Season progress: league fixtures played out of a full double round-robin, big five only.
  let teamMatchesPlayed = 0;
  let teamMatchesScheduled = 0;
  for (const id of BIG5_LEAGUE_IDS) {
    const played = Object.values(comps[String(id)]?.teamMatches ?? {});
    teamMatchesPlayed += played.reduce((sum, n) => sum + n, 0);
    teamMatchesScheduled += played.length * Math.max(1, 2 * (played.length - 1));
  }

  return {
    leagues,
    squads: [...big5Squads].sort((a, b) => a.localeCompare(b)),
    squadsByLeague,
    roleCounts,
    totalPlayers: players.length,
    seasonLabel: SEASON_LABEL,
    seasonProgress: {
      matchesPlayed: Math.round(teamMatchesPlayed / 2),
      matchesScheduled: Math.round(teamMatchesScheduled / 2),
      pct: teamMatchesScheduled > 0 ? Math.round((teamMatchesPlayed / teamMatchesScheduled) * 100) : 0,
    },
  };
}

// ---- Peer pools ---------------------------------------------------------------------------

/**
 * Which players a view is ranked against: the big five together, one other league, or the
 * Champions League, or one of those on league and Champions League numbers combined. All
 * competitions is never ranked.
 */
type BasePoolScope = 'big5' | `league:${number}` | 'ucl';
/** A base scope's players on their league and Champions League numbers combined. */
type PoolScope = BasePoolScope | `combined:${BasePoolScope}`;

/** 'own' is the view's natural pool; 'big5' ranks a player from another league against the big five. */
export type PoolChoice = 'own' | 'big5';

function poolScopeOf(player: Player, against: PoolChoice = 'own'): PoolScope | null {
  if (player.comp === 'all') return null;
  if (player.comp === 'ucl') return 'ucl';
  if (player.comp === 'combined') {
    // Ranked with the players of the league they are filed under; Champions League only otherwise.
    const base = poolScopeOf(defaultViewOf(player), against);
    return base && !base.startsWith('combined:') ? (`combined:${base}` as PoolScope) : null;
  }
  const id = leagueIdOf(player.comp)!;
  return against === 'big5' || leagueTier(id) === 'big5' ? 'big5' : `league:${id}`;
}

/** True when the pool toggle applies: a league view outside the big five. */
export function canRankAgainstBig5(player: Player): boolean {
  return scopeKindOf(player.comp) === 'league' && player.leagueTier !== 'big5';
}

const combinedCandidates = new Map<PoolScope, Player[]>();

function candidatesIn(scope: PoolScope): Player[] {
  if (scope.startsWith('combined:')) {
    let list = combinedCandidates.get(scope);
    if (!list) {
      const seen = new Set<string>();
      list = [];
      for (const p of candidatesIn(scope.slice('combined:'.length) as BasePoolScope)) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const view = combinedViewOf(p);
        if (view) list.push(view);
      }
      combinedCandidates.set(scope, list);
    }
    return list;
  }
  if (scope === 'big5') return BIG5_LEAGUE_IDS.flatMap((id) => viewsOf(`league:${id}`));
  return viewsOf(scope as `league:${number}` | 'ucl');
}

function scopeName(scope: PoolScope): string {
  if (scope.startsWith('combined:')) return scopeName(scope.slice('combined:'.length) as BasePoolScope);
  return scope === 'big5' ? 'big-5' : compLabelOf(scope as CompKey);
}

const EMPTY_POOL: PeerPool = { groups: [], merged: false, size: 0, distributions: {}, medians: {} };
const poolCache = new Map<string, PeerPool>();

/** The pool a view's percentiles come from: its position, in its competition. */
export function poolFor(player: Player, against: PoolChoice = 'own'): PeerPool {
  const scope = poolScopeOf(player, against);
  if (!scope) return EMPTY_POOL;
  const key = `${scope}|${player.roleGroup}`;
  let pool = poolCache.get(key);
  if (!pool) {
    pool = poolForGroup(
      candidatesIn(scope).map((p) => p.ctx),
      player.roleGroup,
      POOL_METRIC_IDS
    );
    poolCache.set(key, pool);
  }
  return pool;
}

/**
 * The pool a view's face stats come from: every outfield player in its competition (keepers:
 * every keeper), so the six numbers on a card compare across positions.
 */
export function faceStatPoolFor(player: Player, against: PoolChoice = 'own'): PeerPool {
  const scope = poolScopeOf(player, against);
  if (!scope) return EMPTY_POOL;
  const keeper = player.roleGroup === 'GK';
  const key = `${scope}|face|${keeper ? 'GK' : 'outfield'}`;
  let pool = poolCache.get(key);
  if (!pool) {
    pool = buildPeerPool(
      candidatesIn(scope).map((p) => p.ctx),
      [...faceStatGroups(player.roleGroup)],
      POOL_METRIC_IDS
    );
    poolCache.set(key, pool);
  }
  return pool;
}

function groupsLabel(groups: PosGroup[]): string {
  const names = groups.map((g) => GROUP_PLURAL[g]);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "big-5 wingers", "Eredivisie strikers and wingers", "Champions League wingers". */
export function peerLabelFor(
  player: Player,
  pool: PeerPool = poolFor(player),
  against: PoolChoice = 'own'
): string {
  const scope = poolScopeOf(player, against);
  return scope ? `${scopeName(scope)} ${groupsLabel(pool.groups)}` : '';
}

/** Where a view's peers play, as a phrase: "Europe's top 5 leagues", "the Eredivisie". */
export function peerLeaguePhrase(player: Player, against: PoolChoice = 'own'): string {
  const raw = poolScopeOf(player, against);
  const scope = raw?.startsWith('combined:') ? raw.slice('combined:'.length) : raw;
  if (scope === 'big5') return 'Europe’s top 5 leagues';
  if (scope === 'ucl') return 'the Champions League';
  return /^(MLS|LaLiga|Liga|Ligue|Serie)/.test(player.league) ? player.league : `the ${player.league}`;
}

/**
 * One shared pool for a head-to-head, so both players are ranked on the same scale. Players
 * from different pools (big five vs another league) are ranked in both combined.
 */
export function referencePoolFor(a: Player, b: Player): PeerPool {
  const scopeA = poolScopeOf(a);
  const scopeB = poolScopeOf(b);
  if (!scopeA || !scopeB) return EMPTY_POOL;
  const scopes = [...new Set([scopeA, scopeB])].sort();
  const groups = referenceGroups(a.ctx, b.ctx);
  const key = `vs|${scopes.join('+')}|${[...groups].sort().join('+')}`;
  let pool = poolCache.get(key);
  if (!pool) {
    const candidates = scopes.flatMap((scope) => candidatesIn(scope)).map((p) => p.ctx);
    pool =
      groups.length === 1
        ? poolForGroup(candidates, groups[0], POOL_METRIC_IDS)
        : buildPeerPool(candidates, groups, POOL_METRIC_IDS);
    poolCache.set(key, pool);
  }
  return pool;
}

/** Names the shared pool of a head-to-head: "big-5 wingers", "big-5 and Eredivisie strikers". */
export function referencePoolLabel(a: Player, b: Player, pool: PeerPool): string {
  const where = [...new Set([a, b].map((p) => poolScopeOf(p)).filter((s): s is PoolScope => s !== null))].map(scopeName);
  return `${where.join(' and ')} ${groupsLabel(pool.groups)}`;
}

export interface Matchup {
  result: VsResult;
  /** The shared pool the rounds and the radar are ranked in. */
  pool: PeerPool;
}

/**
 * Scores a head-to-head on per-90 / rate values; both views must be of the same kind of
 * competition. Throws for goalkeeper vs outfield. All competitions has nothing to rank, so
 * every round comes back void.
 */
export function scoreMatchup(a: Player, b: Player): Matchup {
  const pool = referencePoolFor(a, b);
  const result = scoreVs(a.ctx, b.ctx, pool);
  if (a.comp !== 'all' && b.comp !== 'all') return { result, pool };
  const rounds = result.rounds.map((r) => ({ ...r, outcome: 'void' as const, voidReason: 'missing' as const }));
  const score = { a: 0, b: 0, draws: 0, voided: rounds.length };
  return { result: { rounds, score, verdict: buildVerdict(a.ctx, b.ctx, rounds, score) }, pool };
}

const roleScoreCache = new Map<string, number | null>();

/** 0–99 summary of a view against its own pool; null on thin data. */
export function roleScoreOf(player: Player): number | null {
  const key = `${player.id}|${player.comp}`;
  if (!roleScoreCache.has(key)) {
    roleScoreCache.set(key, player.comp === 'all' ? null : roleScore(player.ctx, poolFor(player)));
  }
  return roleScoreCache.get(key) ?? null;
}

// ---- Season cards -------------------------------------------------------------------------

/** One ranked stat as a card prints it. */
export interface CardStat {
  id: string;
  /** Phrased so that more is always better ("Ball security", "Hard to beat"). */
  label: string;
  short: string;
  /** Per-90 or rate value, formatted. */
  value: string;
  pct: number | null;
}

/** A face stat as a card prints it, with the metrics behind it formatted for the back. */
export interface CardFaceStat extends FaceStat {
  details: CardStat[];
}

/** Everything a season card shows, read off the view's percentiles. */
export interface SeasonCard {
  player: Player;
  rarity: Rarity;
  roleScore: number | null;
  /** "Creative dribbler"; null when nothing stands out or the player is unranked. */
  archetype: string | null;
  /** One score per skill the position is judged on, strongest first. */
  skills: SkillScore[];
  strengths: CardStat[];
  weaknesses: CardStat[];
  /** The position's radar axes, in catalog order. */
  radar: CardStat[];
  /** "big-5 wingers"; empty for all competitions. */
  peerLabel: string;
  /**
   * The six FC-style face stats. Ranked views: percentiles among every outfield player (or every
   * keeper) in the scope. All competitions: raw season figures. Display only, never scored.
   */
  face: CardFaceStat[];
  faceKind: 'ranked' | 'raw';
  /** "big-5 outfield players"; empty for all competitions. */
  facePeerLabel: string;
  /** Up to three skills the player is elite at for their position; none under the minutes bar. */
  signatures: SignatureSkill[];
}

const cardCache = new Map<string, SeasonCard>();

function cardStatOf(player: Player, id: string, pct: number | null): CardStat {
  const def = METRICS_BY_ID[id];
  return {
    id,
    label: radarLabel(def),
    short: def.short,
    value: formatMetric(metricValue(player, def, 'per90'), def, 'per90'),
    pct,
  };
}

function faceOf(player: Player, choice: PoolChoice): Pick<SeasonCard, 'face' | 'faceKind' | 'facePeerLabel'> {
  const withDetails = (stats: FaceStat[]): CardFaceStat[] =>
    stats.map((f) => ({ ...f, details: f.parts.map((part) => cardStatOf(player, part.metric.id, part.pct)) }));
  const scope = poolScopeOf(player, choice);
  const facePool = faceStatPoolFor(player, choice);
  if (!scope || facePool.size === 0) {
    return {
      face: withDetails(rawFaceStats({
        apps: player.matchesPlayed,
        minutes: player.minutes,
        goals: player.line.goals,
        assists: player.line.assists,
        rating: player.line.rating,
        potm: player.allx?.potm ?? null,
      })),
      faceKind: 'raw',
      facePeerLabel: '',
    };
  }
  return {
    face: withDetails(faceStats(player.ctx, facePool)),
    faceKind: 'ranked',
    facePeerLabel: `${scopeName(scope)} ${player.roleGroup === 'GK' ? 'goalkeepers' : 'outfield players'}`,
  };
}

/**
 * The season card for a view. Rarity, skills and archetype all come from the view's
 * percentiles in its pool, so all competitions (nothing ranked) is always a plain Base card.
 */
export function cardFor(player: Player, against: PoolChoice = 'own'): SeasonCard {
  const choice: PoolChoice = canRankAgainstBig5(player) ? against : 'own';
  const key = `${player.id}|${player.comp}|${choice}`;
  const cached = cardCache.get(key);
  if (cached) return cached;

  const pool = poolFor(player, choice);
  const stat = (id: string, pct: number | null): CardStat => cardStatOf(player, id, pct);
  const score =
    player.comp === 'all' ? null : choice === 'own' ? roleScoreOf(player) : roleScore(player.ctx, pool);
  const skills = pool.size > 0 ? skillScores(player.ctx, pool) : [];
  const standing = pool.size > 0 ? strengthsAndWeaknesses(player.ctx, pool) : { strengths: [], weaknesses: [] };

  const card: SeasonCard = {
    player,
    rarity: rarityFor(score, player.qualified),
    roleScore: score,
    archetype: player.qualified ? archetypeFor(player.roleGroup, skills) : null,
    skills,
    strengths: standing.strengths.map((s) => stat(s.metric.id, s.pct)),
    weaknesses: standing.weaknesses.map((s) => stat(s.metric.id, s.pct)),
    radar: pool.size > 0 ? RADAR_BY_GROUP[player.roleGroup].map((id) => stat(id, percentileIn(pool, id, player.ctx))) : [],
    peerLabel: peerLabelFor(player, pool, choice),
    ...faceOf(player, choice),
    signatures: player.qualified ? signatureSkills(skills) : [],
  };
  cardCache.set(key, card);
  return card;
}

// ---- Suggestions --------------------------------------------------------------------------

function byRoleScore(a: Player, b: Player): number {
  return (roleScoreOf(b) ?? -1) - (roleScoreOf(a) ?? -1) || b.minutes - a.minutes;
}

/**
 * Players worth comparing with: the closest statistical profiles in the same position, the
 * position's best, then the best in other positions. All from the view's own pool.
 */
export function getCompareSuggestions(player: Player): Player[] {
  const scope = poolScopeOf(player);
  if (!scope) return [];
  const isGK = player.roleGroup === 'GK';
  const kind = scopeKindOf(player.comp);
  const compatible = candidatesIn(scope).filter(
    (p) =>
      p.id !== player.id &&
      p.qualified &&
      (p.roleGroup === 'GK') === isGK &&
      // A league line the player has since left is not who they are now.
      (kind !== 'league' || defaultViewOf(p) === p)
  );
  const sameGroup = compatible.filter((p) => p.roleGroup === player.roleGroup);
  const picked: Player[] = [];
  const used = new Set<string>([player.id]);
  const take = (list: Player[], count: number) => {
    for (const p of list) {
      if (count <= 0) break;
      if (used.has(p.id)) continue;
      used.add(p.id);
      picked.push(p);
      count--;
    }
  };

  // Closest profiles: mean gap across the position's radar percentiles.
  const pool = poolFor(player);
  const axes = RADAR_BY_GROUP[player.roleGroup];
  const target = axes.map((id) => percentileIn(pool, id, player.ctx));
  const closest = sameGroup
    .map((cand) => {
      let sum = 0;
      let count = 0;
      axes.forEach((id, i) => {
        const pct = percentileIn(pool, id, cand.ctx);
        if (target[i] === null || pct === null) return;
        sum += Math.abs(target[i]! - pct);
        count++;
      });
      return { cand, distance: count >= 4 ? sum / count : Number.POSITIVE_INFINITY };
    })
    .filter((x) => Number.isFinite(x.distance))
    .sort((x, y) => x.distance - y.distance)
    .map((x) => x.cand);
  take(closest, 3);

  take([...sameGroup].sort(byRoleScore), 2);

  if (isGK) {
    take([...compatible].sort(byRoleScore), 2);
  } else {
    const others = (['ST', 'W', 'AM', 'CM', 'FB', 'CB'] as PosGroup[])
      .filter((g) => g !== player.roleGroup)
      .map((g) => compatible.filter((p) => p.roleGroup === g).sort(byRoleScore)[0])
      .filter((p): p is Player => Boolean(p))
      .sort(byRoleScore);
    take(others, 3);
  }
  return picked;
}

// ---- Lazy detail --------------------------------------------------------------------------

const detailCache = new Map<string, Promise<PlayerDetail>>();

function unpackRows<T>(table: { cols: string[]; rows: unknown[][] } | null | undefined): T[] {
  if (!table) return [];
  return table.rows.map((row) => Object.fromEntries(table.cols.map((col, i) => [col, row[i]])) as T);
}

/** A player's match log, shots and profile facts, fetched when first needed. */
export function getPlayerDetail(playerId: string): Promise<PlayerDetail> {
  let pending = detailCache.get(playerId);
  if (!pending) {
    pending = fetch(withBase(`${DATA_ROOT}/players/${playerId}.json`))
      .then((res) => {
        if (!res.ok) throw new Error(`No detail for player ${playerId} (${res.status}).`);
        return res.json() as Promise<PlayerDetailPayload>;
      })
      .then(({ matchLog, shots, ...rest }) => ({
        ...rest,
        matchLog: unpackRows<MatchLogEntry>(matchLog),
        shots: unpackRows<ShotEvent>(shots),
        shotsComp: shots?.comp ?? null,
      }))
      .catch((err) => {
        detailCache.delete(playerId);
        throw err;
      });
    detailCache.set(playerId, pending);
  }
  return pending;
}
