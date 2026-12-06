import fs from 'fs';
// Extract the RSC payload chunks (self.__next_f.push([1,"..."])), JSON-decode them, concatenate,
// then scan for player objects with a brace-balanced scanner.
function rscText(raw) {
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
  let m, s = '';
  while ((m = re.exec(raw))) { try { s += JSON.parse(m[1]); } catch (e) { } }
  return s;
}
function objAt(s, i) {
  let depth = 0, inStr = false;
  for (let j = i; j < s.length; j++) {
    const c = s[j];
    if (inStr) { if (c === '\\') j++; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}') { depth--; if (depth === 0) return s.slice(i, j + 1); }
  }
  return null;
}
const out = []; const seen = new Set();
for (const f of fs.readdirSync('raw-serie-a').filter(f => f.startsWith('squad-'))) {
  const team = f.slice(6, -5);
  const s = rscText(fs.readFileSync('raw-serie-a/' + f, 'utf8'));
  let idx = 0, n = 0; const seasons = new Set();
  while ((idx = s.indexOf('{"seasonId":', idx)) >= 0) {
    const js = objAt(s, idx); idx++;
    if (!js) continue;
    let o; try { o = JSON.parse(js); } catch (e) { console.error('fail', team, js.slice(0, 120)); continue; }
    if (!o.playerId) continue;
    seasons.add(o.seasonId);
    const k = o.playerId + '|' + o.teamSlug;
    if (seen.has(k)) continue; seen.add(k); n++;
    out.push({ team, teamSlug: o.teamSlug, season: o.seasonId, id: o.playerId, slug: o.playerSlug, first: o.mediaFirstName, last: o.mediaLastName, shirt: o.shirtName, short: o.shortName, dob: o.dateOfBirth, role: o.roleLabel, status: o.playerStatus, img: o.playerImage });
  }
  console.log(team, n, [...seasons].map(x => x.split('::').pop().slice(0, 6)).join(','));
}
fs.writeFileSync('raw-serie-a/league-players.json', JSON.stringify(out, null, 1));
console.log('total', out.length, 'noimg', out.filter(p => !p.img).length);
