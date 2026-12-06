// For keys in missing-serie-a.json: search FotMob, verify full-name + birth year on the player page,
// write results to raw-serie-a/fotmob-fallback.json (consumed via overrides).
import fs from 'fs';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const H = { 'User-Agent': UA, 'Referer': 'https://www.fotmob.com/', 'Accept-Language': 'en' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const players = JSON.parse(fs.readFileSync('players-serie-a.json', 'utf8'));
const missing = JSON.parse(fs.readFileSync('missing-serie-a.json', 'utf8'));
const out = {};
for (const key of missing) {
  const p = players.find(x => x.key === key);
  const terms = [p.name, norm(p.name)];
  let sugg = [];
  for (const t of terms) {
    const r = await fetch('https://www.fotmob.com/api/data/search/suggest?lang=en&term=' + encodeURIComponent(t), { headers: H });
    if (r.ok) { const j = await r.json(); sugg = (j.find(g => g.title?.key === 'players')?.suggestions || []).filter(s => s.type === 'player'); }
    await sleep(500);
    if (sugg.length) break;
  }
  const cands = [];
  for (const s of sugg.slice(0, 5)) {
    const nameOk = norm(s.name) === norm(p.name) || norm(p.name).split(' ').every(t => norm(s.name).split(' ').includes(t));
    if (!nameOk) continue;
    const r = await fetch(`https://www.fotmob.com/players/${s.id}/x`, { headers: H });
    const html = await r.text(); await sleep(600);
    const bd = (html.match(/"birthDate":\{"utcTime":"(\d{4})/) || [])[1];
    cands.push({ id: s.id, name: s.name, team: s.teamName, year: bd, yearOk: bd === p.born });
  }
  const ok = cands.filter(c => c.yearOk);
  console.log(key, p.born, JSON.stringify(cands));
  if (ok.length === 1) out[key] = { url: `https://images.fotmob.com/image_resources/playerimages/${ok[0].id}.png`, source: 'fallback', matchedName: ok[0].name, fotmobId: ok[0].id, currentTeam: ok[0].team };
}
fs.writeFileSync('raw-serie-a/fotmob-fallback.json', JSON.stringify(out, null, 1));
console.log('found', Object.keys(out).length, 'of', missing.length);
