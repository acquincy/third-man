const fs=require('fs');const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const m=JSON.parse(fs.readFileSync('match-manifest.json'));const ids=[...new Set(Object.values(m).map(v=>v.id))];
const sizes=['500x500','110x140'];const res={};let i=0;
async function worker(){while(i<ids.length){const id=ids[i++];res[id]={};for(const s of sizes){const u=`https://resources.premierleague.com/premierleague25/photos/players/${s}/${id}.png`;
 try{const r=await fetch(u,{method:'HEAD',headers:{'User-Agent':UA}});res[id][s]={st:r.status,ct:r.headers.get('content-type'),len:+r.headers.get('content-length'),lm:r.headers.get('last-modified')}}catch(e){res[id][s]={err:String(e)}}}
 await new Promise(r=>setTimeout(r,100))}}
(async()=>{await Promise.all([worker(),worker(),worker(),worker()]);fs.writeFileSync('raw/image-check.json',JSON.stringify(res,null,1));
const bad=Object.entries(res).filter(([id,v])=>sizes.some(s=>v[s].st!==200));console.log('ids',ids.length,'bad',bad.length);bad.forEach(b=>console.log(JSON.stringify(b)));
const lm={};for(const v of Object.values(res)){const d=(v['500x500'].lm||'').slice(5,16);lm[d]=(lm[d]||0)+1}console.log(lm)})();
