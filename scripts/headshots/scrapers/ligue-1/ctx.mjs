// usage: node ctx.mjs <file> <regex> [radius] [max]  -- print image URLs near each match
import fs from 'node:fs';
const [, , file, pat, rad = '600', max = '5'] = process.argv;
const s = fs.readFileSync(file, 'utf8');
const re = new RegExp(pat, 'gi');
let m, n = 0;
while ((m = re.exec(s)) && n < +max) {
  const chunk = s.slice(Math.max(0, m.index - +rad), m.index + +rad);
  const imgs = [...new Set(chunk.match(/https?:[^"'\s()]+?\.(png|webp|jpe?g)(\?[^"'\s()]*)?/gi) || [])];
  console.log(`@${m.index} "${m[0]}" ::`, imgs.join(' | ') || chunk.replace(/\s+/g, ' ').slice(+rad - 150, +rad + 150));
  n++;
}
if (!n) console.log('no match');
