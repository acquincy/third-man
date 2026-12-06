const fs=require('fs');
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const cand=require('./match-candidates.json');
const out={},fail=[];
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function variants(pid,tid){const b=`https://assets.laliga.com/squad/2026/t${tid}/p${pid}`;return [
 `${b}/512x556/p${pid}_t${tid}_2026_1_001_000.png`,`${b}/512x556/p${pid}_t${tid}_2026_0_001_000.png`,
 `${b}/512x512/p${pid}_t${tid}_2026_1_003_000.png`,`${b}/512x512/p${pid}_t${tid}_2026_0_003_000.png`];}
async function head(u){const r=await fetch(u,{method:'HEAD',headers:{'User-Agent':UA}});return {s:r.status,ct:r.headers.get('content-type')};}
(async()=>{
 const Q=Object.entries(cand);
 async function w(){while(Q.length){const [k,v]=Q.shift();let got=null;
   const tids=[v.tid]; for(const u of tids.flatMap(t=>variants(v.pid,t))){const h=await head(u);if(h.s===200&&/^image\//.test(h.ct||'')){got=u;break;}await sleep(100);}
   if(got) out[k]={url:got,source:'league',matchedName:v.matchedName}; else fail.push(k);
   await sleep(150);}}
 await Promise.all([w(),w(),w(),w()]);
 fs.writeFileSync('resolved-league.json',JSON.stringify(out,null,1));
 console.log('ok',Object.keys(out).length,'fail',fail.length,fail.join(' '));
 const kinds={};for(const v of Object.values(out)){const k=v.url.match(/_(\d)_(00\d)_/).slice(1).join('_');kinds[k]=(kinds[k]||0)+1;}console.log(kinds);
})();
