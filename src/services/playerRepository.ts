import { withBase } from '../lib/base';
import { adaptCsvRowsToPlayers, formatShortClubName, parseCsvText } from '../lib/csvAdapter';
import { setClubLogoUrls } from '../lib/clubLogos';
import { mediaUrl, supabase } from '../lib/supabase';
import {
  buildRoleBenchmark,
  computePercentileRank,
  getMetricValue,
  registerAvailableMetrics,
} from '../lib/statsEngine';
import type {
  CuratedMatchup,
  FilterMetadata,
  MetricDefinition,
  ParsedDataset,
  Player,
  PlayerFilterOptions,
  RawPlayerRow,
  RoleBenchmark,
  RoleGroup,
  StatMode,
} from '../types/player';

const CSV_DATASET_URL = withBase('/assets/aistudio/players_data-2026_2027_8f2702d4.csv');
const SEASON_LABEL = '2026/27 Season';

const SUPABASE_PAGE_SIZE = 1000;

interface SupabaseRows {
  headers: string[];
  rows: RawPlayerRow[];
  /** Storage path per row (same order as rows), e.g. "headshots/<key>.webp". */
  headshotPaths: (string | null)[];
}

/** Reads raw stat rows from Supabase; returns null (so the CSV is used) if unconfigured, empty or failing. */
async function fetchRowsFromSupabase(): Promise<SupabaseRows | null> {
  if (!supabase) return null;
  try {
    const rows: RawPlayerRow[] = [];
    const headshotPaths: (string | null)[] = [];
    for (let from = 0; ; from += SUPABASE_PAGE_SIZE) {
      const { data, error } = await supabase
        .from('player_season_stats')
        .select('raw, headshot_path')
        .order('rk', { ascending: true })
        .range(from, from + SUPABASE_PAGE_SIZE - 1);
      if (error) throw error;
      for (const r of data) {
        rows.push(r.raw as RawPlayerRow);
        headshotPaths.push((r.headshot_path as string | null) ?? null);
      }
      if (data.length < SUPABASE_PAGE_SIZE) break;
    }
    if (rows.length === 0) return null;
    const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    await loadClubLogosFromSupabase();
    return { headers, rows, headshotPaths };
  } catch (err) {
    console.warn('Supabase unavailable, falling back to bundled CSV.', err);
    return null;
  }
}

/** Registers Supabase Storage crest URLs, used for clubs without a bundled file. */
async function loadClubLogosFromSupabase(): Promise<void> {
  if (!supabase) return;
  const { data, error } = await supabase.from('clubs').select('slug, logo_path');
  if (error || !data) return;
  const urls: Record<string, string> = {};
  for (const club of data) {
    const href = mediaUrl(club.logo_path as string | null);
    if (href) urls[club.slug as string] = href;
  }
  setClubLogoUrls(urls);
}

async function fetchRowsFromCsv(): Promise<{ headers: string[]; rows: RawPlayerRow[] }> {
  const response = await fetch(CSV_DATASET_URL);
  if (!response.ok) {
    throw new Error(`Unable to load season statistics CSV (HTTP ${response.status}).`);
  }
  return parseCsvText(await response.text());
}

let datasetPromise: Promise<ParsedDataset> | null = null;
const benchmarkCache = new Map<string, RoleBenchmark>();

/**
 * Loads and caches the player dataset.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Reads from Supabase (player_season_stats + clubs, images from the "media"
 * Storage bucket) with the bundled CSV and /public images as the fallback.
 */
export async function loadDataset(): Promise<ParsedDataset> {
  if (!datasetPromise) {
    datasetPromise = (async () => {
      const remote = await fetchRowsFromSupabase();
      const { headers, rows } = remote ?? (await fetchRowsFromCsv());
      const { players, availableColumns } = adaptCsvRowsToPlayers(headers, rows);
      if (remote) {
        // Bundled /public files win (same-origin, fast); Storage covers players without one.
        players.forEach((player, i) => {
          const href = mediaUrl(remote.headshotPaths[i]);
          if (href && !player.headshotUrl) player.headshotUrl = href;
        });
      }
      const { metrics, metricsById } = registerAvailableMetrics(availableColumns);

      return {
        players,
        availableColumns,
        metrics,
        metricsById,
        hasXG: availableColumns.has('xG'),
        hasXA: availableColumns.has('xA'),
      };
    })();
  }
  return datasetPromise;
}

/**
 * Queries filtered & sorted players.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Replace in-memory filtering with parameterized Supabase query builder filters:
 *   supabase.from('player_season_stats')
 *     .select('*')
 *     .gte('minutes', filters.minMinutes ?? 0)
 *     .eq('role_group', filters.roleGroup)
 *     .ilike('player', `%${filters.search}%`)
 */
export async function getPlayers(filters: PlayerFilterOptions = {}): Promise<Player[]> {
  const { players, metricsById } = await loadDataset();
  const {
    search = '',
    roleGroup = 'ALL',
    league = 'ALL',
    squad = 'ALL',
    minMinutes = 0,
    sortBy = 'npGoalContrib',
    sortDirection = 'desc',
    mode = 'per90',
  } = filters;

  const q = search.trim().toLowerCase();

  const filtered = players.filter((p) => {
    if (minMinutes > 0 && p.minutes < minMinutes) return false;
    if (roleGroup !== 'ALL' && p.roleGroup !== roleGroup) return false;
    if (league !== 'ALL' && p.league !== league) return false;
    if (squad !== 'ALL' && p.squad !== squad) return false;
    if (q) {
      const hay = `${p.name} ${p.squad} ${formatShortClubName(p.squad)} ${p.league} ${p.nation} ${p.rawPos} ${p.roleGroup}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const dir = sortDirection === 'asc' ? 1 : -1;

  filtered.sort((a, b) => {
    if (sortBy === 'name') return a.name.localeCompare(b.name) * dir;
    if (sortBy === 'squad') return a.squad.localeCompare(b.squad) * dir;
    if (sortBy === 'age') return ((a.age ?? -1) - (b.age ?? -1)) * dir;
    if (sortBy === 'minutes') return (a.minutes - b.minutes) * dir;
    if (sortBy === 'matchesPlayed') return (a.matchesPlayed - b.matchesPlayed) * dir;

    const metric = metricsById[sortBy];
    if (metric) {
      const va = getMetricValue(a, metric, mode);
      const vb = getMetricValue(b, metric, mode);
      if (va === null && vb === null) return b.minutes - a.minutes;
      if (va === null) return 1;
      if (vb === null) return -1;
      if (va !== vb) return (va - vb) * dir;
    }
    return b.minutes - a.minutes;
  });

  return filtered;
}

/**
 * Retrieves a single player by deterministic ID.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Replace with:
 *   const { data } = await supabase.from('player_season_stats').select('*').eq('id', id).single();
 */
export async function getPlayerById(id: string): Promise<Player | null> {
  const { players } = await loadDataset();
  return players.find((p) => p.id === id) ?? null;
}

/**
 * Computes (and memoizes) positional benchmark distributions for percentile ranking.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Replace with an RPC call or materialized view query:
 *   supabase.rpc('get_role_percentiles', { role_group: role, min_minutes: minMinutes, stat_mode: mode });
 */
export async function getRoleBenchmarks(
  role: RoleGroup,
  minMinutes: number,
  mode: StatMode = 'per90'
): Promise<RoleBenchmark> {
  const key = `${role}:${minMinutes}:${mode}`;
  const cached = benchmarkCache.get(key);
  if (cached) return cached;

  const { players, metrics } = await loadDataset();
  const benchmark = buildRoleBenchmark(players, role, minMinutes, mode, metrics);
  benchmarkCache.set(key, benchmark);
  return benchmark;
}

export async function getAvailableMetrics(): Promise<{
  metrics: MetricDefinition[];
  metricsById: Record<string, MetricDefinition>;
  hasXG: boolean;
  hasXA: boolean;
}> {
  const { metrics, metricsById, hasXG, hasXA } = await loadDataset();
  return { metrics, metricsById, hasXG, hasXA };
}

/**
 * Returns distinct leagues, squads, and role counts from the real dataset.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Replace with a lightweight metadata view query in Supabase.
 */
export async function getFilterMetadata(): Promise<FilterMetadata> {
  const { players, hasXG, hasXA } = await loadDataset();
  const leagueSet = new Set<string>();
  const squadSet = new Set<string>();
  const squadsByLeagueMap = new Map<string, Set<string>>();

  const roleCounts: Record<RoleGroup | 'ALL', number> = {
    ALL: players.length,
    FWD: 0,
    'WNG/AM': 0,
    MID: 0,
    DEF: 0,
    GK: 0,
  };

  let maxMinutes = 0;

  for (const p of players) {
    leagueSet.add(p.league);
    squadSet.add(p.squad);
    if (!squadsByLeagueMap.has(p.league)) {
      squadsByLeagueMap.set(p.league, new Set());
    }
    squadsByLeagueMap.get(p.league)!.add(p.squad);
    roleCounts[p.roleGroup] += 1;
    if (p.minutes > maxMinutes) maxMinutes = p.minutes;
  }

  const squadsByLeague: Record<string, string[]> = {};
  for (const [lg, set] of squadsByLeagueMap.entries()) {
    squadsByLeague[lg] = Array.from(set).sort((a, b) => a.localeCompare(b));
  }

  // Season progress = matches each squad has played (its furthest player) over
  // a full double round-robin for that league. Counts are divided by two so the
  // bar reports actual fixtures rather than team-appearances.
  const squadMatchesPlayed = new Map<string, number>();
  for (const p of players) {
    const key = `${p.league}|${p.squad}`;
    if (p.matchesPlayed > (squadMatchesPlayed.get(key) ?? 0)) {
      squadMatchesPlayed.set(key, p.matchesPlayed);
    }
  }

  let teamMatchesPlayed = 0;
  let teamMatchesScheduled = 0;
  for (const [lg, squads] of Object.entries(squadsByLeague)) {
    const matchesPerTeam = Math.max(1, 2 * (squads.length - 1));
    teamMatchesScheduled += squads.length * matchesPerTeam;
    for (const squad of squads) {
      teamMatchesPlayed += squadMatchesPlayed.get(`${lg}|${squad}`) ?? 0;
    }
  }

  const matchesPlayed = Math.round(teamMatchesPlayed / 2);
  const matchesScheduled = Math.round(teamMatchesScheduled / 2);
  const progressPct =
    teamMatchesScheduled > 0
      ? Math.round((teamMatchesPlayed / teamMatchesScheduled) * 100)
      : 0;

  return {
    leagues: Array.from(leagueSet).sort((a, b) => a.localeCompare(b)),
    squads: Array.from(squadSet).sort((a, b) => a.localeCompare(b)),
    squadsByLeague,
    roleCounts,
    totalPlayers: players.length,
    maxMinutes,
    seasonLabel: SEASON_LABEL,
    hasExpectedStats: hasXG || hasXA,
    seasonProgress: {
      matchesPlayed,
      matchesScheduled,
      pct: progressPct,
    },
  };
}

/**
 * Dynamically builds marquee 1v1 preset matchups from top-performing real players in the CSV.
 *
 * // SUPABASE_MIGRATION_BOUNDARY
 * Replace with curated_matchups table or top-ranked RPC query.
 */
export async function getCuratedMatchups(): Promise<CuratedMatchup[]> {
  const { players, metricsById } = await loadDataset();
  const minSample = 450;
  const used = new Set<string>();

  const pools = new Map<RoleGroup, Player[]>();
  for (const role of ['FWD', 'WNG/AM', 'MID', 'DEF', 'GK'] as RoleGroup[]) {
    pools.set(
      role,
      players.filter((p) => p.roleGroup === role && p.minutes >= minSample)
    );
  }

  // "Jr." / "III" are suffixes, not surnames — keep the label readable.
  const displaySurname = (p: Player): string => {
    const parts = p.name.trim().split(/\s+/);
    const suffixes = new Set(['jr.', 'jr', 'sr.', 'sr', 'ii', 'iii', 'iv']);
    const last = parts[parts.length - 1]?.toLowerCase() ?? '';
    if (parts.length > 1 && suffixes.has(last)) return parts[parts.length - 2];
    return p.lastName;
  };

  // Each matchup pairs two players in the same role and picks the peer whose
  // per-90 profile is closest to the anchor, so the comparison is like-for-like.
  const buildMatchup = async (
    role: RoleGroup,
    preferredName?: string
  ): Promise<CuratedMatchup | null> => {
    const available = (pools.get(role) ?? []).filter((p) => !used.has(p.id));
    if (available.length < 2) return null;

    const ranked = [...available].sort(
      (a, b) => getRolePerformanceScore(b) - getRolePerformanceScore(a)
    );
    const anchor =
      (preferredName ? available.find((p) => p.name === preferredName) : undefined) ??
      ranked[0];

    // Only consider the role's strongest profiles as peers, so a "recommended"
    // duel stays a genuine top-of-role comparison rather than a statistical curio.
    const peerPool = ranked.slice(0, 12).filter((p) => p.id !== anchor.id);

    const benchmark = await getRoleBenchmarks(role, minSample, 'per90');
    const axes = ROLE_SIMILARITY_AXES[role]
      .map((id) => metricsById[id])
      .filter((m): m is MetricDefinition => Boolean(m));

    const targetPcts = axes.map((metric) =>
      computePercentileRank(
        getMetricValue(anchor, metric, 'per90'),
        benchmark.distributions[metric.id] || [],
        metric.lowerIsBetter
      )
    );
    const targetScore = getRolePerformanceScore(anchor);

    const peer = peerPool
      .map((cand) => {
        let diffSum = 0;
        let count = 0;
        for (let i = 0; i < axes.length; i++) {
          const targetPct = targetPcts[i];
          if (targetPct === null) continue;
          const candidatePct = computePercentileRank(
            getMetricValue(cand, axes[i], 'per90'),
            benchmark.distributions[axes[i].id] || [],
            axes[i].lowerIsBetter
          );
          if (candidatePct === null) continue;
          diffSum += Math.abs(targetPct - candidatePct);
          count++;
        }
        const meanPctDiff = count > 0 ? diffSum / count : 50;
        const outputGap = Math.abs(getRolePerformanceScore(cand) - targetScore) * 0.45;
        return { player: cand, distance: meanPctDiff + outputGap };
      })
      .sort((a, b) => a.distance - b.distance)[0]?.player;

    if (!peer) return null;

    used.add(anchor.id);
    used.add(peer.id);

    return {
      id: `${role.toLowerCase().replace(/[^a-z]+/g, '-')}-${anchor.id}-${peer.id}`,
      label: `${displaySurname(anchor)} vs ${displaySurname(peer)}`,
      subtitle: `Closest profile in role · ${role}`,
      roleGroup: role,
      playerAId: anchor.id,
      playerBId: peer.id,
    };
  };

  const candidates = [
    await buildMatchup('FWD', 'Kylian Mbappé'),
    await buildMatchup('FWD'),
    await buildMatchup('WNG/AM', 'Lamine Yamal'),
    await buildMatchup('MID'),
    await buildMatchup('DEF'),
    await buildMatchup('GK'),
  ];

  return candidates.filter((m): m is CuratedMatchup => m !== null);
}

/**
 * Finds top positional peers with similar statistical profiles for Profile context.
 */
export async function getTopRolePeers(
  player: Player,
  minMinutes: number,
  limit = 5
): Promise<Player[]> {
  const { players } = await loadDataset();
  const candidates = players.filter(
    (p) => p.id !== player.id && p.roleGroup === player.roleGroup && p.minutes >= Math.max(minMinutes, 450)
  );

  // Rank peers by primary role metric
  candidates.sort((a, b) => {
    if (player.roleGroup === 'GK') {
      return (b.metrics['Save%'] ?? 0) - (a.metrics['Save%'] ?? 0);
    }
    if (player.roleGroup === 'DEF') {
      const aRec = (a.metrics['TklW'] ?? 0) + (a.metrics['Int'] ?? 0);
      const bRec = (b.metrics['TklW'] ?? 0) + (b.metrics['Int'] ?? 0);
      return bRec - aRec;
    }
    return (b.metrics['G+A'] ?? 0) - (a.metrics['G+A'] ?? 0);
  });

  return candidates.slice(0, limit);
}

export interface CompareSuggestion {
  player: Player;
  subtitle: string;
}

export interface CompareAgainstGroups {
  closeInRole: CompareSuggestion[];
  midTable: CompareSuggestion[];
  bestAcrossRoles: CompareSuggestion[];
}

const ROLE_SIMILARITY_AXES: Record<RoleGroup, string[]> = {
  FWD: ['goals', 'shots', 'sotPct', 'assists', 'goalContrib'],
  'WNG/AM': ['goals', 'assists', 'shots', 'crosses', 'foulsDrawn', 'tklPlusInt'],
  MID: ['goals', 'assists', 'shots', 'crosses', 'tacklesWon', 'interceptions'],
  DEF: ['tacklesWon', 'interceptions', 'crosses', 'shots', 'assists', 'plusMinus90'],
  GK: ['savePct', 'saves', 'cleanSheets', 'goalsConceded', 'sota'],
};

function getRolePerformanceScore(p: Player): number {
  const gls = p.metrics['Gls'] ?? 0;
  const ast = p.metrics['Ast'] ?? 0;
  const ga = p.metrics['G+A'] ?? gls + ast;
  const tklInt = (p.metrics['TklW'] ?? 0) + (p.metrics['Int'] ?? 0);

  if (p.roleGroup === 'GK') {
    const savePct = p.metrics['Save%'] ?? 0;
    const cs = p.metrics['CS'] ?? 0;
    const saves = p.metrics['Saves'] ?? 0;
    return savePct * 1.5 + cs * 2 + saves * 0.15;
  }
  if (p.roleGroup === 'DEF') {
    return tklInt * 1.2 + ga * 1.5;
  }
  if (p.roleGroup === 'MID') {
    return ga * 1.4 + tklInt * 0.6;
  }
  return ga * 1.2 + gls * 0.3;
}

function formatSuggestionSummary(p: Player, extraPrefix?: string): string {
  let stats: string;
  if (p.roleGroup === 'GK') {
    const savePct = p.metrics['Save%'];
    const saves = Math.round(p.metrics['Saves'] ?? 0);
    const cs = Math.round(p.metrics['CS'] ?? 0);
    stats =
      savePct !== null && savePct !== undefined
        ? `Save% ${savePct.toFixed(1)}% · CS ${cs}`
        : `Saves ${saves} · CS ${cs}`;
  } else if (p.roleGroup === 'DEF') {
    const tklInt = Math.round((p.metrics['TklW'] ?? 0) + (p.metrics['Int'] ?? 0));
    const ga = Math.round(p.metrics['G+A'] ?? 0);
    stats = `Tkl+Int ${tklInt} · G+A ${ga}`;
  } else {
    const gls = Math.round(p.metrics['Gls'] ?? 0);
    const ast = Math.round(p.metrics['Ast'] ?? 0);
    stats = `Goals ${gls} · Assists ${ast}`;
  }
  return extraPrefix ? `${extraPrefix} · ${stats}` : stats;
}

/**
 * Builds the 3 curated "Compare against" groups for a player profile:
 * 1) 2 players closest in per-90 stats within the player's current role
 * 2) 2 players from mid-table clubs (ranked ~30th–70th percentile by league PPM)
 * 3) 3 of the best-performing players across roles
 */
export async function getCompareAgainstSuggestions(
  player: Player,
  minMinutes: number
): Promise<CompareAgainstGroups> {
  const { players, metricsById } = await loadDataset();
  const minSample = Math.max(minMinutes, 450);
  const isGK = player.roleGroup === 'GK';

  const compatible = players.filter(
    (p) => p.id !== player.id && p.minutes >= minSample && (p.roleGroup === 'GK') === isGK
  );

  const usedIds = new Set<string>([player.id]);

  // 1. Two close in stats for their current role (per-90 percentile similarity)
  const benchmark = await getRoleBenchmarks(player.roleGroup, minSample, 'per90');
  const axes = ROLE_SIMILARITY_AXES[player.roleGroup]
    .map((id) => metricsById[id])
    .filter((m): m is MetricDefinition => Boolean(m));

  const targetPcts = axes.map((metric) => {
    const val = getMetricValue(player, metric, 'per90');
    return computePercentileRank(val, benchmark.distributions[metric.id] || [], metric.lowerIsBetter);
  });

  const targetScore = getRolePerformanceScore(player);

  const sameRoleScored = compatible
    .filter((p) => p.roleGroup === player.roleGroup)
    .map((cand) => {
      let diffSum = 0;
      let count = 0;
      for (let i = 0; i < axes.length; i++) {
        const tPct = targetPcts[i];
        if (tPct === null) continue;
        const cVal = getMetricValue(cand, axes[i], 'per90');
        const cPct = computePercentileRank(
          cVal,
          benchmark.distributions[axes[i].id] || [],
          axes[i].lowerIsBetter
        );
        if (cPct === null) continue;
        diffSum += Math.abs(tPct - cPct);
        count++;
      }
      const meanPctDiff = count > 0 ? diffSum / count : 50;
      const outputGap = Math.abs(getRolePerformanceScore(cand) - targetScore) * 0.45;
      return {
        player: cand,
        distance: meanPctDiff + outputGap,
      };
    })
    .sort((a, b) => a.distance - b.distance);

  const closeInRole: CompareSuggestion[] = sameRoleScored.slice(0, 2).map((item) => {
    usedIds.add(item.player.id);
    return {
      player: item.player,
      subtitle: formatSuggestionSummary(item.player),
    };
  });

  // 2. Two in a mid-table team (squads ranked middle ~30%–70% in their domestic league by PPM)
  const squadPpmMap = new Map<string, { league: string; squad: string; sum: number; count: number }>();
  for (const p of players) {
    if (p.minutes < 450) continue;
    const ppm = p.metrics['PPM'];
    if (ppm === null || ppm === undefined || !Number.isFinite(ppm)) continue;
    const key = `${p.league}|${p.squad}`;
    const entry = squadPpmMap.get(key) ?? { league: p.league, squad: p.squad, sum: 0, count: 0 };
    entry.sum += ppm;
    entry.count += 1;
    squadPpmMap.set(key, entry);
  }

  const byLeague = new Map<string, Array<{ key: string; avgPpm: number }>>();
  for (const [key, entry] of squadPpmMap.entries()) {
    const arr = byLeague.get(entry.league) ?? [];
    arr.push({ key, avgPpm: entry.sum / entry.count });
    byLeague.set(entry.league, arr);
  }

  const midTableRankMap = new Map<string, number>();
  for (const list of byLeague.values()) {
    list.sort((a, b) => b.avgPpm - a.avgPpm);
    const n = list.length;
    const lo = Math.floor(n * 0.3);
    const hi = Math.ceil(n * 0.7) - 1;
    for (let i = lo; i <= hi; i++) {
      if (list[i]) {
        midTableRankMap.set(list[i].key, i + 1);
      }
    }
  }

  const midTableCandidates = compatible
    .filter(
      (p) =>
        !usedIds.has(p.id) &&
        p.squad !== player.squad &&
        midTableRankMap.has(`${p.league}|${p.squad}`)
    )
    .sort((a, b) => {
      const aSameRole = a.roleGroup === player.roleGroup ? 1 : 0;
      const bSameRole = b.roleGroup === player.roleGroup ? 1 : 0;
      if (aSameRole !== bSameRole) return bSameRole - aSameRole;
      return getRolePerformanceScore(b) - getRolePerformanceScore(a);
    });

  const midTable: CompareSuggestion[] = [];
  const usedMidSquads = new Set<string>();
  for (const cand of midTableCandidates) {
    if (midTable.length >= 2) break;
    if (usedMidSquads.has(cand.squad)) continue;
    usedMidSquads.add(cand.squad);
    usedIds.add(cand.id);
    const tablePos = midTableRankMap.get(`${cand.league}|${cand.squad}`);
    const prefix = tablePos ? `${cand.league} #${tablePos}` : cand.league;
    midTable.push({
      player: cand,
      subtitle: formatSuggestionSummary(cand, prefix),
    });
  }

  // Fallback if fewer than 2 distinct mid-table clubs matched
  if (midTable.length < 2) {
    for (const cand of midTableCandidates) {
      if (midTable.length >= 2) break;
      if (usedIds.has(cand.id)) continue;
      usedIds.add(cand.id);
      midTable.push({
        player: cand,
        subtitle: formatSuggestionSummary(cand, cand.league),
      });
    }
  }

  // 3. Three from the best in all roles
  const bestAcrossRoles: CompareSuggestion[] = [];
  if (isGK) {
    const topGks = compatible
      .filter((p) => !usedIds.has(p.id))
      .sort((a, b) => getRolePerformanceScore(b) - getRolePerformanceScore(a));
    const usedLeagues = new Set<string>();
    for (const gk of topGks) {
      if (bestAcrossRoles.length >= 3) break;
      if (usedLeagues.has(gk.league)) continue;
      usedLeagues.add(gk.league);
      usedIds.add(gk.id);
      bestAcrossRoles.push({
        player: gk,
        subtitle: formatSuggestionSummary(gk, gk.league),
      });
    }
    for (const gk of topGks) {
      if (bestAcrossRoles.length >= 3) break;
      if (usedIds.has(gk.id)) continue;
      usedIds.add(gk.id);
      bestAcrossRoles.push({
        player: gk,
        subtitle: formatSuggestionSummary(gk, gk.league),
      });
    }
  } else {
    const allOutfieldRoles: RoleGroup[] = ['FWD', 'WNG/AM', 'MID', 'DEF'];
    // Prioritize the 3 roles outside the player's current role first, then fall back to current role if needed
    const prioritizedRoles: RoleGroup[] = [
      ...allOutfieldRoles.filter((r) => r !== player.roleGroup),
      player.roleGroup,
    ];

    for (const role of prioritizedRoles) {
      if (bestAcrossRoles.length >= 3) break;
      const bestInRole = compatible
        .filter((p) => p.roleGroup === role && !usedIds.has(p.id))
        .sort((a, b) => getRolePerformanceScore(b) - getRolePerformanceScore(a))[0];

      if (bestInRole) {
        usedIds.add(bestInRole.id);
        bestAcrossRoles.push({
          player: bestInRole,
          subtitle: formatSuggestionSummary(bestInRole),
        });
      }
    }
  }

  return {
    closeInRole,
    midTable,
    bestAcrossRoles,
  };
}
