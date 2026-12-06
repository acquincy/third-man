// GET every non-league URL + a random sample of league URLs with a browser UA and no Referer.
const m = require('../manifest-la-liga.json');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const ACCEPT = 'image/avif,image/webp,image/apng,image/*,*/*;q=0.8';
const entries = Object.entries(m);
const league = entries.filter(([, v]) => v.source === 'league').sort(() => Math.random() - 0.5).slice(0, 25);
const others = entries.filter(([, v]) => v.source !== 'league');
(async () => {
  let ok = 0, bad = 0;
  for (const [k, v] of [...league, ...others]) {
    const r = await fetch(v.url, { headers: { 'User-Agent': UA, Accept: ACCEPT } });
    const b = Buffer.from(await r.arrayBuffer());
    const ct = r.headers.get('content-type') || '';
    const good = r.status === 200 && ct.startsWith('image/') && b.length > 2000;
    good ? ok++ : bad++;
    console.log(good ? 'OK ' : 'BAD', r.status, ct.padEnd(10), String(b.length).padStart(8), v.source.padEnd(8), k);
    await new Promise(r => setTimeout(r, 250));
  }
  console.log('ok', ok, 'bad', bad);
})();
