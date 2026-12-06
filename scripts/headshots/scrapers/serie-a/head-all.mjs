// HEAD every manifest URL (no Referer), 4 at a time; for small league files, record dimensions via ffprobe.
import fs from 'fs';
import { execFileSync } from 'child_process';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const m = JSON.parse(fs.readFileSync('manifest-serie-a.json', 'utf8'));
const ents = Object.entries(m);
const res = {};
let i = 0;
async function worker() {
  while (i < ents.length) {
    const [k, v] = ents[i++];
    const r = await fetch(v.url, { method: 'HEAD', headers: { 'User-Agent': UA } });
    res[k] = { status: r.status, ct: r.headers.get('content-type'), len: +r.headers.get('content-length') };
    await new Promise(r => setTimeout(r, 150));
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
const bad = Object.entries(res).filter(([k, r]) => r.status !== 200 || !/^image\//.test(r.ct || ''));
console.log('checked', ents.length, 'bad', bad.length, bad.map(b => b[0] + ':' + b[1].status));
const small = Object.entries(res).filter(([k, r]) => m[k].source === 'league' && r.len < 200000);
fs.mkdirSync('dl-test/small', { recursive: true });
for (const [k] of small) {
  const f = `dl-test/small/${k}.webp`;
  const buf = Buffer.from(await (await fetch(m[k].url, { headers: { 'User-Agent': UA } })).arrayBuffer());
  fs.writeFileSync(f, buf);
  const dims = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', f]).toString().trim();
  res[k].dims = dims; console.log('small', k, res[k].len, dims);
}
fs.writeFileSync('scripts-serie-a/head-results.json', JSON.stringify(res, null, 1));
