// Download every logo in sources.json to files/<slug>.<ext>, verify, write manifest.json.
// Run from scratchpad/logos: node scripts/download.mjs [--force] [name...]
import fs from 'fs';
import { execFileSync } from 'child_process';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const sources = JSON.parse(fs.readFileSync('sources.json', 'utf8'));
const manifest = fs.existsSync('manifest.json') ? JSON.parse(fs.readFileSync('manifest.json', 'utf8')) : {};
const args = process.argv.slice(2); const force = args.includes('--force'); const only = args.filter(a => !a.startsWith('--'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
export const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

function sniff(buf) {
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.subarray(0, 4).toString() === 'RIFF' && buf.subarray(8, 12).toString() === 'WEBP') return 'webp';
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg';
  const head = buf.subarray(0, 512).toString('utf8').replace(/^﻿/, '').trimStart();
  if (/^<svg[\s>]/i.test(head) || (/^<\?xml/i.test(head) && /<svg[\s>]/i.test(buf.toString('utf8')))) return 'svg';
  return null;
}
function rasterDims(file) {
  const o = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height,pix_fmt', '-of', 'csv=p=0', file], { encoding: 'utf8' }).trim().split(',');
  // full decode check
  execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] });
  return { width: +o[0], height: +o[1], pix_fmt: o[2] };
}
function svgDims(txt) {
  const tag = (txt.match(/<svg\b[^>]*>/i) || [''])[0];
  const vb = tag.match(/viewBox\s*=\s*["']\s*([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)[\s,]+([-\d.e]+)/i);
  const w = tag.match(/\swidth\s*=\s*["']([\d.]+)/i), h = tag.match(/\sheight\s*=\s*["']([\d.]+)/i);
  if (vb) return { width: Math.round(+vb[3]), height: Math.round(+vb[4]) };
  if (w && h) return { width: Math.round(+w[1]), height: Math.round(+h[1]) };
  return { width: null, height: null };
}

const names = Object.keys(sources).filter(n => !only.length || only.includes(n));
let i = 0; const fails = [];
async function worker() {
  while (i < names.length) {
    const name = names[i++]; const s = sources[name]; const slug = slugify(name);
    if (!force && manifest[name] && manifest[name].url === s.url && fs.existsSync('files/' + manifest[name].file)) continue;
    try {
      const r = await fetch(s.url, { headers: { 'User-Agent': UA, Accept: 'image/avif,image/webp,image/svg+xml,image/png,image/*;q=0.8,*/*;q=0.5', Referer: s.referer || '' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      const fmt = sniff(buf); if (!fmt) throw new Error('not an image: ' + r.headers.get('content-type') + ' ' + buf.subarray(0, 40).toString('hex'));
      for (const f of fs.readdirSync('files')) if (f.replace(/\.[^.]+$/, '') === slug) fs.unlinkSync('files/' + f);
      const file = `${slug}.${fmt}`; fs.writeFileSync('files/' + file, buf);
      const d = fmt === 'svg' ? svgDims(buf.toString('utf8')) : rasterDims('files/' + file);
      manifest[name] = { slug, file, url: s.url, source: s.source, width: d.width, height: d.height, format: fmt, ...(d.pix_fmt ? { pix_fmt: d.pix_fmt } : {}), bytes: buf.length, league: s.league };
      console.log('ok', name, file, d.width + 'x' + d.height, d.pix_fmt || '', buf.length);
    } catch (e) { fails.push(name); console.log('FAIL', name, s.url, e.message); }
    await sleep(250);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
const ordered = Object.fromEntries(Object.keys(sources).filter(n => manifest[n]).map(n => [n, manifest[n]]));
fs.writeFileSync('manifest.json', JSON.stringify(ordered, null, 1));
console.log('manifest', Object.keys(ordered).length, 'fails', fails);
