import fs from 'fs';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const m = JSON.parse(fs.readFileSync('manifest-serie-a.json', 'utf8'));
const ents = Object.entries(m);
const league = ents.filter(e => e[1].source === 'league').sort(() => Math.random() - 0.5).slice(0, 25);
const fb = ents.filter(e => e[1].source !== 'league');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let ok = 0, bad = [];
for (const [k, v] of [...league, ...fb]) {
  // no Referer / Origin sent on purpose
  const r = await fetch(v.url, { method: 'GET', headers: { 'User-Agent': UA } });
  const ct = r.headers.get('content-type'); const buf = Buffer.from(await r.arrayBuffer());
  const good = r.status === 200 && /^image\//.test(ct) && buf.length > 2000;
  good ? ok++ : bad.push(k);
  console.log(good ? 'OK ' : 'BAD', r.status, ct, buf.length, v.source, k);
  await sleep(250);
}
console.log('ok', ok, 'bad', bad.length, bad);
