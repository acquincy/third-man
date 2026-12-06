// Build scratchpad/logos/sources.json: { squadName: { league, url, source } } from league caches.
// Run from scratchpad/logos: node scripts/build-sources.mjs
import fs from 'fs';
import { execFileSync } from 'child_process';
const HS = '../headshots';
const out = {};
const add = (league, name, url, source = 'league') => { out[name] = { league, url, source }; };

// Premier League: pulselive team ids == badge ids on resources.premierleague.com (premierleague25 site)
const pl = { Arsenal: 3, 'Aston Villa': 7, Bournemouth: 91, Brentford: 94, Brighton: 36, Chelsea: 8, 'Coventry City': 9,
  'Crystal Palace': 31, Everton: 11, Fulham: 54, 'Hull City': 88, 'Ipswich Town': 40, 'Leeds United': 2, Liverpool: 14,
  'Manchester City': 43, 'Manchester Utd': 1, Newcastle: 4, Nottingham: 17, Sunderland: 56, Tottenham: 6 };
const plTeams = JSON.parse(fs.readFileSync(`${HS}/scripts-premier-league/raw/teams.json`, 'utf8')).data.map(t => t.id);
for (const [n, id] of Object.entries(pl)) {
  if (!plTeams.includes(String(id))) throw new Error('PL id not in teams.json ' + n);
  add('premier-league', n, `https://resources.premierleague.com/premierleague25/badges/${id}.svg`);
}

// La Liga: laliga.com clubs page __NEXT_DATA__ shield.resizes.xlarge
const llSlug = { 'Alavés': 'd-alaves', 'Athletic Club': 'athletic-club', 'Atlético Madrid': 'atletico-de-madrid', Barcelona: 'fc-barcelona',
  'Celta Vigo': 'rc-celta', 'Dep. A Coruña': 'rc-deportivo', Elche: 'elche-c-f', Espanyol: 'rcd-espanyol', Getafe: 'getafe-cf',
  Levante: 'levante-ud', 'Málaga': 'malaga-cf', Osasuna: 'c-a-osasuna', 'Racing Sant': 'r-racing-club', 'Rayo Vallecano': 'rayo-vallecano',
  'Real Betis': 'real-betis', 'Real Madrid': 'real-madrid', 'Real Sociedad': 'real-sociedad', Sevilla: 'sevilla-fc', Valencia: 'valencia-cf',
  Villarreal: 'villarreal-cf' };
const llLines = execFileSync('node', ['scripts/nd-shields.js', 'raw/laliga-clubs.html'], { encoding: 'utf8' }).trim().split('\n');
const llMap = Object.fromEntries(llLines.map(l => { const p = l.split(' | '); return [p[0].trim(), p[2].trim()]; }));
for (const [n, s] of Object.entries(llSlug)) { if (!llMap[s]) throw new Error('LL ' + n); add('la-liga', n, llMap[s]); }

// Serie A: squad page RSC -> team object "logo": media-sdp.legaseriea.it/clubLogos/<id>.webp
const saSlug = { Atalanta: 'atalanta', Bologna: 'bologna', Cagliari: 'cagliari', Como: 'como', Fiorentina: 'fiorentina', Frosinone: 'frosinone',
  Genoa: 'genoa', Inter: 'inter', Juventus: 'juventus', Lazio: 'lazio', Lecce: 'lecce', Milan: 'milan', Monza: 'monza', Napoli: 'napoli',
  Parma: 'parma', Roma: 'roma', Sassuolo: 'sassuolo', Torino: 'torino', Udinese: 'udinese', Venezia: 'venezia' };
for (const [n, s] of Object.entries(saSlug)) {
  const raw = fs.readFileSync(`${HS}/raw-serie-a/squad-${s}.html`, 'utf8');
  const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g; let m, txt = '';
  while ((m = re.exec(raw))) { try { txt += JSON.parse(m[1]); } catch (e) { } }
  const ti = txt.match(/"teamImage":"https:\/\/media-sdp\.legaseriea\.it\/teamImages\/([0-9a-f]+)\.webp"/);
  const lg = txt.match(new RegExp(`"url":"https://www.legaseriea.it/team/${s}/"[^{}]*?"logo":"(https://media-sdp\\.legaseriea\\.it/clubLogos/[0-9a-f]+\\.webp)"`));
  const url = lg ? lg[1] : ti ? `https://media-sdp.legaseriea.it/clubLogos/${ti[1]}.webp` : null;
  if (!url) throw new Error('SA ' + n);
  add('serie-a', n, url);
}

// Ligue 1: ma-api championship-clubs -> championships["1"].assets.logo.large (768px)
const l1 = JSON.parse(fs.readFileSync(`${HS}/scripts-ligue-1/raw/champclubs.json`, 'utf8')).championshipsClubs;
const l1Name = { Angers: 'Angers', Auxerre: 'Auxerre', Brest: 'Brest', 'Le Havre': 'Le Havre', 'Le Mans': 'Le Mans', Lens: 'Lens', Lille: 'Lille',
  Lorient: 'Lorient', Lyon: 'Lyon', Marseille: 'Marseille', Monaco: 'Monaco', Nice: 'Nice', 'Paris FC': 'Paris FC', 'Paris SG': 'Paris Saint-Germain',
  Rennes: 'Rennes', Strasbourg: 'Strasbourg', Toulouse: 'Toulouse', Troyes: 'Troyes' };
for (const [n, on] of Object.entries(l1Name)) {
  const c = Object.values(l1).find(c => c.officialName === on && c.championships?.['1']?.active);
  const a = c && (c.championships['1'].assets || c.assets);
  if (!a?.logo?.large) throw new Error('L1 ' + n);
  add('ligue-1', n, a.logo.large);
}

// Bundesliga: ng-state club logos for season DFL-SEA-0001KA
const bl = { Augsburg: '000010', 'Bayern Munich': '00000G', Dortmund: '000007', Elversberg: '000N6L', Frankfurt: '00000F', Freiburg: '00000A',
  Gladbach: '000004', 'Hamburger SV': '00000C', Hoffenheim: '000002', 'Köln': '000008', Leverkusen: '00000B', 'Mainz 05': '000006',
  'Paderborn 07': '00000L', 'RB Leipzig': '000017', 'Schalke 04': '000009', Stuttgart: '00000D', 'Union Berlin': '00000V', 'Werder Bremen': '00000E' };
for (const [n, id] of Object.entries(bl)) add('bundesliga', n, `https://assets.bundesliga.com/clublogos/DFL-SEA-0001KA/DFL-CLU-${id}.svg`);

fs.writeFileSync('sources.json', JSON.stringify(out, null, 1));
console.log(Object.keys(out).length, 'clubs');
