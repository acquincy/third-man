// Fetch all Ligue 1 2026 squads + player records from the LFP public API (ma-api.ligue1.fr).
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const OUT = path.join(DIR, 'raw', 'league-players.json');
const API = 'https://ma-api.ligue1.fr';
const H = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json',
  Origin: 'https://ligue1.com',
  Referer: 'https://ligue1.com/',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(p) {
  for (let i = 0; i < 3; i++) {
    const r = await fetch(API + p, { headers: H });
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    await sleep(1000 * (i + 1));
  }
  return null;
}

const clubs = (await get('/championship-clubs')).championshipsClubs;
const ids = new Map(); // playerId -> clubName
for (const c of Object.values(clubs)) {
  const ch = c.championships?.['1'];
  if (!ch || c.season !== 2026 || !ch.active) continue;
  for (const pid of ch.playersIds || []) ids.set(pid, c.name);
}
console.log('clubs', [...new Set(ids.values())].length, 'players', ids.size);

const cache = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : {};
const todo = [...ids.keys()].filter((id) => !cache[id]);
let n = 0;
async function worker() {
  while (todo.length) {
    const id = todo.shift();
    const d = await get('/championship-player/' + id);
    if (d) cache[id] = d;
    if (++n % 50 === 0) { console.log(n); fs.writeFileSync(OUT, JSON.stringify(cache)); }
    await sleep(150);
  }
}
await Promise.all([worker(), worker(), worker()]);
fs.writeFileSync(OUT, JSON.stringify(cache));
fs.writeFileSync(path.join(DIR, 'raw', 'league-clubs.json'), JSON.stringify(clubs));
console.log('done', Object.keys(cache).length);
