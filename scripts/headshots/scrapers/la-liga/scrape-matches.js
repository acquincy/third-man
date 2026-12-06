// Fetch LaLiga match pages (public SSR HTML) and extract lineups from __NEXT_DATA__.
const fs=require('fs');
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const urls=fs.readFileSync('raw/played.txt','utf8').split('\n').filter(Boolean).map(u=>'https://'+u);
const outFile='raw/lineups.json';
const out=fs.existsSync(outFile)?JSON.parse(fs.readFileSync(outFile,'utf8')):{};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function one(u){
  const slug=u.split('/').pop();
  if(out[slug]) return;
  const r=await fetch(u,{headers:{'User-Agent':UA,'Accept-Language':'es-ES,es;q=0.9','Accept':'text/html'}});
  if(r.status!==200){console.log('HTTP',r.status,slug);out[slug]={error:r.status};return;}
  const h=await r.text();
  const m=h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
  if(!m){console.log('no next data',slug);return;}
  const pp=JSON.parse(m[1]).props.pageProps;
  const mt=pp.match||{};
  const rec={status:mt.status,date:mt.date,home:mt.home_team&&mt.home_team.slug,away:mt.away_team&&mt.away_team.slug,players:[]};
  const L=pp.data&&pp.data.lineups;
  if(L){for(const side of ['home','away']){const s=L[side];if(!s)continue;for(const k of ['starts','subs']){for(const p of (s[k]||[])){
    const ph=p.photos&&p.photos['003']&&Object.values(p.photos['003'])[0];
    rec.players.push({team:rec[side],status:p.status,shirt:p.shirt_number,person:p.person,photo:ph||null});
  }}}}
  out[slug]=rec;
}
(async()=>{
  const Q=[...urls];let n=0;
  async function worker(){while(Q.length){const u=Q.shift();try{await one(u);}catch(e){console.log('ERR',u,e.message);}n++;if(n%10==0){console.log(n);fs.writeFileSync(outFile,JSON.stringify(out));}await sleep(800);}}
  await Promise.all([worker(),worker(),worker()]);
  fs.writeFileSync(outFile,JSON.stringify(out));
  console.log('done',Object.keys(out).length);
})();
