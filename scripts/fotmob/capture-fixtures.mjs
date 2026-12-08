/**
 * Captures small, trimmed snapshots of real FotMob data for the stats-core unit tests.
 *
 *   node scripts/fotmob/capture-fixtures.mjs
 *
 * Writes src/lib/stats/__fixtures__/*.json. Run it by hand when the shape of FotMob's
 * data changes; the tests themselves never touch the network.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = resolve(ROOT, 'src/lib/stats/__fixtures__');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

/** One player per position group, plus a penalty taker. */
const PLAYERS = [
  { key: 'saka', id: 961995, slug: 'bukayo-saka' },
  { key: 'vandijk', id: 209405, slug: 'virgil-van-dijk' },
  { key: 'hakimi', id: 770881, slug: 'achraf-hakimi' },
  { key: 'rice', id: 654096, slug: 'declan-rice' },
  { key: 'raya', id: 562727, slug: 'david-raya' },
  { key: 'haaland', id: 737066, slug: 'erling-haaland' },
  { key: 'odegaard', id: 534670, slug: 'martin-odegaard' },
  { key: 'grimaldo', id: 288406, slug: 'alex-grimaldo' },
  { key: 'yamal', id: 1467236, slug: 'lamine-yamal' },
];

const FEEDS = [
  { league: 47, season: 36781, feed: 'goals' },
  { league: 47, season: 36781, feed: 'expected_goals' },
  { league: 47, season: 36781, feed: 'total_tackle' },
  { league: 47, season: 36781, feed: 'possession_percentage_team' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url, as) {
  const res = await fetch(url, { headers: { 'user-agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return as === 'json' ? res.json() : res.text();
}

function playerFromPage(html, id) {
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s);
  if (!m) throw new Error(`No __NEXT_DATA__ for player ${id}`);
  const p = JSON.parse(m[1]).props.pageProps.fallback[`player:${id}`];
  if (!p) throw new Error(`No player:${id} in page data`);
  return p;
}

mkdirSync(OUT, { recursive: true });

for (const { key, id, slug } of PLAYERS) {
  const p = playerFromPage(await get(`https://www.fotmob.com/players/${id}/${slug}`, 'text'), id);
  const fss = p.firstSeasonStats ?? {};
  const shots = fss.shotmap ?? [];
  // Keep every penalty plus the first dozen other shots: enough to test the npxG maths.
  const pens = shots.filter((s) => s.situation === 'Penalty');
  const trimmedShots = [...pens, ...shots.filter((s) => s.situation !== 'Penalty').slice(0, 12)];
  const fixture = {
    id: p.id,
    name: p.name,
    birthDate: p.birthDate,
    primaryTeam: p.primaryTeam,
    positionDescription: p.positionDescription,
    injuryInformation: p.injuryInformation ?? null,
    mainLeague: p.mainLeague,
    recentMatches: (p.recentMatches ?? []).slice(0, 24),
    statsSection: fss.statsSection ?? null,
    shotmapTotal: shots.length,
    shotmap: trimmedShots,
  };
  writeFileSync(resolve(OUT, `player-${key}.json`), JSON.stringify(fixture, null, 1) + '\n');
  console.log(`player ${key}: ${p.name}, ${shots.length} shots (${pens.length} pens)`);
  await sleep(300);
}

for (const { league, season, feed } of FEEDS) {
  const json = await get(`https://data.fotmob.com/stats/${league}/season/${season}/${feed}.json`, 'json');
  const list = json.TopLists[0];
  const fixture = {
    StatName: list.StatName,
    total: list.StatList.length,
    StatList: list.StatList.slice(0, 25),
  };
  writeFileSync(resolve(OUT, `feed-${league}-${feed}.json`), JSON.stringify(fixture, null, 1) + '\n');
  console.log(`feed ${feed}: ${list.StatList.length} rows`);
  await sleep(200);
}
