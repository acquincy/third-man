// GET a sample of manifest URLs with browser UA (no Referer) and check status/content-type/dimensions.
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const man=JSON.parse(fs.readFileSync(path.join(ROOT,'manifest-bundesliga.json'),'utf8'));
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const keys=Object.keys(man);
const must=['conrad-harder--rb-leipzig','arthur-vermeeren--rb-leipzig','patrice-covic--werder-bremen','chema--stuttgart','muhammed-batuhan-zor--hoffenheim','jykese-fields--hoffenheim','kim-min-jae--bayern-munich','rayan-philippe--hamburger-sv'];
const sample=[...new Set([...must.filter(k=>man[k]),...keys.filter((_,i)=>i%25===0)])];
function dims(buf){ if(buf[0]===0x89)return [buf.readUInt32BE(16),buf.readUInt32BE(20)];
  if(buf[0]===0xff){let i=2;while(i<buf.length){const m=buf[i+1];const l=buf.readUInt16BE(i+2);if(m>=0xc0&&m<=0xc3)return [buf.readUInt16BE(i+7),buf.readUInt16BE(i+5)];i+=2+l;}}return null;}
(async()=>{let ok=0;
  for(const k of sample){const u=man[k].url;const r=await fetch(u,{headers:{'User-Agent':UA}});const b=Buffer.from(await r.arrayBuffer());
    const t=r.headers.get('content-type');const d=dims(b);const good=r.status===200&&/^image\//.test(t);if(good)ok++;
    console.log(good?'OK ':'BAD',r.status,t,d&&d.join('x'),b.length,k);await new Promise(r=>setTimeout(r,250));}
  console.log(`${ok}/${sample.length} ok`);
  // no-UA check
  for(const u of [man[keys[0]].url,man['jykese-fields--hoffenheim'].url]){const r=await fetch(u,{headers:{'User-Agent':'curl/8.0'}});console.log('curl-UA',r.status,u);}
})();
