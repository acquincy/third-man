// Collect player identities (incl. departed players) from all played 2026 Ligue 1 match sheets.
import fs from 'node:fs';
import path from 'node:path';

const DIR = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1'));
const API = 'https://ma-api.ligue1.fr';
const H = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/json', Origin: 'https://ligue1.com', Referer: 'https://ligue1.com/',
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const get = async (p) => { const r = await fetch(API + p, { headers: H }); return r.ok ? r.json() : null; };

const matchIds = [];
for (let gw = 1; gw <= 38; gw++) {
  const d = await get(`/championship-matches/championship/1/game-week/${gw}`);
  const ms = (d?.matches || []).filter((m) => m.period === 'fullTime');
  if (!ms.length) break;
  matchIds.push(...ms.map((m) => m.matchId));
  await sleep(150);
}
console.log('matches', matchIds.length);
const out = {}; // playerId -> {identity, clubId, lastDate}
const todo = [...matchIds];
async function worker() {
  while (todo.length) {
    const id = todo.shift();
    const m = await get('/championship-match/' + id);
    if (m) for (const side of ['home', 'away']) {
      const t = m[side]; if (!t?.players) continue;
      for (const [pid, p] of Object.entries(t.players)) {
        const prev = out[pid];
        if (!prev || prev.date < m.date) out[pid] = { ...p.playerIdentity, clubId: t.clubId, date: m.date };
      }
    }
    await sleep(150);
  }
}
await Promise.all([worker(), worker(), worker()]);
fs.writeFileSync(path.join(DIR, 'raw', 'match-players.json'), JSON.stringify(out));
console.log('players', Object.keys(out).length);
