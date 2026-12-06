/**
 * Merges FotMob season stats into the FBref season CSV.
 *
 *   node scripts/fotmob/ingest.mjs            fetch, match, write the merged CSV
 *   node scripts/fotmob/ingest.mjs --dry-run  fetch and match only, print the report
 *
 * Input  (never modified): players_data-2026_2027.csv  — the raw FBref export
 * Output (regenerated):    public/assets/aistudio/players_data-2026_2027_8f2702d4.csv
 * Report:                  scripts/fotmob/report.json   — coverage + unmatched rows
 *
 * FotMob publishes one JSON file per league, season and stat on data.fotmob.com.
 * They are undocumented and unofficial, so every failure here is loud: a league
 * whose season or feeds cannot be resolved aborts the run rather than writing a
 * half-merged file.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const INPUT_CSV = resolve(ROOT, 'players_data-2026_2027.csv');
const OUTPUT_CSV = resolve(ROOT, 'public/assets/aistudio/players_data-2026_2027_8f2702d4.csv');
const REPORT = resolve(ROOT, 'scripts/fotmob/report.json');
const OVERRIDES = JSON.parse(readFileSync(resolve(ROOT, 'scripts/fotmob/overrides.json'), 'utf8'));
const EXPECTED_SEASON = '2026/2027';
const DRY_RUN = process.argv.includes('--dry-run');

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** FBref `Comp` value -> FotMob league. */
const LEAGUES = [
  { comp: 'eng Premier League', id: 47, slug: 'premier-league' },
  { comp: 'es La Liga', id: 87, slug: 'laliga' },
  { comp: 'de Bundesliga', id: 54, slug: 'bundesliga' },
  { comp: 'it Serie A', id: 55, slug: 'serie-a' },
  { comp: 'fr Ligue 1', id: 53, slug: 'ligue-1' },
];

/**
 * Output column <- FotMob feed.
 *   field 'stat' = StatValue, 'sub' = SubStatValue.
 *   kind 'total'  : feed omits players on zero, so a matched player missing from it gets 0.
 *   kind 'per90'  : feed has a minimum-minutes cut-off; players under it stay blank,
 *                   players over it but missing get 0.
 *   kind 'ranked' : feed only lists qualifying players (ratings, keepers, top speed); missing stays blank.
 * Column names reuse the FBref name where the stat means the same thing (xG, xA, KP,
 * Tkl, Clr, PSxG+/-) so metrics the app already defines switch on by themselves.
 */
const COLUMNS = [
  { col: 'xG', feed: 'expected_goals', field: 'stat', kind: 'total' },
  { col: 'xA', feed: 'expected_assists', field: 'stat', kind: 'total' },
  // FotMob's own goal/assist counts, taken at the same moment as xG/xA so that
  // "goals minus xG" compares like with like even when the FBref export is older.
  { col: 'FotMobGls', feed: 'expected_goals', field: 'sub', kind: 'total' },
  { col: 'FotMobAst', feed: 'expected_assists', field: 'sub', kind: 'total' },
  { col: 'xGOT', feed: 'expected_goalsontarget', field: 'stat', kind: 'total' },
  { col: 'KP', feed: 'total_att_assist', field: 'stat', kind: 'total' },
  { col: 'BCC', feed: 'big_chance_created', field: 'stat', kind: 'total' },
  { col: 'BCM', feed: 'big_chance_missed', field: 'stat', kind: 'total' },
  { col: 'PKwon', feed: 'penalty_won', field: 'stat', kind: 'total' },
  { col: 'PKcon', feed: 'penalty_conceded', field: 'stat', kind: 'total' },
  { col: 'TouchBox', feed: 'touches_in_opp_box', field: 'sub', kind: 'per90' },
  { col: 'LBP', feed: 'lbp_total', field: 'sub', kind: 'per90' },
  { col: 'Tkl', feed: 'total_tackle', field: 'sub', kind: 'per90' },
  { col: 'Clr', feed: 'effective_clearance', field: 'sub', kind: 'per90' },
  { col: 'Blocks', feed: 'outfielder_block', field: 'sub', kind: 'per90' },
  { col: 'Recov', feed: 'ball_recovery', field: 'sub', kind: 'per90' },
  { col: 'DefAct', feed: 'defensive_contributions', field: 'sub', kind: 'per90' },
  { col: 'Drib/90', feed: 'won_contest', field: 'stat', kind: 'per90' },
  { col: 'Drib%', feed: 'won_contest', field: 'sub', kind: 'ranked' },
  { col: 'PassCmp/90', feed: 'accurate_pass', field: 'stat', kind: 'per90' },
  { col: 'Pass%', feed: 'accurate_pass', field: 'sub', kind: 'ranked' },
  { col: 'LongCmp/90', feed: 'accurate_long_balls', field: 'stat', kind: 'per90' },
  { col: 'Long%', feed: 'accurate_long_balls', field: 'sub', kind: 'ranked' },
  { col: 'PossWonF3/90', feed: 'poss_won_att_3rd', field: 'stat', kind: 'per90' },
  { col: 'PSxG+/-', feed: '_goals_prevented', field: 'stat', kind: 'ranked' },
  { col: 'HighClaims', feed: 'total_high_claim', field: 'sub', kind: 'ranked' },
  { col: 'Sweeper', feed: 'total_keeper_sweeper', field: 'sub', kind: 'ranked' },
  { col: 'Rating', feed: 'rating', field: 'stat', kind: 'ranked' },
  { col: 'Sprints', feed: 'phys_sprints', field: 'stat', kind: 'ranked' },
  { col: 'DistKm', feed: 'phys_tdc', field: 'stat', kind: 'ranked', scale: 0.001, decimals: 1 },
  { col: 'TopSpeed', feed: 'phys_ts', field: 'stat', kind: 'ranked' },
];
const UNIVERSE_FEED = 'mins_played';
const ID_COLUMNS = ['FotMobId', 'FotMobMin'];
const FEEDS = [...new Set([UNIVERSE_FEED, ...COLUMNS.map((c) => c.feed)])];

// ---------- http ----------

async function get(url, as) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      // A league can lack a feed (e.g. no tracking data); the CDN answers 403 or 404 for those.
      if ((res.status === 404 || res.status === 403) && as === 'json') return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return as === 'json' ? await res.json() : await res.text();
    } catch (err) {
      lastErr = err;
      await sleep(600 * (attempt + 1));
    }
  }
  throw new Error(`${url}: ${lastErr.message}`);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: size }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
        await sleep(120);
      }
    })
  );
  return out;
}

// ---------- csv ----------

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      fields.push(cur);
      cur = '';
    } else cur += ch;
  }
  fields.push(cur);
  return fields;
}

const csvField = (v) => (/[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

// ---------- names ----------

const FOLD = { ø: 'o', ß: 'ss', đ: 'd', ð: 'd', ł: 'l', æ: 'ae', œ: 'oe', ı: 'i', þ: 'th' };

function norm(name) {
  return (name || '')
    .toLowerCase()
    .replace(/[øßđðłæœıþ]/g, (c) => FOLD[c])
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** 0 = no match. Higher = more confident that two names are the same person. */
function nameScore(a, b) {
  if (a === b) return 100;
  // Same letters, different spacing or transliteration: "delprato" / "del prato", "konoplia" / "konoplya".
  const ca = a.replace(/ /g, '');
  const cb = b.replace(/ /g, '');
  if (ca === cb) return 95;
  if (Math.min(ca.length, cb.length) >= 8 && editDistance(ca, cb) <= 2) return 80;
  const ta = a.split(' ');
  const tb = b.split(' ');
  const [short, long] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  if (short.every((t) => long.includes(t))) return short.length > 1 ? 85 : 70;
  const lastA = ta[ta.length - 1];
  const lastB = tb[tb.length - 1];
  if (lastA === lastB && ta[0][0] === tb[0][0]) return 75;
  if (ta[0] === tb[0] && ta.length > 1 && tb.length > 1 && (lastA.startsWith(lastB) || lastB.startsWith(lastA))) return 65;
  if (lastA === lastB) return 55;
  return 0;
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// ---------- fotmob ----------

async function loadLeague(league) {
  const page = await get(`https://www.fotmob.com/leagues/${league.id}/stats/${league.slug}/players`, 'text');
  const seasonLabel = page.match(/"selectedSeason":"([^"]+)"/)?.[1] ?? null;
  const seasonIds = [
    ...new Set(
      [...page.matchAll(new RegExp(`data\\.fotmob\\.com/stats/${league.id}/season/(\\d+)/`, 'g'))].map((m) => m[1])
    ),
  ];
  if (seasonLabel !== EXPECTED_SEASON) {
    throw new Error(`${league.comp}: FotMob is showing season "${seasonLabel}", expected "${EXPECTED_SEASON}".`);
  }
  if (seasonIds.length !== 1) {
    throw new Error(`${league.comp}: could not resolve a single season id (found ${seasonIds.join(', ') || 'none'}).`);
  }
  const seasonId = seasonIds[0];

  /** feed -> { minMinutes, byId: Map<playerId, entry> } */
  const feeds = {};
  const missingFeeds = [];
  await pool(FEEDS, 4, async (feed) => {
    const json = await get(`https://data.fotmob.com/stats/${league.id}/season/${seasonId}/${feed}.json`, 'json');
    const list = json?.TopLists?.[0]?.StatList;
    if (!list) {
      missingFeeds.push(feed);
      return;
    }
    const byId = new Map(list.map((e) => [e.ParticiantId, e]));
    const minMinutes = list.reduce((m, e) => Math.min(m, e.MinutesPlayed ?? Infinity), Infinity);
    feeds[feed] = { byId, minMinutes };
  });
  if (!feeds[UNIVERSE_FEED]) throw new Error(`${league.comp}: the ${UNIVERSE_FEED} feed is missing.`);

  // Every player seen in any feed; mins_played is the fullest but not guaranteed complete.
  const players = new Map();
  for (const { byId } of Object.values(feeds)) {
    for (const e of byId.values()) {
      if (players.has(e.ParticiantId)) continue;
      players.set(e.ParticiantId, {
        id: e.ParticiantId,
        name: e.ParticipantName,
        norm: norm(e.ParticipantName),
        teamId: e.TeamId,
        teamName: e.TeamName,
        minutes: e.MinutesPlayed ?? 0,
      });
    }
  }
  return { seasonId, feeds, players, missingFeeds };
}

// ---------- matching ----------

function matchLeague(rows, fm) {
  const fmList = [...fm.players.values()];
  const byNorm = new Map();
  for (const p of fmList) byNorm.set(p.norm, [...(byNorm.get(p.norm) ?? []), p]);

  // 1. Learn FBref squad -> FotMob team from exact, unambiguous name matches.
  const votes = new Map();
  for (const row of rows) {
    const hits = byNorm.get(row.norm);
    if (hits?.length !== 1) continue;
    const tally = votes.get(row.squad) ?? new Map();
    tally.set(hits[0].teamId, (tally.get(hits[0].teamId) ?? 0) + 1);
    votes.set(row.squad, tally);
  }
  const teamOf = new Map();
  for (const [squad, tally] of votes) {
    teamOf.set(squad, [...tally].sort((a, b) => b[1] - a[1])[0][0]);
  }

  // 2. Within each mapped team, pair rows and FotMob players best-score-first.
  const taken = new Set();
  const assigned = new Map(); // row -> { player, how }
  const candidates = [];
  const staleOverrides = [];
  for (const row of rows) {
    const target = OVERRIDES[`${row.name}|${row.squad}`];
    if (!target) continue;
    const hit = fmList.find((p) => p.teamId === teamOf.get(row.squad) && p.norm === norm(target) && !taken.has(p.id));
    if (!hit) {
      staleOverrides.push(`${row.name}|${row.squad} -> ${target}`);
      continue;
    }
    assigned.set(row, { player: hit, how: 'override' });
    taken.add(hit.id);
  }
  for (const row of rows) {
    const teamId = teamOf.get(row.squad);
    if (teamId === undefined || assigned.has(row)) continue;
    for (const p of fmList) {
      if (p.teamId !== teamId) continue;
      const score = nameScore(row.norm, p.norm);
      if (score === 0) continue;
      const gap = Math.abs(row.minutes - p.minutes);
      // Weak name matches must be corroborated by similar minutes (FotMob can be a
      // matchday or two ahead of the FBref export, so "similar" is not "identical").
      if (score < 70 && gap > 270) continue;
      candidates.push({ row, p, score, gap });
    }
  }
  candidates.sort((a, b) => b.score - a.score || a.gap - b.gap);
  for (const c of candidates) {
    if (assigned.has(c.row) || taken.has(c.p.id)) continue;
    assigned.set(c.row, { player: c.p, how: c.score === 100 ? 'exact' : `fuzzy:${c.score}` });
    taken.add(c.p.id);
  }

  // 3. Exact-name rescue across the league, for rows whose club FotMob files differently.
  //    Skipped when the name appears on several CSV rows (a mid-season move inside the
  //    league): FotMob reports one league total, which belongs to the row matched above.
  const rowsByNorm = new Map();
  for (const row of rows) rowsByNorm.set(row.norm, (rowsByNorm.get(row.norm) ?? 0) + 1);
  for (const row of rows) {
    if (assigned.has(row) || rowsByNorm.get(row.norm) !== 1) continue;
    const hits = (byNorm.get(row.norm) ?? []).filter((p) => !taken.has(p.id));
    if (hits.length !== 1) continue;
    assigned.set(row, { player: hits[0], how: 'exact:other-team' });
    taken.add(hits[0].id);
  }

  return { assigned, teamOf, staleOverrides, unusedFotmob: fmList.filter((p) => !taken.has(p.id)) };
}

function formatValue(value, column) {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  const scaled = value * (column.scale ?? 1);
  const rounded = column.decimals !== undefined ? scaled.toFixed(column.decimals) : String(Math.round(scaled * 100) / 100);
  return rounded;
}

function valuesFor(player, fm) {
  const out = { FotMobId: String(player.id), FotMobMin: String(player.minutes) };
  for (const column of COLUMNS) {
    const feed = fm.feeds[column.feed];
    if (!feed) {
      out[column.col] = '';
      continue;
    }
    const entry = feed.byId.get(player.id);
    if (entry) {
      out[column.col] = formatValue(column.field === 'stat' ? entry.StatValue : entry.SubStatValue, column);
    } else if (column.kind === 'total') {
      out[column.col] = '0';
    } else if (column.kind === 'per90' && player.minutes >= feed.minMinutes) {
      out[column.col] = '0';
    } else {
      out[column.col] = '';
    }
  }
  return out;
}

// ---------- main ----------

const text = readFileSync(INPUT_CSV, 'utf8').replace(/^﻿/, '');
const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
const headers = parseCsvLine(lines[0]);
const idx = Object.fromEntries(headers.map((h, i) => [h, i]));
for (const required of ['Player', 'Squad', 'Comp', 'Min', 'MP']) {
  if (!(required in idx)) throw new Error(`Input CSV has no "${required}" column.`);
}
const newColumns = [...ID_COLUMNS, ...COLUMNS.map((c) => c.col)];
const clash = newColumns.filter((c) => c in idx);
if (clash.length) throw new Error(`Input CSV already has column(s) ${clash.join(', ')}; expected the raw FBref export.`);

const records = lines.slice(1).map((line) => {
  const fields = parseCsvLine(line);
  return {
    fields,
    name: fields[idx.Player],
    norm: norm(fields[idx.Player]),
    squad: fields[idx.Squad],
    comp: fields[idx.Comp],
    minutes: Number(fields[idx.Min].replace(/,/g, '')) || 0,
    extra: null,
  };
});

const report = { generatedAt: new Date().toISOString(), season: EXPECTED_SEASON, leagues: {} };

for (const league of LEAGUES) {
  const rows = records.filter((r) => r.comp === league.comp);
  if (rows.length === 0) throw new Error(`No CSV rows for "${league.comp}".`);
  const fm = await loadLeague(league);
  const { assigned, teamOf, staleOverrides, unusedFotmob } = matchLeague(rows, fm);

  for (const [row, { player }] of assigned) row.extra = valuesFor(player, fm);

  const squads = [...new Set(rows.map((r) => r.squad))];
  const unmatched = rows.filter((r) => !assigned.has(r));
  const minuteGaps = [...assigned]
    .map(([row, { player, how }]) => ({ row, player, how, gap: Math.abs(row.minutes - player.minutes) }))
    // FotMob behind FBref, or far ahead of it, suggests the wrong person was matched.
    .filter((m) => m.player.minutes < m.row.minutes - 45 || m.gap > 450);
  const maxMp = Math.max(...rows.map((r) => Number(r.fields[idx.MP]) || 0));
  const fmMaxMp = Math.max(...[...fm.feeds[UNIVERSE_FEED].byId.values()].map((e) => e.MatchesPlayed ?? 0));
  const totalMinutes = rows.reduce((s, r) => s + r.minutes, 0);
  const matchedMinutes = [...assigned.keys()].reduce((s, r) => s + r.minutes, 0);

  report.leagues[league.comp] = {
    fotmobSeasonId: fm.seasonId,
    csvRows: rows.length,
    matched: assigned.size,
    matchedPct: Math.round((assigned.size / rows.length) * 1000) / 10,
    matchedMinutesPct: Math.round((matchedMinutes / totalMinutes) * 1000) / 10,
    matchdaysFbref: maxMp,
    matchdaysFotmob: fmMaxMp,
    missingFeeds: fm.missingFeeds,
    unmappedSquads: squads.filter((s) => !teamOf.has(s)),
    staleOverrides,
    fuzzyMatches: [...assigned]
      .filter(([, m]) => m.how !== 'exact' && m.how !== 'override')
      .map(([row, m]) => `${row.name} (${row.squad}, ${row.minutes}') -> ${m.player.name} (${m.player.teamName}, ${m.player.minutes}') [${m.how}]`),
    suspiciousMinutes: minuteGaps.map(
      (m) => `${m.row.name} (${m.row.squad}): FBref ${m.row.minutes}' vs FotMob ${m.player.minutes}' [${m.how}]`
    ),
    unmatchedCsv: unmatched
      .sort((a, b) => b.minutes - a.minutes)
      .map((r) => `${r.name} (${r.squad}, ${r.minutes}')`),
    unusedFotmob: unusedFotmob
      .sort((a, b) => b.minutes - a.minutes)
      .map((p) => `${p.name} (${p.teamName}, ${p.minutes}')`),
  };
  const r = report.leagues[league.comp];
  console.log(
    `${league.comp.padEnd(20)} season ${fm.seasonId}  matched ${r.matched}/${r.csvRows} rows (${r.matchedPct}%), ` +
      `${r.matchedMinutesPct}% of minutes, ${r.fuzzyMatches.length} fuzzy, ${r.suspiciousMinutes.length} suspicious, matchdays FBref ${r.matchdaysFbref} / FotMob ${r.matchdaysFotmob}` +
      (r.missingFeeds.length ? `, missing feeds: ${r.missingFeeds.join(', ')}` : '') +
      (r.staleOverrides.length ? `, STALE OVERRIDES: ${r.staleOverrides.join('; ')}` : '') +
      (r.unmappedSquads.length ? `, UNMAPPED SQUADS: ${r.unmappedSquads.join(', ')}` : '')
  );
}

writeFileSync(REPORT, JSON.stringify(report, null, 1));
console.log(`Report: ${REPORT}`);

if (DRY_RUN) {
  console.log('Dry run: CSV not written.');
} else {
  const out = [[...headers, ...newColumns].map(csvField).join(',')];
  for (const rec of records) {
    const extra = newColumns.map((c) => rec.extra?.[c] ?? '');
    out.push([...rec.fields, ...extra].map(csvField).join(','));
  }
  writeFileSync(OUTPUT_CSV, out.join('\n') + '\n');
  console.log(`Wrote ${records.length} rows, ${newColumns.length} new columns: ${OUTPUT_CSV}`);
}
