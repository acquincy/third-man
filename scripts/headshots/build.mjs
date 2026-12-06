#!/usr/bin/env node
/**
 * Downloads scraped player headshots and writes them as small WebP files.
 *
 *   node scripts/headshots/build.mjs <manifest-dir> [--force]
 *
 * <manifest-dir> holds manifest-<league>.json files shaped like
 *   { "<name-slug>--<squad-slug>": { "url": "...", "referer": "..."? } }
 *
 * Output:
 *   public/headshots/<key>.webp   (max 320px tall, alpha kept, WebP q92)
 *   src/data/headshots.json       (sorted list of keys that have a file)
 *
 * Committed manifests live in scripts/headshots/manifests (rebuild with that dir);
 * the per-league scrapers that produced them are in scripts/headshots/scrapers.
 *
 * When a player is in several manifests, manifest-fotmob.json wins and the league
 * and club manifests are the fallback. <manifest-dir>/built.json records which URL
 * each file was made from, so a file is rebuilt when its preferred source changes
 * and skipped otherwise. --force rebuilds everything.
 *
 * Needs ffmpeg on PATH.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = path.join(ROOT, 'public/headshots');
const INDEX_FILE = path.join(ROOT, 'src/data/headshots.json');
const MAX_HEIGHT = 320;
const WEBP_QUALITY = '92';
const CONCURRENCY = 6;
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const args = process.argv.slice(2);
const force = args.includes('--force');
const manifestDir = args.find((a) => !a.startsWith('--'));
if (!manifestDir) {
  console.error('usage: node scripts/headshots/build.mjs <manifest-dir> [--force]');
  process.exit(1);
}

const PRIMARY_MANIFEST = 'manifest-fotmob.json';
const BUILT_FILE = path.join(manifestDir, 'built.json');
const built = fs.existsSync(BUILT_FILE) ? JSON.parse(fs.readFileSync(BUILT_FILE, 'utf8')) : {};

// Later files override earlier ones, and the primary manifest is read last.
const manifestFiles = fs
  .readdirSync(manifestDir)
  .filter((f) => /^manifest-.+\.json$/.test(f))
  .sort((a, b) => (a === PRIMARY_MANIFEST) - (b === PRIMARY_MANIFEST) || a.localeCompare(b));
const byKey = new Map();
for (const file of manifestFiles) {
  const manifest = JSON.parse(fs.readFileSync(path.join(manifestDir, file), 'utf8'));
  for (const [key, value] of Object.entries(manifest)) {
    if (value && typeof value.url === 'string' && /^https?:\/\//.test(value.url)) {
      byKey.set(key, { key, url: value.url, referer: value.referer, primary: file === PRIMARY_MANIFEST });
    }
  }
}
const entries = [...byKey.values()];

fs.mkdirSync(OUT_DIR, { recursive: true });
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'headshots-'));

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
    proc.on('close', (code) => resolve(code === 0 ? null : err.trim() || `exit ${code}`));
  });
}

/**
 * FotMob serves each photo at 192px (`<id>.png`) and 256px (`<id>_large.png`);
 * the larger one is tried first.
 */
function candidateUrls(url) {
  const m = url.match(/^(https:\/\/images\.fotmob\.com\/image_resources\/playerimages\/\d+)\.png$/);
  return m ? [`${m[1]}_large.png`, url] : [url];
}

async function download(url, referer) {
  const headers = { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/png,image/*;q=0.8' };
  if (referer) headers.Referer = referer;
  const res = await fetch(url, { headers, redirect: 'follow' });
  const type = res.headers.get('content-type') || '';
  // Some CDNs label images as octet-stream; ffmpeg rejects anything that isn't one.
  const looksBinary = type.startsWith('image/') || /octet-stream/.test(type);
  if (!res.ok || !looksBinary) throw new Error(`HTTP ${res.status} ${type}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 500) throw new Error(`tiny body (${buf.length} bytes)`);
  return buf;
}

async function processEntry({ key, url, referer, primary }) {
  const out = path.join(OUT_DIR, `${key}.webp`);
  const candidates = candidateUrls(url);
  // A file with no record predates built.json and came from a league or club manifest.
  const madeFrom = built[key] ?? (primary ? null : url);
  if (!force && fs.existsSync(out) && madeFrom === candidates[0]) {
    built[key] = madeFrom;
    return 'skipped';
  }
  let buf = null;
  let usedUrl = null;
  let lastErr = null;
  for (const candidate of candidates) {
    try {
      buf = await download(candidate, referer);
      usedUrl = candidate;
      break;
    } catch (e) {
      lastErr = e;
    }
  }
  if (!buf) throw lastErr;
  if (!force && fs.existsSync(out) && madeFrom === usedUrl) {
    built[key] = usedUrl;
    return 'skipped';
  }
  const raw = path.join(tmpDir, key);
  fs.writeFileSync(raw, buf);
  const err = await ffmpeg(raw, out);
  fs.rmSync(raw, { force: true });
  if (err) {
    fs.rmSync(out, { force: true });
    delete built[key];
    throw new Error(`ffmpeg: ${err.split('\n')[0]}`);
  }
  built[key] = usedUrl;
  return 'written';
}

const stats = { written: 0, skipped: 0, failed: 0 };
const failures = [];
let cursor = 0;
async function worker() {
  while (cursor < entries.length) {
    const entry = entries[cursor++];
    try {
      stats[await processEntry(entry)] += 1;
    } catch (e) {
      stats.failed += 1;
      failures.push({ key: entry.key, url: entry.url, error: String(e.message || e) });
    }
    const done = stats.written + stats.skipped + stats.failed;
    if (done % 100 === 0) console.log(`${done}/${entries.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));
fs.rmSync(tmpDir, { recursive: true, force: true });

const keys = fs
  .readdirSync(OUT_DIR)
  .filter((f) => f.endsWith('.webp'))
  .map((f) => f.slice(0, -5))
  .sort();
fs.writeFileSync(INDEX_FILE, JSON.stringify(keys) + '\n');
fs.writeFileSync(
  BUILT_FILE,
  JSON.stringify(Object.fromEntries(Object.keys(built).sort().map((k) => [k, built[k]])), null, 1) + '\n'
);

console.log(`entries ${entries.length} · written ${stats.written} · skipped ${stats.skipped} · failed ${stats.failed}`);
console.log(`index: ${keys.length} headshots -> ${path.relative(ROOT, INDEX_FILE)}`);
if (failures.length) {
  const failFile = path.join(manifestDir, 'build-failures.json');
  fs.writeFileSync(failFile, JSON.stringify(failures, null, 1));
  console.log(`failures -> ${failFile}`);
}
