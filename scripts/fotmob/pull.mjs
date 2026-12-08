/**
 * Downloads the published player data from the live site, for local development without
 * running the FotMob build.
 *
 *   npm run data:pull                     index.json and every players/{id}.json
 *   npm run data:pull -- --index-only     index.json only
 *   npm run data:pull -- --headshots      also fetch headshots missing locally
 *
 * SITE_URL overrides the source (default https://acquincy.github.io/third-man).
 * Writes public/data/2026-27/ (gitignored). Without --headshots, index entries whose headshot
 * file is not on this machine are flagged `headshot: false` so the app shows its fallback avatar.
 */
import { existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { get, pool } from './http.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SEASON_DIR = '2026-27';
const OUT_DIR = resolve(ROOT, 'public/data', SEASON_DIR);
const HEADSHOT_DIR = resolve(ROOT, 'public/headshots');
const SITE = (process.env.SITE_URL || 'https://acquincy.github.io/third-man').replace(/\/+$/, '');
const args = process.argv.slice(2);
const INDEX_ONLY = args.includes('--index-only');
const HEADSHOTS = args.includes('--headshots');

const base = `${SITE}/data/${SEASON_DIR}`;
const index = await get(`${base}/index.json`, 'json');
if (!index?.players) {
  console.error(`No published data at ${base}/index.json. Has build-deploy.yml run since the data pipeline landed?`);
  process.exit(1);
}
console.log(`index.json: ${index.players.length} players, built ${index.generatedAt}`);

const tmp = `${OUT_DIR}.tmp`;
rmSync(tmp, { recursive: true, force: true });
mkdirSync(resolve(tmp, 'players'), { recursive: true });

let failed = 0;
if (!INDEX_ONLY) {
  let done = 0;
  await pool(index.players, 4, async (p) => {
    try {
      const detail = await get(`${base}/players/${p.id}.json`, 'json');
      if (detail) writeFileSync(resolve(tmp, 'players', `${p.id}.json`), JSON.stringify(detail));
      else failed++;
    } catch {
      failed++;
    }
    if (++done % 500 === 0) console.log(`  ${done}/${index.players.length} player files`);
  });
}

if (HEADSHOTS) {
  mkdirSync(HEADSHOT_DIR, { recursive: true });
  const wanted = index.players.filter((p) => p.headshot && !existsSync(resolve(HEADSHOT_DIR, `${p.id}.webp`)));
  console.log(`Headshots: fetching ${wanted.length} missing locally`);
  await pool(wanted, 4, async (p) => {
    const res = await fetch(`${SITE}/headshots/${p.id}.webp`);
    if (res.ok) writeFileSync(resolve(HEADSHOT_DIR, `${p.id}.webp`), Buffer.from(await res.arrayBuffer()));
  });
}
for (const p of index.players) p.headshot = existsSync(resolve(HEADSHOT_DIR, `${p.id}.webp`));

writeFileSync(resolve(tmp, 'index.json'), JSON.stringify(index));
rmSync(OUT_DIR, { recursive: true, force: true });
renameSync(tmp, OUT_DIR);
console.log(`Wrote ${OUT_DIR}${failed ? ` (${failed} player files failed)` : ''}`);
if (failed > index.players.length * 0.02) process.exit(1);
