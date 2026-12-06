/**
 * Lists the FotMob headshot for every player FotMob has a photo of.
 *
 *   node scripts/headshots/fotmob-manifest.mjs
 *
 * Reads the merged season CSV (which carries each player's FotMobId, written by
 * scripts/fotmob/ingest.mjs) and writes scripts/headshots/manifests/manifest-fotmob.json.
 * FotMob is the primary headshot source: build.mjs prefers this manifest over the
 * league and club ones, which remain as the fallback for players FotMob has no
 * photo of or who could not be matched to a FotMob player.
 *
 * The manifest is rebuilt from the CSV on every run, so a player whose FotMob match
 * changes gets the right photo. Photos already confirmed to exist are not re-checked.
 *
 * Follow with `node scripts/headshots/build.mjs scripts/headshots/manifests`,
 * which downloads the images and rebuilds src/data/headshots.json.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CSV = resolve(ROOT, 'public/assets/aistudio/players_data-2026_2027_8f2702d4.csv');
const MANIFEST = resolve(ROOT, 'scripts/headshots/manifests/manifest-fotmob.json');
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const slug = (s) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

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

const lines = readFileSync(CSV, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim());
const headers = parseCsvLine(lines[0]);
const col = Object.fromEntries(headers.map((h, i) => [h, i]));
if (!('FotMobId' in col)) throw new Error(`${CSV} has no FotMobId column. Run scripts/fotmob/ingest.mjs first.`);

const previous = existsSync(MANIFEST) ? JSON.parse(readFileSync(MANIFEST, 'utf8')) : {};
const players = [];
const noFotmobId = [];
for (const line of lines.slice(1)) {
  const f = parseCsvLine(line);
  const key = `${slug(f[col.Player])}--${slug(f[col.Squad])}`;
  if (!f[col.FotMobId]) noFotmobId.push(`${f[col.Player]} (${f[col.Squad]})`);
  else players.push({ key, name: f[col.Player], squad: f[col.Squad], id: f[col.FotMobId] });
}

const manifest = {};
const noImage = [];
let checked = 0;
let cursor = 0;
async function worker() {
  while (cursor < players.length) {
    const player = players[cursor++];
    const url = `https://images.fotmob.com/image_resources/playerimages/${player.id}.png`;
    const entry = { url, source: 'fotmob', matchedName: player.name, fotmobId: player.id };
    if (previous[player.key]?.url === url) {
      manifest[player.key] = entry; // confirmed on an earlier run
      continue;
    }
    // FotMob answers 403 for players it has no photo of.
    const res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } });
    checked += 1;
    if (res.ok && (res.headers.get('content-type') || '').startsWith('image/')) manifest[player.key] = entry;
    else noImage.push(`${player.name} (${player.squad})`);
    await new Promise((r) => setTimeout(r, 100));
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

const sorted = Object.fromEntries(Object.keys(manifest).sort().map((k) => [k, manifest[k]]));
writeFileSync(MANIFEST, JSON.stringify(sorted, null, 1) + '\n');

console.log(`Players in the season file: ${players.length + noFotmobId.length}`);
console.log(`  FotMob photo available: ${Object.keys(sorted).length} (${checked} newly checked)`);
console.log(`  FotMob has no photo: ${noImage.length}${noImage.length ? ` - ${noImage.join(', ')}` : ''}`);
console.log(`  not matched to FotMob: ${noFotmobId.length}${noFotmobId.length ? ` - ${noFotmobId.join(', ')}` : ''}`);
console.log(`Manifest: ${MANIFEST}`);
