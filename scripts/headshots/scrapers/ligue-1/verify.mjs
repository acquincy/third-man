// Verify every manifest URL: browser UA, no Referer. HEAD, fall back to GET.
import fs from 'node:fs';
import path from 'node:path';
const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const man = JSON.parse(fs.readFileSync(path.join(DIR, '..', 'manifest-ligue-1.json'), 'utf8'));
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36', Accept: 'image/avif,image/webp,image/png,image/*,*/*;q=0.8' };
const entries = Object.entries(man);
const bad = []; const stats = {};
let i = 0;
async function check(url) {
  let r = await fetch(url, { method: 'HEAD', headers: H, signal: AbortSignal.timeout(30000) });
  if (r.status !== 200) r = await fetch(url, { headers: H, signal: AbortSignal.timeout(30000) });
  return { status: r.status, ct: r.headers.get('content-type'), len: r.headers.get('content-length') };
}
async function worker() {
  while (i < entries.length) {
    const [k, e] = entries[i++];
    try {
      const r = await check(e.url);
      const ok = r.status === 200 && /^image\//.test(r.ct || '');
      const s = `${e.source}:${ok ? 'ok' : 'bad'}`; stats[s] = (stats[s] || 0) + 1;
      if (!ok) bad.push([k, e.url, r.status, r.ct]);
    } catch (err) { bad.push([k, e.url, 'ERR', err.message]); }
    await new Promise((r) => setTimeout(r, 100));
  }
}
await Promise.all([worker(), worker(), worker()]);
console.log(stats); console.log('bad', bad);
