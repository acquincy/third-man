import { withBase } from '../lib/base';
import { registerTeamColors } from '../lib/clubColors';
import { splitPlayerName, squadNameFor } from '../lib/clubs';
import { headshotUrlFor } from '../lib/headshots';
import { GROUP_PLURAL } from '../lib/metrics';
import {
  ALL_METRICS,
  BIG5_LEAGUE_IDS,
  RADAR_BY_GROUP,
  buildPeerPool,
  leagueTier,
  meetsThreshold,
  minMinutesFor,
  percentileIn,
  poolForGroup,
  referenceGroups,
  roleScore,
  scoreVs,
  type CompKey,
  type MatchLogEntry,
  type PeerPool,
  type PosGroup,
  type ShotEvent,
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
  TeamMeta,
} from '../types/player';

/**
 * The app's only data source: the static FotMob build in /data/{season}/ (see
 * docs/data-pipeline.md). index.json holds every player and is loaded once; a player's match
 * log and shots are fetched on demand from players/{id}.json.
 */

const SEASON_DIR = '2026-27';
const SEASON_LABEL = '2026/27';
const DATA_ROOT = `/data/${SEASON_DIR}`;

/** Every catalog metric is ranked, so the profile can show a percentile wherever one exists. */
const POOL_METRIC_IDS = ALL_METRICS.map((m) => m.id);

export interface Dataset {
  players: Player[];
  byId: Map<string, Player>;
  comps: Record<string, CompMeta>;
  teams: Record<string, TeamMeta>;
  generatedAt: string;
}

let datasetPromise: Promise<Dataset> | null = null;
let dataset: Dataset | null = null;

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

function buildDataset(index: IndexPayload): Dataset {
  const now = new Date();
  const players: Player[] = [];
  const teamColors: Record<string, string> = {};
  for (const team of Object.values(index.teams)) {
    if (team.color) teamColors[squadNameFor(team.name)] = team.color;
  }
  registerTeamColors(teamColors);

  for (const entry of index.players) {
    // Players with no league line (Champions League only) wait for the scope toggle.
    if (entry.leagueId === null) continue;
    const comp = index.comps[String(entry.leagueId)];
    const leagueKey: CompKey = `league:${entry.leagueId}`;
    if (!comp || !entry.lines[leagueKey]) continue;

    const lines: Partial<Record<CompKey, StatLine>> = {};
    for (const [key, row] of Object.entries(entry.lines)) {
      if (row) lines[key as CompKey] = unpackLine(index.statCols, row, key as CompKey);
    }
    const line = lines[leagueKey]!;

    // The club the league minutes were played for; FotMob's "current team" can be a club
    // outside the league (a later transfer) or a national team.
    const clubId = line.teamIds[0] ?? entry.teamId;
    const team = clubId !== null ? index.teams[String(clubId)] : undefined;
    const teamMatches = Math.max(0, ...line.teamIds.map((id) => comp.teamMatches[String(id)] ?? 0));
    const poss = clubId !== null ? (comp.teamPoss[String(clubId)] ?? null) : null;
    const minMinutes = minMinutesFor(teamMatches);

    const { firstName, lastName } = splitPlayerName(entry.name);
    const id = String(entry.id);
    const ctx = {
      id,
      name: entry.name,
      shortName: shortNameOf(entry.name, lastName),
      pos: entry.pos,
      leagueId: entry.leagueId,
      line,
      poss,
      minMinutes,
    };

    players.push({
      id,
      fotmobId: entry.id,
      name: entry.name,
      firstName,
      lastName,
      nationCode: entry.country ?? '',
      pos: entry.pos,
      roleGroup: entry.pos.primary,
      squad: squadNameFor(team?.name),
      teamId: clubId,
      league: comp.name,
      leagueId: entry.leagueId,
      leagueTier: leagueTier(entry.leagueId),
      age: ageOn(entry.birthDate, now),
      minutes: line.minutes,
      matchesPlayed: line.apps,
      teamMatches,
      minMinutes,
      qualified: meetsThreshold(ctx),
      line,
      lines,
      form5: entry.form5,
      injured: entry.injured,
      headshotUrl: headshotUrlFor(entry.id, entry.headshot),
      ctx,
    });
  }

  return {
    players,
    byId: new Map(players.map((p) => [p.id, p])),
    comps: index.comps,
    teams: index.teams,
    generatedAt: index.generatedAt,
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
        dataset = buildDataset(index);
        poolCache.clear();
        roleScoreCache.clear();
        return dataset;
      })
      .catch((err) => {
        datasetPromise = null;
        throw err;
      });
  }
  return datasetPromise;
}

function loaded(): Dataset {
  if (!dataset) throw new Error('Player data has not loaded yet.');
  return dataset;
}

export function getPlayerById(id: string): Player | null {
  return loaded().byId.get(id) ?? null;
}

/**
 * Players for the home page. "All leagues" means the big five; the other leagues join the
 * filters when the scope controls arrive.
 */
export function getPlayers(filters: PlayerFilterOptions = {}): Player[] {
  const { roleGroup = 'ALL', league = 'ALL', squad = 'ALL', searchQuery = '' } = filters;
  const q = searchQuery.trim().toLowerCase();
  return loaded().players.filter((p) => {
    if (league === 'ALL' ? p.leagueTier !== 'big5' : p.league !== league) return false;
    if (roleGroup !== 'ALL' && p.roleGroup !== roleGroup) return false;
    if (squad !== 'ALL' && p.squad !== squad) return false;
    if (q && !`${p.name} ${p.squad} ${p.league} ${p.nationCode}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

export function getFilterMetadata(): FilterMetadata {
  const { players, comps } = loaded();
  const roleCounts: Record<PosGroup, number> = { GK: 0, CB: 0, FB: 0, CM: 0, AM: 0, W: 0, ST: 0 };
  const squadSets = new Map<string, Set<string>>();
  for (const p of players) {
    if (p.leagueTier !== 'big5') continue;
    roleCounts[p.roleGroup] += 1;
    if (!squadSets.has(p.league)) squadSets.set(p.league, new Set());
    squadSets.get(p.league)!.add(p.squad);
  }

  const leagues = BIG5_LEAGUE_IDS.map((id) => comps[String(id)]?.name).filter(
    (name): name is string => Boolean(name) && squadSets.has(name as string)
  );
  const squadsByLeague: Record<string, string[]> = {};
  for (const [league, set] of squadSets) {
    squadsByLeague[league] = [...set].sort((a, b) => a.localeCompare(b));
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
    squads: Object.values(squadsByLeague)
      .flat()
      .sort((a, b) => a.localeCompare(b)),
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

/** Which players a player is ranked against: the big five together, or their own league. */
type Scope = 'big5' | `league:${number}`;

function scopeOf(player: Player): Scope {
  return player.leagueTier === 'big5' ? 'big5' : `league:${player.leagueId}`;
}

function candidatesIn(scope: Scope): Player[] {
  const { players } = loaded();
  if (scope === 'big5') return players.filter((p) => p.leagueTier === 'big5');
  const leagueId = Number(scope.slice('league:'.length));
  return players.filter((p) => p.leagueId === leagueId);
}

const poolCache = new Map<string, PeerPool>();

/** The pool a player's percentiles come from: their position, in the big five or their league. */
export function poolFor(player: Player): PeerPool {
  const scope = scopeOf(player);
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

function groupsLabel(groups: PosGroup[]): string {
  const names = groups.map((g) => GROUP_PLURAL[g]);
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "big-5 wingers", "Eredivisie strikers and wingers". */
export function peerLabelFor(player: Player, pool: PeerPool = poolFor(player)): string {
  const where = player.leagueTier === 'big5' ? 'big-5' : player.league;
  return `${where} ${groupsLabel(pool.groups)}`;
}

/** Where a player's peers play, as a phrase: "Europe's top 5 leagues", "the Eredivisie". */
export function peerLeaguePhrase(player: Player): string {
  if (player.leagueTier === 'big5') return 'Europe’s top 5 leagues';
  return /^(MLS|LaLiga|Liga|Ligue|Serie)/.test(player.league) ? player.league : `the ${player.league}`;
}

/**
 * One shared pool for a head-to-head, so both players are ranked on the same scale. Players
 * from different pools (big five vs another league) are ranked in both combined.
 */
export function referencePoolFor(a: Player, b: Player): PeerPool {
  const scopes = [...new Set([scopeOf(a), scopeOf(b)])].sort();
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
  const where = [...new Set([a, b].map((p) => (p.leagueTier === 'big5' ? 'big-5' : p.league)))];
  return `${where.join(' and ')} ${groupsLabel(pool.groups)}`;
}

export interface Matchup {
  result: VsResult;
  /** The shared pool the rounds and the radar are ranked in. */
  pool: PeerPool;
}

/** Scores a head-to-head on per-90 / rate values. Throws for goalkeeper vs outfield. */
export function scoreMatchup(a: Player, b: Player): Matchup {
  const pool = referencePoolFor(a, b);
  return { result: scoreVs(a.ctx, b.ctx, pool), pool };
}

const roleScoreCache = new Map<string, number | null>();

/** 0–99 summary of a player against their own pool; null on thin data. */
export function roleScoreOf(player: Player): number | null {
  if (!roleScoreCache.has(player.id)) {
    roleScoreCache.set(player.id, roleScore(player.ctx, poolFor(player)));
  }
  return roleScoreCache.get(player.id) ?? null;
}

// ---- Suggestions --------------------------------------------------------------------------

function byRoleScore(a: Player, b: Player): number {
  return (roleScoreOf(b) ?? -1) - (roleScoreOf(a) ?? -1) || b.minutes - a.minutes;
}

/**
 * Players worth comparing with: the closest statistical profiles in the same position, the
 * position's best, then the best in other positions. All from the player's own pool scope.
 */
export function getCompareSuggestions(player: Player): Player[] {
  const isGK = player.roleGroup === 'GK';
  const compatible = candidatesIn(scopeOf(player)).filter(
    (p) => p.id !== player.id && p.qualified && (p.roleGroup === 'GK') === isGK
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
