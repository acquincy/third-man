#!/usr/bin/env node
/**
 * Gives every player in the data build a headshot keyed by FotMob id.
 *
 *   node scripts/headshots/build.mjs            after scripts/fotmob/build.mjs (npm run data:build runs both)
 *   node scripts/headshots/build.mjs --force    re-download every FotMob photo
 *
 * Reads   public/data/2026-27/index.json (the player ids)
 * Writes  public/headshots/{fotmobId}.webp   (max 320px tall, alpha kept, WebP q92)
 *         and sets each index entry's `headshot` flag to whether that file exists.
 *
 * Where a photo comes from, first match wins:
 *   1. public/headshots/{id}.webp already exists (unless --force).
 *   2. A legacy `name--club` file that maps to this id (scripts/headshots/manifests/legacy-ids.json,
 *      made once from the retired FBref/FotMob merge). It is copied, not moved: the current app
 *      still reads the name keys until phase 3 of the revamp switches it over.
 *   3. FotMob's own photo, images.fotmob.com/.../playerimages/{id}_large.png (256px), else {id}.png.
 *      FotMob answers 403 for players it has no photo of; those are remembered for 7 days in
 *      scripts/fotmob/.cache/headshots-missing.json so daily builds don't ask again.
 *
 * The league and club scrapers in scripts/headshots/scrapers produced the legacy files and are
 * kept for reference; this script does not run them.
 *
 * Needs ffmpeg on PATH.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const INDEX_FILE = path.join(ROOT, 'public/data/2026-27/index.json');
const OUT_DIR = path.join(ROOT, 'public/headshots');
const LEGACY_FILE = path.join(ROOT, 'scripts/headshots/manifests/legacy-ids.json');
const MISSING_FILE = path.join(ROOT, 'scripts/fotmob/.cache/headshots-missing.json');
const REPORT = path.join(ROOT, 'scripts/fotmob/report-v2.json');
const MAX_HEIGHT = 320;
const WEBP_QUALITY = '92';
const CONCURRENCY = 4;
const GAP_MS = 120;
const RECHECK_MS = 7 * 24 * 3600 * 1000;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

const force = process.argv.includes('--force');
if (!fs.existsSync(INDEX_FILE)) {
  console.error(`${path.relative(ROOT, INDEX_FILE)} not found. Run scripts/fotmob/build.mjs first.`);
  process.exit(1);
}
const index = JSON.parse(fs.readFileSync(INDEX_FILE, 'utf8'));
const legacy = JSON.parse(fs.readFileSync(LEGACY_FILE, 'utf8'));
const legacyById = new Map();
for (const [key, id] of Object.entries(legacy)) {
  if (!legacyById.has(id)) legacyById.set(id, key);
}
const missing = fs.existsSync(MISSING_FILE) ? JSON.parse(fs.readFileSync(MISSING_FILE, 'utf8')) : {};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function ffmpeg(input, output) {
  return new Promise((resolve) => {
    const proc = spawn(
      'ffmpeg',
      [
        '-y', '-loglevel', 'error',
        '-i', input,
        '-frames:v', '1',
        '-vf', `scale=-2:'min(${MAX_HEIGHT},ih)':flags=lanczos,format=yuva420p`,
        '-c:v', 'libwebp', '-preset', 'picture', '-quality', WEBP_QUALITY, '-compression_level', '6',
        output,
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    let err = '';
    proc.stderr.on('data', (d) => (err += d));
    proc.on('error', (e) => resolve(e.message));
    proc.on('close', (code) => resolve(code === 0 ? null : err.trim() || `exit ${code}`));
  });
}

/** null when FotMob has no photo (403/404); throws on anything else. */
async function download(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'image/png,image/*;q=0.8' } });
      if (res.status === 403 || res.status === 404) return null;
      const type = res.headers.get('content-type') || '';
      if (!res.ok || !type.startsWith('image/')) throw new Error(`HTTP ${res.status} ${type}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 500) throw new Error(`tiny body (${buf.length} bytes)`);
      return buf;
    } catch (err) {
      if (attempt >= 2) throw err;
      await sleep(600 * (attempt + 1));
    }
  }
}

fs.mkdirSync(OUT_DIR, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'headshots-'));
const stats = { existing: 0, legacy: 0, downloaded: 0, noPhoto: 0, skippedNoPhoto: 0, failed: 0 };
const failures = [];

const todo = [];
for (const p of index.players) {
  const out = path.join(OUT_DIR, `${p.id}.webp`);
  if (!force && fs.existsSync(out)) {
    stats.existing++;
    continue;
  }
  const key = legacyById.get(p.id);
  const legacyFile = key ? path.join(OUT_DIR, `${key}.webp`) : null;
  if (!force && legacyFile && fs.existsSync(legacyFile)) {
    fs.copyFileSync(legacyFile, out);
    stats.legacy++;
    continue;
  }
  const seen = missing[p.id];
  if (!force && seen && Date.now() - Date.parse(seen) < RECHECK_MS) {
    stats.skippedNoPhoto++;
    continue;
  }
  todo.push(p);
}
console.log(`Headshots: ${stats.existing} present, ${stats.legacy} copied from legacy names, ${todo.length} to fetch`);

let cursor = 0;
let done = 0;
async function worker() {
  while (cursor < todo.length) {
    const p = todo[cursor++];
    const base = `https://images.fotmob.com/image_resources/playerimages/${p.id}`;
    try {
      let buf = await download(`${base}_large.png`);
      if (!buf) buf = await download(`${base}.png`);
      if (!buf) {
        missing[p.id] = new Date().toISOString();
        stats.noPhoto++;
      } else {
        const raw = path.join(tmpDir, String(p.id));
        const out = path.join(OUT_DIR, `${p.id}.webp`);
        fs.writeFileSync(raw, buf);
        const err = await ffmpeg(raw, out);
        fs.rmSync(raw, { force: true });
        if (err) {
          fs.rmSync(out, { force: true });
          throw new Error(`ffmpeg: ${err.split('\n')[0]}`);
        }
        delete missing[p.id];
        stats.downloaded++;
      }
    } catch (e) {
      stats.failed++;
      failures.push({ id: p.id, name: p.name, error: String(e.message || e) });
    }
    if (++done % 250 === 0) console.log(`  ${done}/${todo.length}`);
    await sleep(GAP_MS);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.rmSync(tmpDir, { recursive: true, force: true });

// Flags in the index follow the files on disk.
let withPhoto = 0;
for (const p of index.players) {
  p.headshot = fs.existsSync(path.join(OUT_DIR, `${p.id}.webp`));
  if (p.headshot) withPhoto++;
}
fs.writeFileSync(INDEX_FILE, JSON.stringify(index));
fs.mkdirSync(path.dirname(MISSING_FILE), { recursive: true });
fs.writeFileSync(MISSING_FILE, JSON.stringify(missing));

const summary = { ...stats, players: index.players.length, withPhoto, failures };
if (fs.existsSync(REPORT)) {
  const report = JSON.parse(fs.readFileSync(REPORT, 'utf8'));
  report.headshots = summary;
  fs.writeFileSync(REPORT, JSON.stringify(report, null, 1) + '\n');
}
console.log(
  `Headshots: ${withPhoto}/${index.players.length} players have one · copied ${stats.legacy} · downloaded ${stats.downloaded} · ` +
    `FotMob has none ${stats.noPhoto + stats.skippedNoPhoto} · failed ${stats.failed}`
);
if (failures.length) {
  console.log(failures.slice(0, 10).map((f) => `  ${f.name} (${f.id}): ${f.error}`).join('\n'));
  // A handful of flaky downloads should not block a deploy; a broken pipeline should.
  if (stats.failed > Math.max(25, todo.length * 0.05)) process.exit(1);
}
