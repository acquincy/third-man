#!/usr/bin/env node
/**
 * Prints SQL that upserts public.clubs and links player_season_stats rows to
 * their club and headshot. Logo paths come from src/data/clubLogos.json when present.
 *
 *   node scripts/supabase/gen-sql.mjs clubs   > clubs.sql
 *   node scripts/supabase/gen-sql.mjs players > players.sql
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

const slug = (s) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
const norm = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
const q = (v) => (v === null || v === undefined ? 'null' : `'${String(v).replace(/'/g, "''")}'`);

function parseCsvLine(line) {
  const out = []; let cur = ''; let inQ = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (inQ && line[i + 1] === '"') { cur += '"'; i++; } else inQ = !inQ; }
    else if (ch === ',' && !inQ) { out.push(cur.trim()); cur = ''; }
    else cur += ch;
  }
  out.push(cur.trim());
  return out;
}

const LEAGUES = {
  'eng Premier League': 'Premier League', 'es La Liga': 'La Liga', 'it Serie A': 'Serie A',
  'fr Ligue 1': 'Ligue 1', 'de Bundesliga': 'Bundesliga',
};
const lines = read('players_data-2026_2027.csv').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
const header = parseCsvLine(lines[0]);
const col = (n) => header.indexOf(n);
const rows = lines.slice(1).map(parseCsvLine).filter((f) => f[col('Player')] && f[col('Player')] !== 'Player');

// colours + short names straight from the app's own tables
const colorSrc = read('src/lib/clubColors.ts');
const colors = {};
for (const m of colorSrc.matchAll(/^[ \t]*'?([^':\n]+?)'?:[ \t]*\['(#[0-9A-Fa-f]{6})',\s*'(#[0-9A-Fa-f]{6})'\]/gm)) colors[m[1]] = [m[2], m[3]];
const adapterSrc = read('src/lib/csvAdapter.ts');
const shortBlock = adapterSrc.slice(adapterSrc.indexOf('SHORT_CLUB_MAP'));
const shorts = {};
for (const m of shortBlock.slice(0, shortBlock.indexOf('};')).matchAll(/'([^']+)':\s*'([^']+)'/g)) shorts[m[1]] = m[2];

const logosFile = path.join(ROOT, 'src/data/clubLogos.json');
const logos = fs.existsSync(logosFile) ? JSON.parse(fs.readFileSync(logosFile, 'utf8')) : {};
const headshots = new Set(JSON.parse(read('src/data/headshots.json')));

const mode = process.argv[2];
if (mode === 'clubs') {
  const clubs = new Map();
  for (const f of rows) {
    const name = f[col('Squad')];
    if (!clubs.has(name)) clubs.set(name, f[col('Comp')]);
  }
  const values = [...clubs].sort().map(([name, comp]) => {
    const c = colors[norm(name)] ?? [null, null];
    const logo = logos[slug(name)];
    return `(${[slug(name), name, shorts[name] ?? name, LEAGUES[comp] ?? comp, comp, c[0], c[1],
      logo ? `logos/${logo.file}` : null, logo?.source ?? null].map(q).join(', ')})`;
  });
  console.log(`insert into public.clubs (slug, name, short_name, league, comp, primary_color, secondary_color, logo_path, logo_source) values
${values.join(',\n')}
on conflict (slug) do update set name = excluded.name, short_name = excluded.short_name, league = excluded.league,
  comp = excluded.comp, primary_color = excluded.primary_color, secondary_color = excluded.secondary_color,
  logo_path = excluded.logo_path, logo_source = excluded.logo_source, updated_at = now();`);
} else if (mode === 'players') {
  const values = rows.map((f, i) => {
    const name = f[col('Player')];
    const squad = f[col('Squad')];
    const rk = Number(f[col('Rk')]) || i + 1;
    const id = `${rk}-${slug(name)}-${slug(squad)}`;
    const key = `${slug(name)}--${slug(squad)}`;
    return `(${[id, slug(squad), headshots.has(key) ? `headshots/${key}.webp` : null].map(q).join(', ')})`;
  });
  console.log(`update public.player_season_stats p set club_slug = v.club_slug, headshot_path = v.headshot_path
from (values
${values.join(',\n')}
) as v(id, club_slug, headshot_path) where p.id = v.id;`);
} else {
  console.error('usage: gen-sql.mjs clubs|players');
  process.exit(1);
}
