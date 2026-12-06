// node ctx.js file pattern [before] [after] -> print image URLs near each match
const h=require('fs').readFileSync(process.argv[2],'utf8');const re=new RegExp(process.argv[3],'gi');const B=+process.argv[4]||800,A=+process.argv[5]||800;let m;const seen=new Set();
while(m=re.exec(h)){const s=h.slice(Math.max(0,m.index-B),m.index+A);const imgs=[...s.matchAll(/(?:https?:)?[^"'\s()]*?\.(?:png|webp|jpe?g)(?:\?[^"'\s)]*)?/gi)].map(x=>x[0]);const k=imgs.join(',');if(seen.has(k))continue;seen.add(k);console.log('['+m[0]+']',imgs.slice(0,8).join('  '));}
