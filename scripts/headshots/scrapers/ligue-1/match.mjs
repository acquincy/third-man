// Match FBref players to LFP API player records.
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const ROOT = path.resolve(DIR, '..');
const players = JSON.parse(fs.readFileSync(path.join(ROOT, 'players-ligue-1.json'), 'utf8'));
const league = Object.values(JSON.parse(fs.readFileSync(path.join(DIR, 'raw', 'league-players.json'), 'utf8')));
const clubs = JSON.parse(fs.readFileSync(path.join(DIR, 'raw', 'league-clubs.json'), 'utf8'));
const overrides = fs.existsSync(path.join(DIR, 'overrides.json'))
  ? JSON.parse(fs.readFileSync(path.join(DIR, 'overrides.json'), 'utf8')) : {};

const SQUAD = {
  Marseille: 'l1_championship_club_2026_1', 'Paris SG': 'l1_championship_club_2026_13', Rennes: 'l1_championship_club_2026_14',
  Strasbourg: 'l1_championship_club_2026_15', Lille: 'l1_championship_club_2026_158', Lyon: 'l1_championship_club_2026_159',
  Toulouse: 'l1_championship_club_2026_16', Auxerre: 'l1_championship_club_2026_2', 'Le Mans': 'l1_championship_club_2026_26',
  Nice: 'l1_championship_club_2026_30', Troyes: 'l1_championship_club_2026_33', Angers: 'l1_championship_club_2026_37',
  Brest: 'l1_championship_club_2026_44', 'Le Havre': 'l1_championship_club_2026_5', Lens: 'l1_championship_club_2026_6',
  Lorient: 'l1_championship_club_2026_7', Monaco: 'l1_championship_club_2026_9', 'Paris FC': 'l1_championship_club_2026_90',
};

const norm = (s) => (s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/ø/gi, 'o').replace(/æ/gi, 'ae').replace(/ß/g, 'ss').replace(/ł/gi, 'l').replace(/đ/gi, 'd').replace(/ı/g, 'i')
  .toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
const toks = (s) => norm(s).split(' ').filter((t) => t && !['de', 'da', 'do', 'dos', 'das', 'van', 'der', 'el', 'al', 'le', 'la', 'di', 'du', 'ben', 'bin', 'jr', 'junior'].includes(t));
const compact = (s) => norm(s).replace(/ /g, '');

const matchP = JSON.parse(fs.readFileSync(path.join(DIR, 'raw', 'match-players.json'), 'utf8'));
const lfp = (id) => id.split('_').pop();
const leagueIds = new Set(league.map((p) => lfp(p.id)));
for (const [id, p] of Object.entries(matchP)) {
  if (leagueIds.has(lfp(id))) continue;
  league.push({ ...p, id, championships: { 1: { championshipClubId: p.clubId, assets: p.assets } }, departed: true });
}
const L = league.map((p) => {
  const ch = p.championships['1'];
  let bust = ch.assets?.bustPictures?.large || '';
  let prevClub = null;
  const mp = Object.entries(matchP).filter(([k, v]) => lfp(k) === lfp(p.id) && v.assets?.bustPictures?.large?.includes('/player_official_')).map(([, v]) => v).sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (!bust.includes('/player_official_') && mp?.assets?.bustPictures?.large?.includes('/player_official_')) {
    bust = mp.assets.bustPictures.large; prevClub = clubs[mp.clubId]?.name;
  }
  return { prevClub, departed: !!p.departed,
    id: p.id, first: p.firstName, last: p.lastName, known: p.knownName, born: (p.birthDate || '').slice(0, 4),
    club: ch.championshipClubId, clubName: clubs[ch.championshipClubId]?.name,
    full: `${p.firstName} ${p.lastName}`.trim(), bust,
    face: ch.assets?.facePictures?.large, official: bust.includes('/player_official_'),
  };
});

function score(fb, lp) {
  const fbN = compact(fb.name);
  const names = [lp.full, lp.known, `${lp.last} ${lp.first}`].filter(Boolean);
  if (names.some((n) => compact(n) === fbN)) return 100;
  const ft = toks(fb.name), lt = new Set([...toks(lp.full), ...toks(lp.known || '')]);
  if (!ft.length) return 0;
  const hit = ft.filter((t) => lt.has(t)).length;
  const lastT = toks(lp.last), knownT = toks(lp.known || '');
  // all FBref tokens appear in league name tokens
  if (hit === ft.length) return 90;
  // league known name equals one FBref token (single-name players)
  if (knownT.length && knownT.every((t) => ft.includes(t))) return 85;
  // league tokens all contained in fbref
  const lAll = toks(lp.full);
  if (lAll.length && lAll.every((t) => ft.includes(t))) return 85;
  // surname match (all league surname tokens in fbref) + first initial
  if (lastT.length && lastT.every((t) => ft.includes(t))) {
    const fi = norm(lp.first)[0];
    return ft[0][0] === fi ? 75 : 60;
  }
  // last token of fbref matches any league token
  if (lt.has(ft[ft.length - 1])) return 50;
  if (hit) return 40;
  // compact containment (e.g. hyphen/space differences)
  const lc = compact(lp.full);
  if (fbN.length > 5 && (lc.includes(fbN) || fbN.includes(lc))) return 70;
  return 0;
}

const manifest = {}, missing = [], review = [];
const used = new Map();
for (const fb of players) {
  if (overrides[fb.key] !== undefined) {
    const o = overrides[fb.key];
    if (o === null) { missing.push(fb.key); continue; }
    if (typeof o === 'string') {
      const lp = L.find((x) => lfp(x.id) === String(o));
      if (lp && lp.official) { manifest[fb.key] = { url: lp.bust, source: 'league', matchedName: lp.known || lp.full }; used.set(lp.id, fb.key); }
      else missing.push(fb.key);
      continue;
    }
    manifest[fb.key] = o; continue;
  }
  const club = SQUAD[fb.squad];
  const cands = L.map((lp) => {
    let s = score(fb, lp);
    if (!s) return null;
    const yearOk = !fb.born || !lp.born || fb.born === lp.born;
    const yearNear = fb.born && lp.born && Math.abs(+fb.born - +lp.born) === 1;
    if (!yearOk && !(yearNear && s >= 90)) return null;
    if (yearNear) s -= 10;
    const sameClub = lp.club === club;
    return { lp, s, sameClub, yearOk };
  }).filter(Boolean).sort((a, b) => (b.sameClub - a.sameClub) || (b.s - a.s));

  const sameClub = cands.filter((c) => c.sameClub);
  let pick = null, why = '';
  if (sameClub.length) {
    const best = sameClub[0];
    const ties = sameClub.filter((c) => c.s === best.s);
    if (ties.length === 1 && best.s >= 75) { pick = best; why = 'club'; }
    else if (ties.length === 1 && best.s >= 50 && fb.born && best.lp.born === fb.born) { pick = best; why = 'club-weak'; }
  }
  if (!pick) {
    const other = cands.filter((c) => !c.sameClub && c.s >= 85 && c.yearOk && fb.born && c.lp.born === fb.born);
    if (other.length === 1) { pick = other[0]; why = 'league-transfer'; }
  }
  if (!pick) {
    missing.push(fb.key);
    review.push({ key: fb.key, name: fb.name, squad: fb.squad, born: fb.born, cands: cands.slice(0, 4).map((c) => `${c.s} ${c.lp.full}${c.lp.known ? ' [' + c.lp.known + ']' : ''} ${c.lp.born} ${c.lp.clubName}`) });
    continue;
  }
  const lp = pick.lp;
  if (!lp.official) { missing.push(fb.key); review.push({ key: fb.key, name: fb.name, note: 'matched but placeholder image', match: `${lp.full} ${lp.clubName}`, bust: lp.bust }); continue; }
  if (used.has(lp.id)) review.push({ key: fb.key, note: 'DUPLICATE match with ' + used.get(lp.id), match: lp.full });
  used.set(lp.id, fb.key);
  manifest[fb.key] = { url: lp.bust, source: 'league', matchedName: lp.known ? `${lp.known} (${lp.full})` : lp.full };
  if (lp.prevClub) { manifest[fb.key].note = `league photo from previous club (${lp.prevClub})`; review.push({ key: fb.key, note: 'prev-club photo ' + lp.prevClub }); }
  if (why !== 'club' || pick.s < 90) review.push({ key: fb.key, name: fb.name, squad: fb.squad, born: fb.born, why, s: pick.s, match: `${lp.full}${lp.known ? ' [' + lp.known + ']' : ''} ${lp.born} ${lp.clubName}` });
}

fs.writeFileSync(path.join(DIR, 'league-manifest.json'), JSON.stringify(manifest, null, 1));
fs.writeFileSync(path.join(DIR, 'league-missing.json'), JSON.stringify(missing, null, 1));
fs.writeFileSync(path.join(DIR, 'review.json'), JSON.stringify(review, null, 1));
console.log('matched', Object.keys(manifest).length, 'missing', missing.length, 'review', review.length);
