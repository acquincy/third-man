#!/usr/bin/env node
/**
 * Uploads public/headshots/*.webp and public/logos/* to the Supabase Storage
 * bucket "media" (headshots/<key>.webp, logos/<file>).
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... node scripts/supabase/upload-media.mjs [headshots|logos|all]
 *
 * Reads VITE_SUPABASE_URL from .env.local. Use the service-role key from the
 * dashboard (never commit it), either in the environment or in .env.local. Without it the script falls back to the anon key,
 * which only works while a temporary insert policy on storage.objects exists.
 * A file is uploaded when the bucket does not have it, or has a copy of a different
 * size (a headshot rebuilt from another source). Unchanged files are skipped, so the
 * script is cheap to run on a schedule. --replace overwrites everything regardless.
 */
import { createClient } from '@supabase/supabase-js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
// .env.local is optional: in CI the values come from the environment instead.
const envFile = path.join(ROOT, '.env.local');
const env = Object.fromEntries(
  (fs.existsSync(envFile) ? fs.readFileSync(envFile, 'utf8') : '')
    .split(/\r?\n/)
    .map((l) => l.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2]])
);
const url = process.env.VITE_SUPABASE_URL || env.VITE_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SERVICE_ROLE_KEY || env.VITE_SUPABASE_ANON_KEY;
if (!url || !key) {
  console.error('Missing VITE_SUPABASE_URL or a key.');
  process.exit(1);
}
const supabase = createClient(url, key, { auth: { persistSession: false } });
const BUCKET = 'media';
const replace = process.argv.includes('--replace');
const CONTENT_TYPES = { '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml' };

async function listExisting(prefix) {
  const names = new Map();
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase.storage.from(BUCKET).list(prefix, { limit: 1000, offset });
    if (error) throw error;
    data.forEach((o) => names.set(o.name, o.metadata?.size ?? null));
    if (data.length < 1000) break;
  }
  return names;
}

async function uploadDir(localDir, prefix) {
  const dir = path.join(ROOT, localDir);
  if (!fs.existsSync(dir)) return console.log(`skip ${prefix}: ${localDir} missing`);
  const existing = await listExisting(prefix);
  const changed = (f) => existing.get(f) !== fs.statSync(path.join(dir, f)).size;
  const files = fs
    .readdirSync(dir)
    .filter((f) => CONTENT_TYPES[path.extname(f)] && (replace || !existing.has(f) || changed(f)));
  let done = 0;
  let failed = 0;
  let cursor = 0;
  async function worker() {
    while (cursor < files.length) {
      const file = files[cursor++];
      const { error } = await supabase.storage
        .from(BUCKET)
        .upload(`${prefix}/${file}`, fs.readFileSync(path.join(dir, file)), {
          contentType: CONTENT_TYPES[path.extname(file)],
          cacheControl: '604800',
          upsert: true,
        });
      if (error) {
        failed += 1;
        if (failed <= 5) console.error(`${file}: ${error.message}`);
      } else done += 1;
      if ((done + failed) % 200 === 0) console.log(`${prefix}: ${done + failed}/${files.length}`);
    }
  }
  await Promise.all(Array.from({ length: 8 }, worker));
  console.log(`${prefix}: uploaded ${done}, failed ${failed}, unchanged ${fs.readdirSync(dir).length - files.length}`);
  if (failed > 0) process.exitCode = 1;
}

const which = process.argv.slice(2).find((a) => !a.startsWith('--')) || 'all';
if (which === 'all' || which === 'headshots') await uploadDir('public/headshots', 'headshots');
if (which === 'all' || which === 'logos') await uploadDir('public/logos', 'logos');
