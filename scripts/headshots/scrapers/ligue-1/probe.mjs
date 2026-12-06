// usage: node probe.mjs name url [url...]  -> saves raw/clubs/<name>-<i>.html and prints status
import fs from 'node:fs';
const [, , name, ...urls] = process.argv;
const H = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'fr-FR,fr;q=0.9,en;q=0.8',
};
let i = 0;
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: H, signal: AbortSignal.timeout(30000), redirect: 'follow' });
    const t = await r.text();
    const f = `raw/clubs/${name}-${i}.html`;
    fs.writeFileSync(f, t);
    const cf = /cf-chl|challenge-platform|Just a moment/i.test(t) ? ' [CHALLENGE]' : '';
    console.log(f, r.status, t.length, r.url + cf);
  } catch (e) { console.log(u, 'ERR', e.message); }
  i++;
  await new Promise((r) => setTimeout(r, 500));
}
