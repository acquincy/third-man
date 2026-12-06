// usage: node card.mjs file startRegex [len]  -> prints image urls and text in block after match
import fs from 'node:fs';
const [, , f, pat, len = '2500'] = process.argv;
const s = fs.readFileSync(f, 'utf8');
const re = new RegExp(pat, 'gi'); let m; let n = 0;
while ((m = re.exec(s)) && n++ < 4) {
  const b = s.slice(m.index, m.index + +len);
  const imgs = [...new Set(b.match(/(https?:)?[^"'\s()=,]+?\.(png|webp|jpe?g)(\?[^"'\s()]*)?/gi) || [])];
  const txt = b.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, 200);
  console.log(`@${m.index} ${m[0]}\n  imgs: ${imgs.join(' | ')}\n  text: ${txt}`);
}
