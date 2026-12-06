// FotMob fallback lookup for a list of names. usage: node fotmob.mjs "Name|ClubHint" ...
const H = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (const arg of process.argv.slice(2)) {
  const [name] = arg.split('|');
  const r = await fetch(`https://apigw.fotmob.com/searchapi/suggest?term=${encodeURIComponent(name)}&lang=en`, { headers: H });
  const d = r.ok ? await r.json() : {};
  const opts = (d.squadMemberSuggest || []).flatMap((s) => s.options || []);
  const out = [];
  for (const o of opts.slice(0, 4)) {
    const id = o.payload.id;
    const img = `https://images.fotmob.com/image_resources/playerimages/${id}.png`;
    const h = await fetch(img, { method: 'HEAD', headers: H });
    out.push(`${o.text} team=${o.payload.teamName} img=${h.status} ${h.headers.get('content-type')} ${h.headers.get('content-length')}`);
  }
  console.log(arg, '=>', out.join(' || ') || 'none');
  await sleep(400);
}
