/**
 * Refreshes players_data-2026_2027.csv, the raw FBref season table.
 *
 *   node scripts/data/fetch-fbref.mjs           download, validate, replace the file
 *   node scripts/data/fetch-fbref.mjs --force   also accept a file that is older than the current one
 *
 * FBref blocks automated requests, so the table comes from the public Kaggle
 * dataset that mirrors it (hubertsidorowicz/football-players-stats-2026-2027,
 * MIT licence, refreshed through the season). The download is validated before it
 * replaces anything, and the previous file is kept as players_data-2026_2027.prev.csv.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const DATASET = 'hubertsidorowicz/football-players-stats-2026-2027';
const FILE_IN_ZIP = 'players_data-2026_2027.csv';
const TARGET = resolve(ROOT, 'players_data-2026_2027.csv');
const BACKUP = resolve(ROOT, 'players_data-2026_2027.prev.csv');
const FORCE = process.argv.includes('--force');

const EXPECTED_COMPS = ['eng Premier League', 'es La Liga', 'de Bundesliga', 'it Serie A', 'fr Ligue 1'];
/** Columns the app and the FotMob merge cannot work without. */
const REQUIRED_COLUMNS = ['Rk', 'Player', 'Nation', 'Pos', 'Squad', 'Comp', 'Age', 'MP', 'Starts', 'Min', 'Gls', 'Ast'];
const MIN_ROWS = 1500;

/** Extracts one file from a zip held in memory (stored or deflated entries; zip64 sizes understood). */
function unzipEntry(zip, wanted) {
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 65557); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Download is not a zip archive.');
  const entries = zip.readUInt16LE(eocd + 10);
  let p = zip.readUInt32LE(eocd + 16);
  const names = [];
  for (let n = 0; n < entries; n++) {
    if (zip.readUInt32LE(p) !== 0x02014b50) throw new Error('Corrupt zip directory.');
    const method = zip.readUInt16LE(p + 10);
    let compressedSize = zip.readUInt32LE(p + 20);
    const uncompressedSize = zip.readUInt32LE(p + 24);
    const nameLen = zip.readUInt16LE(p + 28);
    const extraLen = zip.readUInt16LE(p + 30);
    const commentLen = zip.readUInt16LE(p + 32);
    let localOffset = zip.readUInt32LE(p + 42);
    const name = zip.toString('utf8', p + 46, p + 46 + nameLen);
    names.push(name);
    if (name === wanted) {
      // zip64: any field set to 0xffffffff has its real value in extra record 0x0001,
      // in the fixed order uncompressed size, compressed size, local header offset.
      const extraEnd = p + 46 + nameLen + extraLen;
      for (let e = p + 46 + nameLen; e + 4 <= extraEnd; e += 4 + zip.readUInt16LE(e + 2)) {
        if (zip.readUInt16LE(e) !== 0x0001) continue;
        let v = e + 4;
        if (uncompressedSize === 0xffffffff) v += 8;
        if (compressedSize === 0xffffffff) {
          compressedSize = Number(zip.readBigUInt64LE(v));
          v += 8;
        }
        if (localOffset === 0xffffffff) localOffset = Number(zip.readBigUInt64LE(v));
      }
      if (compressedSize === 0xffffffff || localOffset === 0xffffffff) throw new Error('Could not read zip64 sizes.');
      const start = localOffset + 30 + zip.readUInt16LE(localOffset + 26) + zip.readUInt16LE(localOffset + 28);
      const data = zip.subarray(start, start + compressedSize);
      if (method === 0) return data;
      if (method === 8) return inflateRawSync(data);
      throw new Error(`Unsupported zip compression method ${method}.`);
    }
    p += 46 + nameLen + extraLen + commentLen;
  }
  throw new Error(`"${wanted}" is not in the archive (found: ${names.join(', ')}).`);
}

function parseCsvLine(line) {
  const fields = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else quoted = !quoted;
    } else if (ch === ',' && !quoted) {
      fields.push(cur);
      cur = '';
    } else cur += ch;
  }
  fields.push(cur);
  return fields;
}

/** Header list, row count and the furthest matchday reached in each league. */
function summarise(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headers = parseCsvLine(lines[0]);
  const comp = headers.indexOf('Comp');
  const mp = headers.indexOf('MP');
  const matchdays = {};
  for (const line of lines.slice(1)) {
    const f = parseCsvLine(line);
    matchdays[f[comp]] = Math.max(matchdays[f[comp]] ?? 0, Number(f[mp]) || 0);
  }
  return { headers, rows: lines.length - 1, matchdays };
}

const res = await fetch(`https://www.kaggle.com/api/v1/datasets/download/${DATASET}`, { redirect: 'follow' });
if (!res.ok) throw new Error(`Kaggle download failed: HTTP ${res.status}.`);
const text = unzipEntry(Buffer.from(await res.arrayBuffer()), FILE_IN_ZIP).toString('utf8');
const next = summarise(text);

const missing = REQUIRED_COLUMNS.filter((c) => !next.headers.includes(c));
if (missing.length) throw new Error(`Downloaded table is missing column(s): ${missing.join(', ')}.`);
if (next.rows < MIN_ROWS) throw new Error(`Downloaded table has only ${next.rows} rows; expected at least ${MIN_ROWS}.`);
const comps = Object.keys(next.matchdays).sort();
if (comps.join('|') !== [...EXPECTED_COMPS].sort().join('|')) {
  throw new Error(`Downloaded table covers unexpected competitions: ${comps.join(', ')}.`);
}

if (existsSync(TARGET)) {
  const currentText = readFileSync(TARGET, 'utf8');
  const current = summarise(currentText);
  const dropped = current.headers.filter((h) => !next.headers.includes(h));
  if (dropped.length) throw new Error(`Downloaded table dropped column(s) the current file has: ${dropped.join(', ')}.`);
  const behind = EXPECTED_COMPS.filter((c) => next.matchdays[c] < current.matchdays[c]);
  if (behind.length && !FORCE) {
    throw new Error(`Downloaded table is behind the current file for ${behind.join(', ')}. Re-run with --force to accept it.`);
  }
  for (const c of EXPECTED_COMPS) {
    console.log(`${c.padEnd(20)} matchday ${current.matchdays[c]} -> ${next.matchdays[c]}`);
  }
  if (currentText === text) {
    console.log(`No change: the published table is the one already on disk (${next.rows} rows).`);
    process.exit(0);
  }
  copyFileSync(TARGET, BACKUP);
  console.log(`Rows ${current.rows} -> ${next.rows}. Previous file kept as ${BACKUP}`);
} else {
  for (const c of EXPECTED_COMPS) console.log(`${c.padEnd(20)} matchday ${next.matchdays[c]}`);
}

writeFileSync(TARGET, text);
console.log(`Wrote ${TARGET}`);
