import fs from 'fs';
const players = JSON.parse(fs.readFileSync('players-serie-a.json', 'utf8'));
const league = JSON.parse(fs.readFileSync('raw-serie-a/league-players.json', 'utf8')).filter(p => p.img);
const overrides = fs.existsSync('scripts-serie-a/overrides.json') ? JSON.parse(fs.readFileSync('scripts-serie-a/overrides.json', 'utf8')) : {};

const norm = s => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ø/g, 'o').replace(/Ø/g, 'o').replace(/ß/g, 'ss').replace(/æ/g, 'ae').replace(/ł/g, 'l').replace(/Ł/g, 'l').replace(/đ/g, 'd').replace(/ı/g, 'i')
  .toLowerCase().replace(/['’`.]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const toks = s => norm(s).split(' ').filter(Boolean);
const slugOf = sq => sq.toLowerCase().replace(/\s+/g, '-');

for (const l of league) {
  l.names = [...new Set([`${l.first || ''} ${l.last || ''}`, l.short, l.shirt, (l.slug || '').replace(/-/g, ' ')].filter(Boolean).map(norm))];
  l.toks = new Set(l.names.flatMap(n => n.split(' ')));
  l.lastToks = toks(l.last);
  l.year = (l.dob || '').slice(0, 4);
}
const byId = Object.fromEntries(league.map(l => [l.id.split('::').pop(), l]));

function score(p, l) {
  const pn = norm(p.name), pt = toks(p.name);
  const yearOk = !l.year || !p.born || l.year === p.born;
  const yearKnownOk = l.year && p.born && l.year === p.born;
  if (!yearOk) return 0;
  if (l.names.includes(pn)) return yearKnownOk ? 100 : 90;
  // all CSV tokens contained in league tokens (e.g. "Akor Adams" vs "Akor Jerome Adams")
  const allIn = pt.every(t => l.toks.has(t));
  const ltFull = toks(`${l.first} ${l.last}`);
  const allRev = ltFull.length && ltFull.every(t => pt.includes(t));
  if ((allIn || allRev) && yearKnownOk) return 85;
  if ((allIn || allRev) && pt.length >= 2) return 70;
  // last name tokens all present in CSV name + year match
  if (l.lastToks.length && l.lastToks.every(t => pt.includes(t)) && yearKnownOk) {
    // first initial check where available
    const f = toks(l.first)[0];
    if (f && pt.some(t => t[0] === f[0])) return 65;
    return 55;
  }
  // CSV last token equals league last token and year matches (compound surnames)
  if (yearKnownOk && pt.length && l.lastToks.length && pt[pt.length - 1] === l.lastToks[l.lastToks.length - 1]) return 50;
  // single-name league player (e.g. "Bremer") whose name appears in CSV
  if (yearKnownOk && l.names.some(n => n.split(' ').length === 1 && pt.includes(n))) return 60;
  // CSV single name (e.g. "Pedro") contained in league tokens
  if (yearKnownOk && pt.length === 1 && l.toks.has(pt[0])) return 60;
  return 0;
}

const manifest = {}, missing = [], review = [];
for (const p of players) {
  if (overrides[p.key] !== undefined) {
    const o = overrides[p.key];
    if (o === null) { missing.push(p.key); continue; }
    if (o.leagueId) { const l = byId[o.leagueId]; manifest[p.key] = { url: l.img, source: 'league', matchedName: l.short || `${l.first} ${l.last}` }; continue; }
    manifest[p.key] = o; continue;
  }
  const sq = slugOf(p.squad);
  const pick = (pool, min) => {
    const sc = pool.map(l => [score(p, l), l]).filter(x => x[0] >= min).sort((a, b) => b[0] - a[0]);
    if (!sc.length) return null;
    if (sc.length > 1 && sc[1][0] === sc[0][0] && sc[1][1].id !== sc[0][1].id) return { amb: sc.slice(0, 3) };
    return { s: sc[0][0], l: sc[0][1] };
  };
  let r = pick(league.filter(l => l.teamSlug === sq), 50), where = 'squad';
  if (!r || r.amb) { const r2 = pick(league.filter(l => l.teamSlug !== sq), 85); if (r2 && !r2.amb) { r = r2; where = 'league'; } }
  if (!r || r.amb) {
    missing.push(p.key);
    if (r && r.amb) review.push(`AMB ${p.key} ${p.born} -> ` + r.amb.map(x => `${x[0]}:${x[1].short}(${x[1].year})`).join(' | '));
    continue;
  }
  const l = r.l;
  manifest[p.key] = { url: l.img, source: 'league', matchedName: l.short || `${l.first} ${l.last}` };
  if (r.s < 85 || where !== 'squad') review.push(`${r.s} ${where} ${p.key} "${p.name}" ${p.born} -> "${l.short}" ${l.dob} ${l.teamSlug}`);
}
fs.writeFileSync('manifest-serie-a.json', JSON.stringify(manifest, null, 2));
fs.writeFileSync('missing-serie-a.json', JSON.stringify(missing, null, 2));
fs.writeFileSync('scripts-serie-a/review.txt', review.join('\n'));
console.log('matched', Object.keys(manifest).length, 'missing', missing.length);
// detect duplicate image assignments
const cnt = {}; for (const [k, v] of Object.entries(manifest)) (cnt[v.url] ||= []).push(k);
for (const [u, ks] of Object.entries(cnt)) if (ks.length > 1) console.log('DUP', ks.join(', '));
