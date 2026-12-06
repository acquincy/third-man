// decode React Router turbo-stream payload embedded in HTML, print objects whose string values match regex
const h = require('fs').readFileSync(process.argv[2], 'utf8');
const start = h.indexOf('streamController.enqueue(');
let i = start + 'streamController.enqueue('.length;
// read a JS string literal starting at i
let j = i + 1; while (j < h.length) { if (h[j] === '\\') { j += 2; continue; } if (h[j] === '"') break; j++; }
const s = JSON.parse(h.slice(i, j + 1));
const lines = s.split('\n').filter(Boolean); const arr = JSON.parse(lines[0]);
const memo = new Map();
function dec(i) {
  if (typeof i !== 'number') return i; if (i < 0) return null; if (memo.has(i)) return memo.get(i); const v = arr[i];
  if (Array.isArray(v)) { const out = []; memo.set(i, out); for (const x of v) out.push(dec(x)); return out; }
  if (v && typeof v === 'object') { const out = {}; memo.set(i, out); for (const [k, val] of Object.entries(v)) { const key = arr[+k.slice(1)]; out[key] = dec(val); } return out; }
  memo.set(i, v); return v;
}
const root = dec(0);
const re = new RegExp(process.argv[3] || '.', 'i'); const seen = new Set();
const lim = +process.argv[4] || 1500;
(function walk(o, d) {
  if (!o || typeof o !== 'object' || seen.has(o) || d > 60) return; seen.add(o);
  if (!Array.isArray(o)) {
    const strs = Object.values(o).filter(v => typeof v === 'string');
    if (strs.some(v => re.test(v)) && Object.keys(o).length > 3) {
      const seen2 = new WeakSet();
      console.log(JSON.stringify(o, (k, v) => { if (v && typeof v === 'object') { if (seen2.has(v)) return '[circ]'; seen2.add(v); } return v; }).slice(0, lim), '\n');
    }
  }
  for (const v of Object.values(o)) walk(v, d + 1);
})(root, 0);
