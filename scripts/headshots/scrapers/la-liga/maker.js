// extract {name,nickname,image} player objects from LLT "maker" Next.js pages
const fs=require('fs');const h=fs.readFileSync(process.argv[2],'utf8');
const m=h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);const d=JSON.parse(m[1]);const out={};
(function walk(o){if(o&&typeof o==='object'){if(typeof o.name==='string'&&o.image&&o.image.url&&o.slug&&o.position)out[o.slug]={name:o.name,nickname:o.nickname,url:o.image.url,w:o.image.width,h:o.image.height};for(const v of Object.values(o))walk(v);}})(d);
const re=process.argv[3]?new RegExp(process.argv[3],'i'):null;
for(const [s,v] of Object.entries(out)) if(!re||re.test(v.name+' '+v.nickname)) console.log(s,'|',v.name,'|',v.nickname,'|',v.w+'x'+v.h,'|',v.url);
