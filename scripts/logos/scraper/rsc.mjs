// node rsc.mjs in.html out.txt -> concatenate decoded Next.js RSC chunks
import fs from 'fs';
const raw = fs.readFileSync(process.argv[2], 'utf8');
const re = /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g;
let m, s = '';
while ((m = re.exec(raw))) { try { s += JSON.parse(m[1]); } catch (e) { } }
fs.writeFileSync(process.argv[3], s);
console.log(s.length);
