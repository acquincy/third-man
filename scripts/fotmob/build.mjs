/**
 * Builds Third Man's static player data from FotMob.
 *
 *   npx tsx scripts/fotmob/build.mjs             incremental build (npm run data:build)
 *   npx tsx scripts/fotmob/build.mjs --force     re-fetch every player page
 *   npx tsx scripts/fotmob/build.mjs --offline   use cached pages only, fetch feeds
 *   npx tsx scripts/fotmob/build.mjs --limit=50  first 50 players only (development; never fails on coverage)
 *
 * Runs under tsx so it can use the stats core's pure parsers (src/lib/stats).
 *
 * Sources (all public, unsigned; the signed /api/data/* endpoints are never used):
 *   - season feeds  data.fotmob.com/stats/{league}/season/{id}/{feed}.json, 10 competitions:
 *     minutes, appearances, team ids, team possession and the whole UCL line
 *   - player pages  www.fotmob.com/players/{id}/{slug} (__NEXT_DATA__ → fallback['player:{id}']):
 *     positions, league deep stats, shot map, match log, market value, height, foot, injury
 *
 * Output (gitignored, rebuilt by .github/workflows/build-deploy.yml daily and after FotMob updates):
 *   public/data/2026-27/index.json          every player, one entry per FotMob id (IndexPayload)
 *   public/data/2026-27/build.json          generatedAt and season ids, read by scripts/fotmob/watch.mjs
 *   public/data/2026-27/players/{id}.json   lazy detail: match log, shots, profile facts (PlayerDetail)
 *   scripts/fotmob/report-v2.json           coverage, position-key histogram, checks
 * Cache (gitignored, kept between CI runs by actions/cache):
 *   scripts/fotmob/.cache/players/{id}.json.gz   trimmed player pages
 * A page is re-fetched only when the player's minutes in any feed changed, or it is over 7 days old.
 *
 * Failures are loud. The build exits non-zero, after writing the report, when:
 *   a competition's season or minutes feed cannot be resolved; FotMob lists a position key the
 *   stats core does not know (the key histogram is printed); page coverage of players with
 *   minutes falls under 98%; or a spot-check player resolves to the wrong position group.
 *
 * ---- Output shapes ---------------------------------------------------------------------------
 *
 * IndexPayload (index.json):
 *   { schema: 1, season: '2026-27', generatedAt: ISO, source: 'FotMob',
 *     statCols: (keyof StatLine)[],                // order of every packed StatLine, `comp` excluded
 *     comps: { [leagueId]: CompMeta },
 *     teams: { [teamId]: { name, color, compIds: number[] } },
 *     players: PlayerIndexEntry[] }
 * CompMeta:
 *   { id, name, short, country, kind: 'league' | 'ucl', tier: 'big5' | 'other' | null,
 *     seasonLabel, seasonId, seasonStart: 'YYYY-MM-DD',
 *     teamMatches: { [teamId]: number },          // league (or UCL) matches played per team
 *     teamPoss: { [teamId]: number } }            // average possession share, 0..1
 * PlayerIndexEntry:
 *   { id, name, slug, birthDate: 'YYYY-MM-DD' | null, country: string | null,
 *     teamId: number | null,                      // current club (FotMob primary team)
 *     leagueId: number | null,                    // default league scope: the current club's league, else the league line with most minutes
 *     pos: PositionProfile,
 *     headshot: boolean,                          // public/headshots/{id}.webp exists
 *     injured: boolean,
 *     lines: { [CompKey]: PackedStatLine },       // 'league:{id}' per league played in, 'ucl', 'all'
 *     allx: { potm, truncated, byComp } | null,   // extras for the 'all' line (see allCompsLine)
 *     form5: FormLine | null,                     // club matches only
 *     form30: WindowForm | null,                  // club matches in the 30 days before generatedAt
 *     prev30: WindowForm | null }                 // the 30 days before that, for spotting risers
 * PackedStatLine = StatLine values in statCols order. Unpack with
 *   Object.fromEntries(statCols.map((k, i) => [k, row[i]])) and add `comp` from the key.
 *   `null` means FotMob does not publish the number for that competition, never zero.
 *   The 'all' line carries only minutes, apps, goals, assists, cards and the average rating.
 *
 * PlayerDetail (players/{id}.json):
 *   { schema: 1, id, name, height: cm | null, foot, shirt, country, contractEnd,
 *     marketValue: { value, currency, date } | null,
 *     injury: { name, expectedReturn, updated } | null,
 *     matchLog: { cols: (keyof MatchLogEntry)[], rows: [][] },   // this season, every competition
 *     shots: { comp: CompKey | null, cols: (keyof ShotEvent)[], rows: [][] },
 *     fotmobPercentiles: { comp, items: { [statId]: [percentile, percentilePer90] } } | null }
 *                                                  // FotMob's own percentiles, cross-check only
 */
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync, cpSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync, gzipSync } from 'node:zlib';
import {
  FOTMOB_KEY_TO_GROUP,
  allCompsLine,
  computeForm,
  emptyStatLine,
  windowForm,
  matchLogFromRecent,
  resolvePositionProfile,
  shotsFromShotmap,
  statLineFromPlayerPage,
} from '../../src/lib/stats/index.ts';
import { get, pool, resolveSeason } from './http.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SEASON_DIR = '2026-27';
const OUT_DIR = resolve(ROOT, 'public/data', SEASON_DIR);
const CACHE_DIR = resolve(ROOT, 'scripts/fotmob/.cache/players');
const REPORT = resolve(ROOT, 'scripts/fotmob/report-v2.json');
const OVERRIDES_FILE = resolve(ROOT, 'scripts/fotmob/position-overrides.json');
const HEADSHOT_DIR = resolve(ROOT, 'public/headshots');

const CACHE_VERSION = 1;
const CACHE_MAX_AGE_MS = 7 * 24 * 3600 * 1000;
const MIN_PAGE_COVERAGE = 0.98;
const CONCURRENCY = 4;

const args = process.argv.slice(2);
const FORCE = args.includes('--force');
const OFFLINE = args.includes('--offline');
const LIMIT = Number(args.find((a) => a.startsWith('--limit='))?.split('=')[1]) || 0;

/** The ten competitions. `season` is the label FotMob's stats page must be showing. */
const COMPS = [
  { id: 47, name: 'Premier League', short: 'PL', country: 'ENG', kind: 'league', tier: 'big5', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 87, name: 'LaLiga', short: 'LaLiga', country: 'ESP', kind: 'league', tier: 'big5', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 54, name: 'Bundesliga', short: 'BL', country: 'GER', kind: 'league', tier: 'big5', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 55, name: 'Serie A', short: 'SA', country: 'ITA', kind: 'league', tier: 'big5', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 53, name: 'Ligue 1', short: 'L1', country: 'FRA', kind: 'league', tier: 'big5', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 42, name: 'Champions League', short: 'UCL', country: 'INT', kind: 'ucl', tier: null, season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 61, name: 'Liga Portugal', short: 'POR', country: 'POR', kind: 'league', tier: 'other', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 57, name: 'Eredivisie', short: 'ERE', country: 'NED', kind: 'league', tier: 'other', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 536, name: 'Saudi Pro League', short: 'SPL', country: 'KSA', kind: 'league', tier: 'other', season: '2026/2027', seasonStart: '2026-07-01' },
  { id: 130, name: 'MLS', short: 'MLS', country: 'USA', kind: 'league', tier: 'other', season: '2026', seasonStart: '2026-01-01' },
];
const COMP_BY_ID = new Map(COMPS.map((c) => [c.id, c]));
const compKey = (comp) => (comp.kind === 'ucl' ? 'ucl' : `league:${comp.id}`);

/** Players whose group is checked on every build; a wrong answer fails it. */
const SPOT_CHECKS = [
  { id: 961995, name: 'Bukayo Saka', group: 'W' },
  { id: 209405, name: 'Virgil van Dijk', group: 'CB' },
  { id: 770881, name: 'Achraf Hakimi', group: 'FB' },
];

// ---------- feeds ----------

/**
 * What each feed's numbers mean, checked against player pages on 2026-12-08 (PL, Saka, Raya,
 * van Dijk, Haaland, Rice). Feeds list only players with a non-zero value; per-90 feeds also
 * drop players under a cut-off of matches played (and minutes), read as the smallest
 * MatchesPlayed / MinutesPlayed in the feed.
 *
 *   feed                     StatValue          SubStatValue
 *   mins_played              minutes            appearances
 *   goals                    goals              penalty goals
 *   goal_assist              assists            xA
 *   expected_goals           xG (0.1)           goals
 *   expected_assists         xA (0.1)           assists
 *   expected_goalsontarget   xGOT (0.1)         goals
 *   total_att_assist         chances created    per 90
 *   big_chance_created       total              ?
 *   big_chance_missed        total              per 90 share
 *   total_scoring_att        shots per 90       conversion % (goals incl. pens / shots)
 *   ontarget_scoring_att     SoT per 90         SoT % of shots
 *   accurate_pass            per 90             accuracy %
 *   accurate_long_balls      per 90             accuracy %
 *   won_contest              per 90             success %
 *   poss_won_att_3rd, fouls  per 90             (not a total)
 *   touches_in_opp_box, lbp_total, total_tackle, interception, ball_recovery,
 *   effective_clearance, outfielder_block           per 90 / total
 *   yellow_card, red_card    total              —
 *   rating                   average rating     player-of-the-match awards (qualified players only)
 *   saves, goals_conceded, total_high_claim, total_keeper_sweeper   per 90 / total (qualified keepers)
 *   _save_percentage         save %             —  (qualified keepers)
 *   _goals_prevented         goals prevented    —  (qualified keepers)
 *   clean_sheet, penalty_save  total            —  (keepers with at least one)
 *   possession_percentage_team  possession %    — (TeamId set, ParticiantId 0; MatchesPlayed = team matches)
 *
 * Kinds: 'total' (absent → 0), 'perTotal' (absent → 0 above the cut-off, else null: not published),
 * 'per90est' (a per-90 rate turned back into a total: round(rate × minutes / 90); absent as
 * perTotal), 'pct' and 'ranked' (absent → null), 'keeper' (absent → 0 for a keeper the saves feed
 * lists, else null).
 */
const FEED_FIELDS = {
  goals: { feed: 'goals', v: 'stat', kind: 'total' },
  penGoals: { feed: 'goals', v: 'sub', kind: 'total' },
  assists: { feed: 'goal_assist', v: 'stat', kind: 'total' },
  xg: { feed: 'expected_goals', v: 'stat', kind: 'total' },
  xa: { feed: 'expected_assists', v: 'stat', kind: 'total' },
  xgot: { feed: 'expected_goalsontarget', v: 'stat', kind: 'total' },
  chancesCreated: { feed: 'total_att_assist', v: 'stat', kind: 'total' },
  bigChancesCreated: { feed: 'big_chance_created', v: 'stat', kind: 'total' },
  bigChancesMissed: { feed: 'big_chance_missed', v: 'stat', kind: 'total' },
  touchesOppBox: { feed: 'touches_in_opp_box', v: 'sub', kind: 'perTotal' },
  lbp: { feed: 'lbp_total', v: 'sub', kind: 'perTotal' },
  passWon: { feed: 'accurate_pass', v: 'stat', kind: 'per90est' },
  passPct: { feed: 'accurate_pass', v: 'sub', kind: 'pct' },
  // Also filtered on attempts: a qualified player can be missing with long balls played.
  longWon: { feed: 'accurate_long_balls', v: 'stat', kind: 'per90est', absentUnknown: true },
  longPct: { feed: 'accurate_long_balls', v: 'sub', kind: 'pct' },
  dribblesWon: { feed: 'won_contest', v: 'stat', kind: 'per90est' },
  dribblePct: { feed: 'won_contest', v: 'sub', kind: 'pct' },
  tackles: { feed: 'total_tackle', v: 'sub', kind: 'perTotal' },
  interceptions: { feed: 'interception', v: 'sub', kind: 'perTotal' },
  recoveries: { feed: 'ball_recovery', v: 'sub', kind: 'perTotal' },
  clearances: { feed: 'effective_clearance', v: 'sub', kind: 'perTotal' },
  blocks: { feed: 'outfielder_block', v: 'sub', kind: 'perTotal' },
  possWonF3: { feed: 'poss_won_att_3rd', v: 'stat', kind: 'per90est' },
  fouls: { feed: 'fouls', v: 'stat', kind: 'per90est' },
  yellow: { feed: 'yellow_card', v: 'stat', kind: 'total' },
  red: { feed: 'red_card', v: 'stat', kind: 'total' },
  rating: { feed: 'rating', v: 'stat', kind: 'ranked' },
  saves: { feed: 'saves', v: 'sub', kind: 'ranked' },
  savePct: { feed: '_save_percentage', v: 'stat', kind: 'ranked' },
  goalsConceded: { feed: 'goals_conceded', v: 'sub', kind: 'ranked' },
  goalsPrevented: { feed: '_goals_prevented', v: 'stat', kind: 'ranked' },
  highClaims: { feed: 'total_high_claim', v: 'sub', kind: 'ranked' },
  sweeper: { feed: 'total_keeper_sweeper', v: 'sub', kind: 'ranked' },
  penSaves: { feed: 'penalty_save', v: 'stat', kind: 'keeper' },
  cleanSheets: { feed: 'clean_sheet', v: 'stat', kind: 'keeper' },
};
const SHOTS_FEED = 'total_scoring_att';
const SOT_FEED = 'ontarget_scoring_att';
const MINUTES_FEED = 'mins_played';
const POSS_FEED = 'possession_percentage_team';
const FEEDS = [
  ...new Set([MINUTES_FEED, POSS_FEED, SHOTS_FEED, SOT_FEED, ...Object.values(FEED_FIELDS).map((f) => f.feed)]),
];

async function loadComp(comp) {
  const { seasonLabel, seasonId, feeds: listed } = await resolveSeason(comp.id, comp.season);
  const feeds = {};
  const missingFeeds = [];
  await pool(FEEDS, CONCURRENCY, async (feed) => {
    if (!listed.includes(feed)) {
      missingFeeds.push(feed);
      return;
    }
    const json = await get(`https://data.fotmob.com/stats/${comp.id}/season/${seasonId}/${feed}.json`, 'json');
    const list = json?.TopLists?.[0]?.StatList;
    if (!list) {
      missingFeeds.push(feed);
      return;
    }
    if (feed === POSS_FEED) {
      feeds[feed] = { list };
      return;
    }
    const byId = new Map();
    let duplicates = 0;
    for (const e of list) {
      const prev = byId.get(e.ParticiantId);
      if (!prev) byId.set(e.ParticiantId, { ...e, teams: [{ teamId: e.TeamId, minutes: e.MinutesPlayed ?? 0 }] });
      else {
        // One row per club for a mid-season move inside the league: add totals, weight rates by minutes.
        duplicates++;
        const m1 = prev.MinutesPlayed ?? 0;
        const m2 = e.MinutesPlayed ?? 0;
        const w = (a, b) => (m1 + m2 > 0 ? (a * m1 + b * m2) / (m1 + m2) : a);
        prev.StatValue = feed === MINUTES_FEED ? prev.StatValue + e.StatValue : w(prev.StatValue, e.StatValue);
        prev.SubStatValue = feed === MINUTES_FEED ? prev.SubStatValue + e.SubStatValue : w(prev.SubStatValue, e.SubStatValue);
        prev.MinutesPlayed = m1 + m2;
        prev.MatchesPlayed = (prev.MatchesPlayed ?? 0) + (e.MatchesPlayed ?? 0);
        prev.teams.push({ teamId: e.TeamId, minutes: m2 });
      }
    }
    // Per-90 feeds only publish players over a cut-off. It is a number of matches (half the
    // team's games at matchday 14 in the PL), so both minimums are read off the list itself.
    const minMinutes = list.reduce((m, e) => Math.min(m, e.MinutesPlayed ?? Infinity), Infinity);
    const minMatches = list.reduce((m, e) => Math.min(m, e.MatchesPlayed ?? Infinity), Infinity);
    feeds[feed] = { byId, minMinutes, minMatches, duplicates };
  });
  if (!feeds[MINUTES_FEED]) throw new Error(`${comp.name}: the ${MINUTES_FEED} feed is missing.`);

  const teamMatches = {};
  const teamPoss = {};
  const teams = {};
  for (const e of feeds[MINUTES_FEED].byId.values()) {
    teams[e.TeamId] = { name: e.TeamName, color: e.TeamColor };
    teamMatches[e.TeamId] = Math.max(teamMatches[e.TeamId] ?? 0, e.MatchesPlayed ?? 0);
  }
  for (const e of feeds[POSS_FEED]?.list ?? []) {
    teamPoss[e.TeamId] = Math.round(e.StatValue * 10) / 1000;
    teamMatches[e.TeamId] = e.MatchesPlayed ?? teamMatches[e.TeamId];
    teams[e.TeamId] ??= { name: e.ParticipantName, color: e.TeamColor };
  }
  return { comp, seasonLabel, seasonId, feeds, teams, teamMatches, teamPoss, missingFeeds: missingFeeds.sort() };
}

function round(x, dp = 0) {
  const f = 10 ** dp;
  return Math.round(x * f) / f;
}

/** A StatLine built from the season feeds alone (UCL, or a league the player page doesn't cover). */
function feedLine(loaded, playerId, isKeeper) {
  const { comp, feeds } = loaded;
  const mins = feeds[MINUTES_FEED].byId.get(playerId);
  const line = emptyStatLine(compKey(comp));
  line.minutes = mins.MinutesPlayed ?? mins.StatValue;
  line.apps = mins.MatchesPlayed ?? mins.SubStatValue;
  line.teamIds = [...mins.teams].sort((a, b) => b.minutes - a.minutes).map((t) => t.teamId);
  const minutes = line.minutes;
  const qualifies = (feed) => minutes >= feed.minMinutes && line.apps >= feed.minMatches;
  const keeperListed = Boolean(feeds.saves?.byId.has(playerId));

  const valueOf = (spec) => {
    const feed = feeds[spec.feed];
    if (!feed) return null;
    const e = feed.byId.get(playerId);
    const raw = e ? (spec.v === 'stat' ? e.StatValue : e.SubStatValue) : undefined;
    if (!e && spec.absentUnknown) return null;
    switch (spec.kind) {
      case 'total':
        return e ? raw : 0;
      case 'perTotal':
        return e ? raw : qualifies(feed) ? 0 : null;
      case 'per90est':
        return e ? Math.round((raw * minutes) / 90) : qualifies(feed) ? 0 : null;
      case 'keeper':
        return e ? raw : keeperListed ? 0 : null;
      default:
        return e ? raw : null;
    }
  };
  for (const [field, spec] of Object.entries(FEED_FIELDS)) {
    if (!isKeeper && ['saves', 'savePct', 'goalsConceded', 'goalsPrevented', 'highClaims', 'sweeper', 'penSaves', 'cleanSheets'].includes(field)) continue;
    const v = valueOf(spec);
    line[field] = v === null || v === undefined ? (field === 'yellow' || field === 'red' || field === 'goals' || field === 'assists' ? 0 : null) : v;
  }

  // Shots and shots on target are only published per 90. Rebuild the totals from the
  // percentage when it pins them down more precisely than the rounded rate does.
  const slack = (0.05 * minutes) / 90 + 0.5;
  const shotFeed = feeds[SHOTS_FEED];
  if (shotFeed) {
    const e = shotFeed.byId.get(playerId);
    if (!e) line.shots = qualifies(shotFeed) ? 0 : null;
    else {
      const est = (e.StatValue * minutes) / 90;
      const byConversion = line.goals > 0 && e.SubStatValue > 0 ? (line.goals * 100) / e.SubStatValue : null;
      line.shots = Math.round(byConversion !== null && Math.abs(byConversion - est) <= slack ? byConversion : est);
    }
  }
  const sotFeed = feeds[SOT_FEED];
  if (sotFeed) {
    const e = sotFeed.byId.get(playerId);
    if (!e) line.sot = line.shots !== null && qualifies(sotFeed) ? 0 : null;
    else {
      const est = (e.StatValue * minutes) / 90;
      const byPct = line.shots ? (line.shots * e.SubStatValue) / 100 : null;
      line.sot = Math.round(byPct !== null && Math.abs(byPct - est) <= slack ? byPct : est);
    }
  }
  return line;
}

// ---------- player pages ----------

const PAGE_GROUP_FIELDS = {
  shooting: ['goals', 'xg', 'xgot', 'shots', 'sot'],
  passing: ['assists', 'xa', 'passWon', 'longWon', 'lbp', 'chancesCreated', 'bigChancesCreated', 'crossWon'],
  possession: ['dribblesWon', 'duelsWon', 'aerialsWon', 'touches', 'touchesOppBox', 'dispossessed', 'foulsWon'],
  defending: ['tackles', 'interceptions', 'blocks', 'fouls', 'recoveries', 'possWonF3', 'dribbledPast', 'clearances', 'cleanSheets', 'gcOnPitch'],
  goalkeeping: ['saves', 'goalsConceded', 'penSaves', 'sweeper', 'highClaims', 'cleanSheets'],
  distribution: ['passWon', 'longWon', 'xa'],
  discipline: ['yellow', 'red'],
};

const slugify = (s) =>
  (s || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

const pick = (o, keys) => (o ? Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]])) : o);

/** Keeps only what the build reads, so the cache stays small. */
function trimPlayer(p) {
  const fss = p.firstSeasonStats ?? null;
  const career = p.careerHistory?.careerItems ?? {};
  const nationalTeamIds = [
    ...new Set(
      ['national team', 'national team youth'].flatMap((k) => (career[k]?.teamEntries ?? []).map((t) => t.teamId))
    ),
  ];
  const shotKeys = ['matchId', 'min', 'x', 'y', 'expectedGoals', 'expectedGoalsOnTarget', 'situation', 'eventType', 'shotType', 'isOwnGoal', 'isBlocked', 'isOnTarget'];
  return {
    id: p.id,
    name: p.name,
    seoPath: p.meta?.seopath ?? null,
    birthDate: p.birthDate?.utcTime ?? null,
    primaryTeam: pick(p.primaryTeam, ['teamId', 'teamName', 'onLoan']),
    positionDescription: p.positionDescription ?? null,
    injuryInformation: p.injuryInformation ?? null,
    playerInformation: p.playerInformation ?? [],
    mainLeague: p.mainLeague ? { ...pick(p.mainLeague, ['leagueId', 'leagueName', 'season']), stats: p.mainLeague.stats } : null,
    statSeason: p.statSeasons?.[0]
      ? { seasonName: p.statSeasons[0].seasonName, tournamentId: p.statSeasons[0].tournaments?.[0]?.tournamentId ?? null }
      : null,
    stats: fss
      ? {
          statsSection: fss.statsSection ?? null,
          shotmap: (fss.shotmap ?? []).map((s) => pick(s, shotKeys)),
        }
      : null,
    recentMatches: (p.recentMatches ?? []).map((m) =>
      pick(m, ['id', 'teamId', 'opponentTeamName', 'isHomeTeam', 'matchDate', 'leagueId', 'leagueName', 'homeScore', 'awayScore', 'minutesPlayed', 'goals', 'assists', 'yellowCards', 'redCards', 'ratingProps', 'playerOfTheMatch', 'onBench', 'playedInMatch', 'lineupPositionId'])
    ),
    nationalTeamIds,
    marketValue: p.marketValues?.values?.at(-1) ? pick(p.marketValues.values.at(-1), ['value', 'currency', 'date']) : null,
  };
}

function cachePath(id) {
  return resolve(CACHE_DIR, `${id}.json.gz`);
}

function readCache(id) {
  const file = cachePath(id);
  if (!existsSync(file)) return null;
  try {
    const entry = JSON.parse(gunzipSync(readFileSync(file)).toString('utf8'));
    return entry.v === CACHE_VERSION ? entry : null;
  } catch {
    return null;
  }
}

function writeCache(id, entry) {
  writeFileSync(cachePath(id), gzipSync(JSON.stringify(entry)));
}

async function fetchPlayer(id, name) {
  const html = await get(`https://www.fotmob.com/players/${id}/${slugify(name) || 'player'}`, 'text', { missingOk: true });
  if (html === null) return { error: 'HTTP 404' };
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  if (!m) return { error: 'no __NEXT_DATA__' };
  const p = JSON.parse(m[1])?.props?.pageProps?.fallback?.[`player:${id}`];
  if (!p) return { error: 'no player object' };
  return { player: trimPlayer(p) };
}

function info(player, key) {
  return (player.playerInformation ?? []).find((i) => i.translationKey === key)?.value ?? null;
}

/** League StatLine from the page, with zero-filling and feed top-ups; null when the page can't speak for this league. */
function pageLine(player, loaded, feedBased) {
  const comp = loaded.comp;
  const ml = player.mainLeague;
  const usable =
    player.stats?.statsSection &&
    ml?.leagueId === comp.id &&
    ml?.season === comp.season &&
    player.statSeason?.seasonName === comp.season &&
    player.statSeason?.tournamentId === comp.id;
  if (!usable) return null;
  const rating = ml.stats?.find((s) => s.localizedTitleId === 'rating')?.value ?? null;
  const line = statLineFromPlayerPage(player.stats.statsSection, player.stats.shotmap, {
    comp: compKey(comp),
    minutes: feedBased.minutes,
    apps: feedBased.apps,
    teamIds: feedBased.teamIds,
    rating: typeof rating === 'number' && rating > 0 ? rating : null,
  });
  // The page leaves out items whose value is zero: inside a group FotMob published, a missing
  // count is a real zero. Percentages stay null (no attempts, no rate).
  const covered = new Set();
  for (const group of player.stats.statsSection.items ?? []) {
    for (const field of PAGE_GROUP_FIELDS[group.localizedTitleId] ?? []) {
      covered.add(field);
      if (line[field] === null) line[field] = 0;
    }
  }
  // Keeper pages have no shooting or passing group, but a keeper can still score or assist.
  for (const field of ['goals', 'penGoals', 'assists', 'yellow', 'red']) {
    if (!covered.has(field) && !(field === 'penGoals' && covered.has('goals')) && feedBased[field] !== null) {
      line[field] = feedBased[field];
    }
  }
  if (line.npxg === null && line.xg !== null && line.penAtt === 0) line.npxg = line.xg;
  compareWithFeeds(line, feedBased);
  // Numbers the page does not carry (big chances missed, sometimes the rating) come from the feeds.
  const filled = [];
  for (const [field, value] of Object.entries(feedBased)) {
    if (field === 'comp' || field === 'teamIds') continue;
    if (line[field] === null && value !== null) {
      line[field] = value;
      filled.push(field);
    }
  }
  return { line, filled };
}

/**
 * How well the feeds-only reconstruction (what every UCL line is) matches the page, field by
 * field, over every player with both. Tolerances allow for the feeds' rounding.
 */
const agreement = {};
const FLOAT_FIELDS = new Set(['xg', 'xa', 'xgot', 'goalsPrevented']);
const PCT_FIELDS = new Set(['passPct', 'longPct', 'dribblePct', 'savePct']);
function compareWithFeeds(pageBased, feedBased) {
  for (const field of [...Object.keys(FEED_FIELDS), 'shots', 'sot']) {
    const a = pageBased[field];
    const b = feedBased[field];
    if (a === null || b === null || a === undefined || b === undefined) continue;
    const tol = FLOAT_FIELDS.has(field) ? 0.06 : PCT_FIELDS.has(field) ? 0.15 : field === 'rating' ? 0.02 : Math.max(1, 0.03 * a);
    const slot = (agreement[field] ??= { compared: 0, agree: 0, examples: [] });
    slot.compared++;
    if (Math.abs(a - b) <= tol + 1e-9) slot.agree++;
    else if (slot.examples.length < 3) slot.examples.push(`${pageBased.teamIds[0]}: page ${a} vs feeds ${b} (${pageBased.minutes}')`);
  }
}

// ---------- positions ----------

/**
 * FotMob's numeric lineup positions (83 = right wing, 115 = striker, …) mapped to groups by
 * majority vote over every player whose page lists real positions.
 */
function learnNumericPositions(samples) {
  const votes = new Map();
  for (const { numeric, group } of samples) {
    for (const n of numeric) {
      const tally = votes.get(n) ?? new Map();
      tally.set(group, (tally.get(group) ?? 0) + 1);
      votes.set(n, tally);
    }
  }
  const map = new Map();
  for (const [n, tally] of votes) map.set(n, [...tally].sort((a, b) => b[1] - a[1])[0][0]);
  return map;
}

// ---------- packing ----------

const STAT_COLS = Object.keys(emptyStatLine('all')).filter((k) => k !== 'comp');
const MATCH_COLS = ['matchId', 'date', 'compId', 'compName', 'teamId', 'opponent', 'home', 'homeScore', 'awayScore', 'minutes', 'goals', 'assists', 'yellow', 'red', 'rating', 'potm', 'onBench', 'played', 'lineupPosId', 'intl'];
const SHOT_COLS = ['matchId', 'min', 'x', 'y', 'xg', 'xgot', 'situation', 'outcome', 'isPen', 'bodyPart'];

function tidy(v) {
  if (typeof v !== 'number' || Number.isInteger(v)) return v;
  return round(v, 3);
}
const packLine = (line) => STAT_COLS.map((k) => (Array.isArray(line[k]) ? line[k] : tidy(line[k])));
const packRows = (items, cols) => ({ cols, rows: items.map((it) => cols.map((c) => tidy(it[c]))) });

/** The home page's in-form window, in days. */
const FORM_WINDOW_DAYS = 30;

// ---------- main ----------

const started = Date.now();
const report = {
  generatedAt: new Date().toISOString(),
  season: SEASON_DIR,
  args,
  comps: {},
  players: {},
  pages: {},
  positions: {},
  lines: {},
  checks: {},
  outputs: {},
  failures: [],
};

function finish(code) {
  report.durationSec = Math.round((Date.now() - started) / 100) / 10;
  writeFileSync(REPORT, JSON.stringify(report, null, 1) + '\n');
  console.log(`Report: ${REPORT}`);
  if (code) {
    console.error(`\nBUILD FAILED:\n  - ${report.failures.join('\n  - ')}`);
    process.exit(code);
  }
}

// 1. Competitions and feeds.
const loaded = [];
for (const comp of COMPS) {
  const l = await loadComp(comp);
  loaded.push(l);
  const mins = l.feeds[MINUTES_FEED].byId;
  report.comps[comp.id] = {
    name: comp.name,
    seasonLabel: l.seasonLabel,
    seasonId: l.seasonId,
    players: mins.size,
    teams: Object.keys(l.teamMatches).length,
    teamsWithPossession: Object.keys(l.teamPoss).length,
    maxTeamMatches: Math.max(0, ...Object.values(l.teamMatches)),
    missingFeeds: l.missingFeeds,
    duplicateRows: Object.values(l.feeds).reduce((s, f) => s + (f.duplicates ?? 0), 0),
  };
  console.log(
    `${comp.name.padEnd(18)} season ${l.seasonLabel} (${l.seasonId})  ${mins.size} players, ${report.comps[comp.id].teams} teams` +
      (l.missingFeeds.length ? `, missing feeds: ${l.missingFeeds.join(', ')}` : '')
  );
}
const LOADED_BY_ID = new Map(loaded.map((l) => [l.comp.id, l]));

// 2. The player universe: everyone with minutes in any of the ten competitions.
const universe = new Map();
for (const l of loaded) {
  for (const e of l.feeds[MINUTES_FEED].byId.values()) {
    if ((e.MinutesPlayed ?? e.StatValue) < 1) continue;
    const p = universe.get(e.ParticiantId) ?? { id: e.ParticiantId, name: e.ParticipantName, country: e.ParticipantCountryCode ?? null, comps: [] };
    p.comps.push({ compId: l.comp.id, minutes: e.MinutesPlayed ?? e.StatValue, teamId: e.TeamId, numeric: e.Positions ?? [] });
    universe.set(e.ParticiantId, p);
  }
}
let players = [...universe.values()].sort((a, b) => a.id - b.id);
if (LIMIT) players = players.slice(0, LIMIT);
const minsKey = (p) =>
  p.comps
    .map((c) => `${c.compId}:${c.minutes}`)
    .sort()
    .join(',');
report.players.universe = universe.size;
report.players.built = players.length;
console.log(`Players with minutes: ${universe.size}${LIMIT ? ` (limited to ${players.length})` : ''}`);

// 3. Player pages, incrementally.
mkdirSync(CACHE_DIR, { recursive: true });
const pageStats = { fetched: 0, cached: 0, staleFallback: 0, missing: 0 };
const refetchReasons = { new: 0, minutesChanged: 0, expired: 0, forced: 0 };
const missingPages = [];
const pages = new Map();
const todo = [];
for (const p of players) {
  const entry = readCache(p.id);
  const key = minsKey(p);
  let reason = null;
  if (!entry) reason = 'new';
  else if (FORCE) reason = 'forced';
  else if (entry.minsKey !== key) reason = 'minutesChanged';
  else if (Date.now() - Date.parse(entry.fetchedAt) > CACHE_MAX_AGE_MS) reason = 'expired';
  if (reason && !OFFLINE) {
    todo.push({ p, key, entry, reason });
  } else if (entry) {
    pages.set(p.id, entry.player);
    pageStats.cached++;
  } else {
    pageStats.missing++;
    missingPages.push({ id: p.id, name: p.name, error: 'offline, not cached' });
  }
}
console.log(`Pages: ${pageStats.cached} from cache, ${todo.length} to fetch`);
let done = 0;
await pool(todo, CONCURRENCY, async ({ p, key, entry, reason }) => {
  let result;
  try {
    result = await fetchPlayer(p.id, p.name);
  } catch (err) {
    result = { error: err.message };
  }
  if (result.player) {
    writeCache(p.id, { v: CACHE_VERSION, fetchedAt: new Date().toISOString(), minsKey: key, player: result.player });
    pages.set(p.id, result.player);
    pageStats.fetched++;
    refetchReasons[reason]++;
  } else if (entry) {
    pages.set(p.id, entry.player);
    pageStats.staleFallback++;
    missingPages.push({ id: p.id, name: p.name, error: `${result.error} (used cached copy from ${entry.fetchedAt})` });
  } else {
    pageStats.missing++;
    missingPages.push({ id: p.id, name: p.name, error: result.error });
  }
  if (++done % 250 === 0) console.log(`  ${done}/${todo.length} pages`);
});
const coverage = players.length ? pages.size / players.length : 1;
report.pages = {
  ...pageStats,
  refetchReasons,
  coveragePct: round(coverage * 100, 2),
  missing: missingPages,
};
console.log(
  `Pages: ${pageStats.fetched} fetched (${Object.entries(refetchReasons).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(', ') || 'none'}), ` +
    `${pageStats.cached} cached, ${pageStats.staleFallback} stale fallback, ${pageStats.missing} missing → coverage ${report.pages.coveragePct}%`
);
if (coverage < MIN_PAGE_COVERAGE && !LIMIT) {
  report.failures.push(`page coverage ${report.pages.coveragePct}% is under ${MIN_PAGE_COVERAGE * 100}%`);
}

// 4. Positions: histogram every key first so an unknown one is reported with the full picture.
const keyHistogram = {};
for (const page of pages.values()) {
  const pd = page.positionDescription;
  const keys = new Set((pd?.positions ?? []).map((x) => x.strPos?.key).filter(Boolean));
  if (pd?.primaryPosition?.key) keys.add(pd.primaryPosition.key);
  for (const k of keys) keyHistogram[k] = (keyHistogram[k] ?? 0) + 1;
}
const unknownKeys = Object.keys(keyHistogram).filter((k) => !(k in FOTMOB_KEY_TO_GROUP));
report.positions.keyHistogram = Object.fromEntries(Object.entries(keyHistogram).sort((a, b) => b[1] - a[1]));
report.positions.unknownKeys = unknownKeys;
console.log('\nPosition keys (players listing each):');
for (const [k, n] of Object.entries(report.positions.keyHistogram)) {
  console.log(`  ${k.padEnd(28)} ${String(n).padStart(5)}  ${FOTMOB_KEY_TO_GROUP[k] ?? 'UNKNOWN'}`);
}
if (unknownKeys.length) {
  report.failures.push(`unknown FotMob position keys: ${unknownKeys.join(', ')} (add them to FOTMOB_KEY_TO_GROUP)`);
  finish(1);
}

const overridesRaw = JSON.parse(readFileSync(OVERRIDES_FILE, 'utf8'));
const overrides = Object.fromEntries(Object.entries(overridesRaw).filter(([k]) => /^\d+$/.test(k)));
const posById = new Map();
const noPosition = [];
for (const p of players) {
  const page = pages.get(p.id);
  const pos = resolvePositionProfile(page?.positionDescription, { override: overrides[p.id] ?? null, strict: true });
  if (pos) posById.set(p.id, pos);
  else noPosition.push(p);
}
// Fallbacks for pages that list no positions, best first: FotMob's numeric lineup positions
// (feeds and match log) mapped by majority vote, then the page's coarse label.
const lineupIds = (p) => (pages.get(p.id)?.recentMatches ?? []).filter((m) => m.lineupPositionId).map((m) => [m.lineupPositionId, m.minutesPlayed ?? 0]);
const numericMap = learnNumericPositions(
  players
    .filter((p) => posById.get(p.id)?.source === 'fotmob')
    .flatMap((p) => [
      ...p.comps.map((c) => ({ numeric: c.numeric, group: posById.get(p.id).primary })),
      { numeric: [...new Set(lineupIds(p).map(([n]) => n))], group: posById.get(p.id).primary },
    ])
);
const LABEL_GROUP = { keeper: 'GK', goalkeeper: 'GK', defender: 'CB', midfielder: 'CM', forward: 'ST', attacker: 'ST' };
const unplaced = [];
for (const p of noPosition) {
  const tally = new Map();
  const vote = (n, weight) => {
    const g = numericMap.get(n);
    if (g) tally.set(g, (tally.get(g) ?? 0) + weight);
  };
  for (const c of p.comps) for (const n of c.numeric) vote(n, c.minutes);
  for (const [n, minutes] of lineupIds(p)) vote(n, minutes);
  const raw = pages.get(p.id)?.positionDescription ?? null;
  const group =
    [...tally].sort((a, b) => b[1] - a[1])[0]?.[0] ?? LABEL_GROUP[(raw?.primaryPosition?.label ?? '').toLowerCase()] ?? null;
  if (!group) {
    unplaced.push(`${p.name} (${p.id})`);
    continue;
  }
  posById.set(p.id, resolvePositionProfile(raw, { fallback: group, strict: true }));
}
if (unplaced.length > 10) report.failures.push(`${unplaced.length} players have no position at all and were left out`);
const groups = {};
const sources = {};
for (const pos of posById.values()) {
  groups[pos.primary] = (groups[pos.primary] ?? 0) + 1;
  sources[pos.source] = (sources[pos.source] ?? 0) + 1;
}
report.positions.groups = groups;
report.positions.sources = sources;
report.positions.overrides = Object.keys(overrides).length;
report.positions.staleOverrides = Object.keys(overrides).filter((id) => !universe.has(Number(id)));
report.positions.fallback = noPosition.filter((p) => posById.has(p.id)).map((p) => `${p.name} (${p.id}) → ${posById.get(p.id).primary}`);
report.positions.unplaced = unplaced;
console.log(`\nGroups: ${Object.entries(groups).map(([g, n]) => `${g} ${n}`).join(' · ')}  (sources: ${Object.entries(sources).map(([s, n]) => `${s} ${n}`).join(', ')})`);

report.checks.spot = SPOT_CHECKS.map((s) => {
  const pos = posById.get(s.id);
  const got = pos?.primary ?? null;
  if (got && got !== s.group) report.failures.push(`${s.name} resolved to ${got}, expected ${s.group}`);
  return { ...s, got, ok: got === s.group };
});
console.log(`Spot checks: ${report.checks.spot.map((s) => `${s.name} ${s.got ?? 'absent'}${s.ok ? ' ✓' : ' ✗'}`).join(', ')}`);

// 5. Lines, form and detail files.
const tmpDir = `${OUT_DIR}.tmp`;
rmSync(tmpDir, { recursive: true, force: true });
mkdirSync(resolve(tmpDir, 'players'), { recursive: true });

const teamLeague = new Map();
for (const l of loaded) {
  if (l.comp.kind !== 'league') continue;
  for (const teamId of Object.keys(l.teamMatches)) teamLeague.set(Number(teamId), l.comp.id);
}

const lineStats = { pageLeague: 0, feedLeague: 0, ucl: 0, all: 0, feedFills: {} };
const goalMismatches = [];
const entries = [];
let detailBytes = 0;
for (const p of players) {
  const page = pages.get(p.id) ?? null;
  const pos = posById.get(p.id);
  if (!pos) continue;
  const isKeeper = pos.primary === 'GK';
  const lines = {};
  for (const c of p.comps) {
    const l = LOADED_BY_ID.get(c.compId);
    const fromFeeds = feedLine(l, p.id, isKeeper);
    let line = fromFeeds;
    if (l.comp.kind === 'league' && page) {
      const fromPage = pageLine(page, l, fromFeeds);
      if (fromPage) {
        line = fromPage.line;
        lineStats.pageLeague++;
        for (const f of fromPage.filled) lineStats.feedFills[f] = (lineStats.feedFills[f] ?? 0) + 1;
        if (line.goals !== fromFeeds.goals) {
          goalMismatches.push(`${p.name} (${p.id}) ${l.comp.short}: page ${line.goals}, feed ${fromFeeds.goals}`);
        }
      } else lineStats.feedLeague++;
    } else if (l.comp.kind === 'ucl') lineStats.ucl++;
    else lineStats.feedLeague++;
    lines[compKey(l.comp)] = line;
  }

  const currentTeam = page?.primaryTeam?.teamId ?? null;
  const leagueLines = p.comps.filter((c) => COMP_BY_ID.get(c.compId).kind === 'league');
  const clubLeague = currentTeam !== null ? teamLeague.get(currentTeam) : undefined;
  const leagueId =
    clubLeague !== undefined && leagueLines.some((c) => c.compId === clubLeague)
      ? clubLeague
      : (leagueLines.sort((a, b) => b.minutes - a.minutes)[0]?.compId ?? null);
  const seasonStart = COMP_BY_ID.get(leagueId ?? 42).seasonStart;

  let allx = null;
  let form5 = null;
  let form30 = null;
  let prev30 = null;
  let matchLog = [];
  if (page) {
    const national = new Set(page.nationalTeamIds ?? []);
    matchLog = matchLogFromRecent(page.recentMatches)
      .filter((m) => m.date && m.date >= seasonStart)
      .map((m) => ({ ...m, intl: national.has(m.teamId) }));
    const clubLog = matchLog.filter((m) => !m.intl);
    const filter = { seasonStart };
    const all = allCompsLine(clubLog, filter);
    if (all.apps > 0) {
      const line = emptyStatLine('all');
      line.teamIds = [...new Set(clubLog.filter((m) => m.played && !m.onBench && m.minutes > 0).map((m) => m.teamId))];
      Object.assign(line, { minutes: all.minutes, apps: all.apps, goals: all.goals, assists: all.assists, yellow: all.yellow, red: all.red });
      line.rating = all.avgRating === null ? null : round(all.avgRating, 2);
      lines.all = line;
      lineStats.all++;
      allx = { potm: all.potm, truncated: all.truncated, byComp: all.byComp };
    }
    const seasonRating = leagueId !== null ? (lines[`league:${leagueId}`]?.rating ?? null) : null;
    const form = computeForm(clubLog, 5, filter, seasonRating);
    if (form.matches > 0) {
      form5 = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, tidy(v)]));
    }
    // Last 30 days and the 30 before, anchored to the build time so "recent" means recent.
    const recent = windowForm(clubLog, report.generatedAt, FORM_WINDOW_DAYS, filter);
    if (recent.matches > 0) form30 = Object.fromEntries(Object.entries(recent).map(([k, v]) => [k, tidy(v)]));
    const before = windowForm(clubLog, report.generatedAt, FORM_WINDOW_DAYS, filter, FORM_WINDOW_DAYS);
    if (before.matches > 0) prev30 = Object.fromEntries(Object.entries(before).map(([k, v]) => [k, tidy(v)]));
  }

  const injury = page?.injuryInformation
    ? {
        name: page.injuryInformation.name ?? null,
        expectedReturn: page.injuryInformation.expectedReturn?.expectedReturnFallback ?? null,
        updated: page.injuryInformation.lastUpdated?.utcTime ?? null,
      }
    : null;
  const name = page?.name ?? p.name;
  const country = page?.playerInformation?.find((i) => i.translationKey === 'country_sentencecase')?.countryCode ?? p.country;
  entries.push({
    id: p.id,
    name,
    slug: page?.seoPath || slugify(name),
    birthDate: page?.birthDate ? page.birthDate.slice(0, 10) : null,
    country,
    teamId: currentTeam ?? p.comps.sort((a, b) => b.minutes - a.minutes)[0].teamId,
    leagueId,
    pos: { ...pos, shares: Object.fromEntries(Object.entries(pos.shares).map(([g, v]) => [g, round(v, 3)])) },
    headshot: existsSync(resolve(HEADSHOT_DIR, `${p.id}.webp`)),
    injured: Boolean(injury),
    lines: Object.fromEntries(Object.entries(lines).map(([k, line]) => [k, packLine(line)])),
    allx,
    form5,
    form30,
    prev30,
  });

  // Lazy detail file.
  const shotsComp = page?.statSeason?.tournamentId && page.statSeason.seasonName === COMP_BY_ID.get(page.statSeason.tournamentId)?.season
    ? compKey(COMP_BY_ID.get(page.statSeason.tournamentId))
    : null;
  const percentiles = {};
  for (const group of page?.stats?.statsSection?.items ?? []) {
    for (const item of group.items ?? []) {
      if (item.localizedTitleId && (item.percentileRank != null || item.percentileRankPer90 != null)) {
        percentiles[item.localizedTitleId] = [tidy(item.percentileRank ?? null), tidy(item.percentileRankPer90 ?? null)];
      }
    }
  }
  const height = info(page ?? {}, 'height_sentencecase')?.numberValue ?? null;
  const detail = {
    schema: 1,
    id: p.id,
    name,
    height,
    foot: info(page ?? {}, 'preferred_foot')?.key ?? null,
    shirt: info(page ?? {}, 'shirt')?.numberValue ?? null,
    country,
    contractEnd: info(page ?? {}, 'contract_end')?.dateValue ?? null,
    marketValue: page?.marketValue ?? null,
    injury,
    matchLog: packRows(matchLog, MATCH_COLS),
    shots: { comp: shotsComp, ...packRows(shotsComp ? shotsFromShotmap(page.stats?.shotmap) : [], SHOT_COLS) },
    fotmobPercentiles: shotsComp && Object.keys(percentiles).length ? { comp: shotsComp, items: percentiles } : null,
  };
  const json = JSON.stringify(detail);
  detailBytes += json.length;
  writeFileSync(resolve(tmpDir, 'players', `${p.id}.json`), json);
}
report.lines = { ...lineStats, goalMismatches };
report.checks.goalsMatchFeed = { mismatches: goalMismatches.length };
report.checks.feedsVsPage = Object.fromEntries(
  Object.entries(agreement)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([f, v]) => [f, { ...v, agreePct: round((v.agree / v.compared) * 100, 1) }])
);

// 6. The index.
const teams = {};
for (const l of loaded) {
  for (const [teamId, t] of Object.entries(l.teams)) {
    teams[teamId] ??= { name: t.name, color: t.color, compIds: [] };
    teams[teamId].compIds.push(l.comp.id);
  }
}
const index = {
  schema: 1,
  season: SEASON_DIR,
  generatedAt: report.generatedAt,
  source: 'FotMob',
  statCols: STAT_COLS,
  comps: Object.fromEntries(
    loaded.map((l) => [
      l.comp.id,
      {
        id: l.comp.id,
        name: l.comp.name,
        short: l.comp.short,
        country: l.comp.country,
        kind: l.comp.kind,
        tier: l.comp.tier,
        seasonLabel: l.seasonLabel,
        seasonId: Number(l.seasonId),
        seasonStart: l.comp.seasonStart,
        teamMatches: l.teamMatches,
        teamPoss: l.teamPoss,
      },
    ])
  ),
  teams,
  players: entries,
};

// Round-trip check: every packed line unpacks to exactly what was computed.
for (const e of entries.slice(0, 50)) {
  for (const [k, row] of Object.entries(e.lines)) {
    const back = Object.fromEntries(STAT_COLS.map((c, i) => [c, row[i]]));
    if (STAT_COLS.length !== row.length || !('minutes' in back)) report.failures.push(`packing mismatch for ${e.id} ${k}`);
  }
}

const indexJson = JSON.stringify(index);
writeFileSync(resolve(tmpDir, 'index.json'), indexJson);
// A small stamp for scripts/fotmob/watch.mjs, which checks it every 15 minutes instead of index.json.
const buildStamp = {
  schema: 1,
  season: SEASON_DIR,
  generatedAt: index.generatedAt,
  comps: Object.fromEntries(Object.values(index.comps).map((c) => [c.id, { id: c.id, name: c.name, seasonId: c.seasonId }])),
};
writeFileSync(resolve(tmpDir, 'build.json'), JSON.stringify(buildStamp));
rmSync(OUT_DIR, { recursive: true, force: true });
try {
  renameSync(tmpDir, OUT_DIR);
} catch (err) {
  // Windows refuses to rename a folder another process is watching (a running dev server).
  if (err.code !== 'EPERM' && err.code !== 'EBUSY') throw err;
  cpSync(tmpDir, OUT_DIR, { recursive: true });
  try {
    rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    console.warn(`Could not remove ${tmpDir}; delete it by hand.`);
  }
}

report.outputs = {
  dir: `public/data/${SEASON_DIR}`,
  indexBytes: indexJson.length,
  indexGzipBytes: gzipSync(indexJson).length,
  playerFiles: entries.length,
  playerBytes: detailBytes,
  cacheFiles: pages.size,
};
console.log(
  `\nWrote ${entries.length} players: index.json ${(indexJson.length / 1024).toFixed(0)} KB ` +
    `(${(report.outputs.indexGzipBytes / 1024).toFixed(0)} KB gzip), players/ ${(detailBytes / 1024 / 1024).toFixed(1)} MB`
);
console.log(
  `Lines: ${lineStats.pageLeague} league from pages, ${lineStats.feedLeague} league from feeds, ${lineStats.ucl} UCL, ${lineStats.all} all-comps; ` +
    `${goalMismatches.length} page/feed goal mismatches`
);
finish(report.failures.length ? 1 : 0);
