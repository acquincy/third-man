#!/usr/bin/env node
/**
 * Turns scraped club crests into app assets.
 *
 *   node scripts/logos/build.mjs <logos-dir>
 *
 * <logos-dir> holds manifest.json ({ "<squad>": { slug, file, source } }) and files/.
 * Raster crests become 256px WebP (alpha kept); SVGs are copied after stripping
 * anything executable, and the padded 80x80 Bundesliga artboards are cropped.
 *
 * Output: public/logos/<slug>.(webp|svg) and src/data/clubLogos.json
 * ({ "<slug>": { file, source, squad } }). Needs ffmpeg on PATH.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT_DIR = path.join(ROOT, 'public/logos');
const INDEX_FILE = path.join(ROOT, 'src/data/clubLogos.json');

const srcDir = process.argv[2];
if (!srcDir) {
  console.error('usage: node scripts/logos/build.mjs <logos-dir>');
  process.exit(1);
}
const manifest = JSON.parse(fs.readFileSync(path.join(srcDir, 'manifest.json'), 'utf8'));
fs.mkdirSync(OUT_DIR, { recursive: true });

function sanitizeSvg(svg) {
  return svg
    .replace(/<\?xml[^>]*\?>/g, '')
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
    .replace(/(href\s*=\s*["'])\s*javascript:[^"']*/gi, '$1#')
    .trim();
}

// bundesliga.com crests are drawn inside ~10.4..69.6 of an 80x80 artboard
function cropBundesligaArtboard(svg) {
  if (!/viewBox="0 0 80 80"/.test(svg)) return svg;
  return svg
    .replace('viewBox="0 0 80 80"', 'viewBox="9 9 62 62"')
    .replace(/(<svg[^>]*?)\swidth="80"/, '$1 width="62"')
    .replace(/(<svg[^>]*?)\sheight="80"/, '$1 height="62"');
}

const index = {};
let failed = 0;
for (const [squad, entry] of Object.entries(manifest)) {
  const input = path.join(srcDir, 'files', entry.file);
  const isSvg = entry.file.endsWith('.svg');
  const outName = `${entry.slug}.${isSvg ? 'svg' : 'webp'}`;
  const output = path.join(OUT_DIR, outName);
  if (isSvg) {
    let svg = sanitizeSvg(fs.readFileSync(input, 'utf8'));
    svg = cropBundesligaArtboard(svg);
    if (!/^<svg[\s>]/.test(svg)) {
      console.error(`${squad}: not an svg after sanitising`);
      failed += 1;
      continue;
    }
    fs.writeFileSync(output, svg + '\n');
  } else {
    const res = spawnSync('ffmpeg', [
      '-y', '-loglevel', 'error', '-i', input, '-frames:v', '1',
      '-vf', "scale='min(256,iw)':'min(256,ih)':force_original_aspect_ratio=decrease:flags=lanczos,format=yuva420p",
      '-c:v', 'libwebp', '-quality', '88', '-compression_level', '6', output,
    ]);
    if (res.status !== 0) {
      console.error(`${squad}: ffmpeg ${String(res.stderr).split('\n')[0]}`);
      failed += 1;
      continue;
    }
  }
  index[entry.slug] = { file: outName, source: entry.source, squad };
}

const sorted = Object.fromEntries(Object.entries(index).sort(([a], [b]) => a.localeCompare(b)));
fs.writeFileSync(INDEX_FILE, JSON.stringify(sorted, null, 1) + '\n');
console.log(`logos: ${Object.keys(sorted).length} written, ${failed} failed -> ${path.relative(ROOT, INDEX_FILE)}`);
