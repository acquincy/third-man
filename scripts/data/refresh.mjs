/**
 * One command to bring the site's data up to date:
 *
 *   npm run data:refresh             every step
 *   npm run data:refresh -- --no-seed   stop before writing to Supabase
 *
 *   1. scripts/data/fetch-fbref.mjs   newest FBref season table  -> players_data-2026_2027.csv
 *   2. scripts/fotmob/ingest.mjs      FotMob advanced stats      -> public/assets/aistudio/…csv
 *   3. scripts/headshots/…            FotMob photos (league photos as fallback) -> public/headshots
 *   4. scripts/supabase/upload-media  new photos                 -> Supabase Storage
 *   5. scripts/seed-supabase.ts       merged file                -> Supabase (what the site reads)
 *
 * Each step validates its own input and exits non-zero on a problem, which stops the run
 * before a later step can publish something half-finished.
 */
import { spawnSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const seed = !process.argv.includes('--no-seed');

const steps = [
  { title: 'FBref season table', args: ['scripts/data/fetch-fbref.mjs'] },
  { title: 'FotMob advanced stats', args: ['scripts/fotmob/ingest.mjs'] },
  { title: 'Headshots: list FotMob photos', args: ['scripts/headshots/fotmob-manifest.mjs'] },
  { title: 'Headshots: download new or changed', args: ['scripts/headshots/build.mjs', 'scripts/headshots/manifests'] },
  ...(seed
    ? [
        { title: 'Upload new headshots', args: ['scripts/supabase/upload-media.mjs', 'headshots'] },
        { title: 'Supabase sync', args: ['--import', 'tsx', 'scripts/seed-supabase.ts'] },
      ]
    : []),
];

for (const [i, step] of steps.entries()) {
  console.log(`\n[${i + 1}/${steps.length}] ${step.title}`);
  const result = spawnSync(process.execPath, step.args, { cwd: ROOT, stdio: 'inherit' });
  if (result.status !== 0) {
    console.error(`\nStopped: "${step.title}" failed. Later steps were not run.`);
    process.exit(result.status ?? 1);
  }
}
console.log(seed ? '\nData refreshed and published.' : '\nData refreshed locally; Supabase not updated (--no-seed).');
