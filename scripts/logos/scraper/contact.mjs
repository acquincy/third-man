// Build contact-<league>.html (and contact-all.html) from manifest.json; render to PNG with headless Edge.
// Run from scratchpad/logos: node scripts/contact.mjs
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
const m = JSON.parse(fs.readFileSync('manifest.json', 'utf8'));
const edge = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const leagues = [...new Set(Object.values(m).map(v => v.league))];
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
function page(entries, cols) {
  const cells = entries.map(([n, v]) => `<div class="c"><div class="i"><img src="files/${encodeURI(v.file)}"></div><div class="t">${esc(n)}<br><small>${v.format} ${v.width}x${v.height}</small></div></div>`).join('');
  return `<!DOCTYPE html><meta charset="utf-8"><style>body{margin:0;font:12px/1.2 Segoe UI,sans-serif;background:#fff}
.g{display:grid;grid-template-columns:repeat(${cols},180px)}.c{border:1px solid #ddd;padding:6px;text-align:center}
.i{height:130px;display:flex;align-items:center;justify-content:center;background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 0 0/16px 16px}
.i img{max-width:120px;max-height:120px}.t{margin-top:4px;height:30px}small{color:#777}</style><div class="g">${cells}</div>`;
}
const cols = 6;
for (const lg of leagues) {
  const entries = Object.entries(m).filter(([, v]) => v.league === lg);
  const html = `contact-${lg}.html`; fs.writeFileSync(html, page(entries, cols));
  const rows = Math.ceil(entries.length / cols);
  const out = path.resolve(`contact-${lg}.png`);
  execFileSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--screenshot=${out}`, `--window-size=${cols * 180},${rows * 182 + 4}`, 'file:///' + path.resolve(html).replace(/\\/g, '/')], { stdio: 'ignore' });
  console.log(out);
}
