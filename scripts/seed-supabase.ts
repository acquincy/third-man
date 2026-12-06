/**
 * Syncs the merged season CSV into Supabase so the database mirrors the file exactly.
 *
 *   npx tsx scripts/seed-supabase.ts
 *
 * Needs VITE_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY, read from the environment
 * or from .env.local. The service-role key is required: the tables only allow
 * public reads, so the anon key cannot write.
 *
 * What it does, in order:
 *   1. adds a clubs row for any squad the database has not seen (promoted sides);
 *   2. upserts every player row, with its club link and headshot path;
 *   3. deletes this season's rows that are no longer in the file.
 * Step 3 matters because a player's id starts with their FBref rank, which shifts
 * whenever a new player enters the table. Without it every refresh would leave
 * the previous copy of most players behind.
 */
import { existsSync, readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { adaptCsvRowsToPlayers, cleanLeague, formatShortClubName, parseCsvText } from '../src/lib/csvAdapter';
import { headshotKey } from '../src/lib/headshots';

const CSV = 'public/assets/aistudio/players_data-2026_2027_8f2702d4.csv';
const SEASON = '2026/27';
const BATCH = 200;

function readEnvFile(file: string): Record<string, string> {
  if (!existsSync(file)) return {};
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m) out[m[1]] = m[2];
  }
  return out;
}

const env = { ...readEnvFile('.env.local'), ...process.env };
const url = env.VITE_SUPABASE_URL;
const key = env.SUPABASE_SERVICE_ROLE_KEY;
if (!url) throw new Error('VITE_SUPABASE_URL is not set (environment or .env.local).');
if (!key) {
  throw new Error(
    'SUPABASE_SERVICE_ROLE_KEY is not set (environment or .env.local). ' +
      'The anon key cannot write to these tables; copy the service_role key from the Supabase dashboard.'
  );
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { headers, rows } = parseCsvText(readFileSync(CSV, 'utf8'));
const { players } = adaptCsvRowsToPlayers(headers, rows);
const headshots = new Set<string>(JSON.parse(readFileSync('src/data/headshots.json', 'utf8')));
// Which URL each headshot file was built from, written by scripts/headshots/build.mjs.
const BUILT = 'scripts/headshots/manifests/built.json';
const builtFrom: Record<string, string> = existsSync(BUILT) ? JSON.parse(readFileSync(BUILT, 'utf8')) : {};
const headshotSource = (key: string): string | null => {
  if (!headshots.has(key)) return null;
  const from = builtFrom[key];
  if (!from) return 'league';
  return from.includes('fotmob.com') ? 'fotmob' : 'league';
};

if (!headers.includes('xG')) {
  throw new Error(`${CSV} has no xG column. Run "node scripts/fotmob/ingest.mjs" first so the merged file is seeded.`);
}
if (new Set(players.map((p) => p.id)).size !== players.length) {
  throw new Error('Two rows in the CSV produce the same player id.');
}

// adaptCsvRowsToPlayers maps rows 1:1, so players[i] corresponds to rows[i].
const records = players.map((p, i) => {
  const shot = headshotKey(p.name, p.squad);
  return {
    id: p.id,
    season: SEASON,
    rk: p.rk,
    name: p.name,
    squad: p.squad,
    comp: p.rawComp,
    pos: p.rawPos,
    minutes: p.minutes,
    raw: rows[i],
    club_slug: slug(p.squad),
    headshot_path: headshots.has(shot) ? `headshots/${shot}.webp` : null,
    headshot_source: headshotSource(shot),
  };
});

/** Every value of one column, paged past the 1000-row API limit. */
async function selectAll(table: string, column: string, season?: string): Promise<string[]> {
  const out: string[] = [];
  for (let from = 0; ; from += 1000) {
    let query = supabase.from(table).select(column).order(column).range(from, from + 999);
    if (season) query = query.eq('season', season);
    const { data, error } = await query;
    if (error) throw error;
    for (const row of data as unknown as Record<string, string>[]) out.push(row[column]);
    if (data.length < 1000) return out;
  }
}

// 1. Clubs the database has not seen yet. Colours and crest are left for the logo pipeline.
const knownClubs = new Set(await selectAll('clubs', 'slug'));
const newClubs = new Map<string, { slug: string; name: string; short_name: string; league: string; comp: string }>();
for (const p of players) {
  const clubSlug = slug(p.squad);
  if (knownClubs.has(clubSlug) || newClubs.has(clubSlug)) continue;
  newClubs.set(clubSlug, {
    slug: clubSlug,
    name: p.squad,
    short_name: formatShortClubName(p.squad),
    league: cleanLeague(p.rawComp),
    comp: p.rawComp,
  });
}
if (newClubs.size > 0) {
  const { error } = await supabase.from('clubs').insert([...newClubs.values()]);
  if (error) throw error;
  console.log(`Added ${newClubs.size} new club(s): ${[...newClubs.values()].map((c) => c.name).join(', ')}`);
}

// 2. Upsert players. The existing ids are read first so step 3 knows what was there.
const existingIds = await selectAll('player_season_stats', 'id', SEASON);
for (let i = 0; i < records.length; i += BATCH) {
  const { error } = await supabase.from('player_season_stats').upsert(records.slice(i, i + BATCH));
  if (error) throw error;
}
console.log(`Upserted ${records.length} player rows.`);

// 3. Remove rows the file no longer has.
const currentIds = new Set(records.map((r) => r.id));
const stale = existingIds.filter((id) => !currentIds.has(id));
if (existingIds.length > 0 && records.length < existingIds.length * 0.8) {
  throw new Error(
    `The file has ${records.length} rows but the database had ${existingIds.length}. ` +
      'That is too large a drop to be a normal refresh, so nothing was deleted.'
  );
}
for (let i = 0; i < stale.length; i += 100) {
  const { error } = await supabase.from('player_season_stats').delete().in('id', stale.slice(i, i + 100));
  if (error) throw error;
}
console.log(`Removed ${stale.length} outdated row(s).`);

const { count, error: countError } = await supabase
  .from('player_season_stats')
  .select('id', { count: 'exact', head: true })
  .eq('season', SEASON);
if (countError) throw countError;
if (count !== records.length) throw new Error(`Database has ${count} rows for ${SEASON}; expected ${records.length}.`);
console.log(`Database now holds ${count} rows for ${SEASON}, matching the file.`);
