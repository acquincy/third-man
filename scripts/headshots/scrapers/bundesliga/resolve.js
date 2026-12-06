// Pick matches, verify birth year for non-exact matches via player pages, HEAD-check PORTRAIT urls.
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');const RAW=path.join(ROOT,'raw-bundesliga');
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const cands=JSON.parse(fs.readFileSync(path.join(RAW,'match-candidates.json'),'utf8'));
const league=JSON.parse(fs.readFileSync(path.join(RAW,'league-players.json'),'utf8'));
const byId=Object.fromEntries(league.map(p=>[p.id,p]));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
fs.mkdirSync(path.join(RAW,'players'),{recursive:true});
async function playerInfo(p){
  const f=path.join(RAW,'players',p.id+'.json');
  if(fs.existsSync(f))return JSON.parse(fs.readFileSync(f,'utf8'));
  const r=await fetch('https://www.bundesliga.com/en/player/'+p.name.slugifiedShort,{headers:{'User-Agent':UA}});
  const h=await r.text();await sleep(500);
  const m=h.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
  let info={status:r.status};
  if(m){const j=JSON.parse(m[1]);for(const v of Object.values(j)){if(v&&v.b&&v.b.id===p.id&&v.b.birth){info={status:r.status,birth:v.b.birth.date,images:v.b.playerImages,club:v.b.club};break;}}}
  fs.writeFileSync(f,JSON.stringify(info));return info;
}
async function head(url){
  const r=await fetch(url,{method:'HEAD',headers:{'User-Agent':UA}});
  return {status:r.status,type:r.headers.get('content-type'),len:+r.headers.get('content-length')};
}
async function pool(items,n,fn){let i=0;const out=[];await Promise.all(Array.from({length:n},async()=>{while(i<items.length){const k=i++;out[k]=await fn(items[k]);await sleep(150);}}));return out;}
(async()=>{
  const picks={};const rejected=[];
  for(const [key,r] of Object.entries(cands)){
    let c=null,mode=null;
    if((r.bucket==='strong'||r.bucket==='weak')&&r.inSquad[0]){c=r.inSquad[0];mode=c.why==='exact'?'exact':'verify';}
    else if(r.bucket==='cross'&&r.cross.length===1){c=r.cross[0];mode='verify';}
    if(c)picks[key]={key,pl:r.pl,p:byId[c.id],why:c.why,mode};
  }
  // duplicate assignment check
  const used={};for(const v of Object.values(picks)){(used[v.p.id]=used[v.p.id]||[]).push(v.key)}
  for(const [id,ks] of Object.entries(used))if(ks.length>1){console.log('DUP',id,ks);ks.forEach(k=>{picks[k].mode='verify'})}
  // birth verification
  const toVerify=Object.values(picks).filter(v=>v.mode==='verify');
  console.log('verifying',toVerify.length);
  await pool(toVerify,3,async v=>{const info=await playerInfo(v.p);v.birth=info.birth;
    const ok=info.birth&&info.birth.slice(0,4)===String(v.pl.born);
    console.log(ok?'OK ':'BAD',v.pl.name,'->',v.p.name.alias||v.p.name.full,v.p.squad,info.birth,'vs',v.pl.born);
    if(!ok){rejected.push({key:v.key,name:v.pl.name,cand:v.p.name.full,birth:info.birth,born:v.pl.born});delete picks[v.key];}});
  // portrait urls
  const list=Object.values(picks);
  list.forEach(v=>{v.url=v.p.images.FACE_CIRCLE.replace(/-circle\.png$/,'.png');});
  await pool(list,4,async v=>{v.head=await head(v.url);});
  const bad=list.filter(v=>v.head.status!==200||!/^image\//.test(v.head.type||''));
  console.log('portrait non-200:',bad.length);bad.forEach(v=>console.log(' ',v.pl.name,v.url,JSON.stringify(v.head)));
  const lens=list.filter(v=>v.head.status===200).map(v=>v.head.len).sort((a,b)=>a-b);
  console.log('len min/median/max',lens[0],lens[lens.length>>1],lens[lens.length-1]);
  fs.writeFileSync(path.join(RAW,'resolved-league.json'),JSON.stringify({picks:list.map(v=>({key:v.key,id:v.p.id,matchedName:v.p.name.alias||v.p.name.full,full:v.p.name.full,squad:v.p.squad,fbSquad:v.pl.squad,why:v.why,mode:v.mode,birth:v.birth,url:v.url,head:v.head})),rejected},null,1));
})();
