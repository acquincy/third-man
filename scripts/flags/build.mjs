/**
 * Copies the nation flags the app uses from flag-icons (MIT) into public/flags, so they ship with
 * the site and can be drawn on the share canvas. The list of codes is the table in
 * src/lib/flags.ts. Run after adding a code there: `node scripts/flags/build.mjs`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const table = fs.readFileSync(path.join(root, 'src/lib/flags.ts'), 'utf8');
const body = table.slice(table.indexOf('FIFA_TO_FLAG'), table.indexOf('};'));
const codes = [...new Set([...body.matchAll(/[A-Z]{3}: '([a-z-]+)'/g)].map((m) => m[1]))].sort();

const srcDir = path.join(root, 'node_modules/flag-icons/flags/4x3');
const outDir = path.join(root, 'public/flags');
fs.mkdirSync(outDir, { recursive: true });

const missing = [];
for (const code of codes) {
  const src = path.join(srcDir, `${code}.svg`);
  if (!fs.existsSync(src)) {
    missing.push(code);
    continue;
  }
  fs.copyFileSync(src, path.join(outDir, `${code}.svg`));
}
fs.copyFileSync(path.join(root, 'node_modules/flag-icons/LICENSE'), path.join(outDir, 'LICENSE'));

console.log(`Copied ${codes.length - missing.length} flags to public/flags.`);
if (missing.length) {
  console.error(`No flag-icons file for: ${missing.join(', ')}`);
  process.exitCode = 1;
}
