// Match FBref players to bundesliga.com squad players.
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const inp=JSON.parse(fs.readFileSync(path.join(ROOT,'players-bundesliga.json'),'utf8'));
const league=JSON.parse(fs.readFileSync(path.join(ROOT,'raw-bundesliga','league-players.json'),'utf8'));
const strip=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function forms(s){
  if(!s)return [];
  s=s.toLowerCase().replace(/ø/g,'o').replace(/æ/g,'ae').replace(/ł/g,'l').replace(/đ/g,'d').replace(/ı/g,'i');
  const a=strip(s.replace(/ß/g,'ss')).replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  const b=strip(s.replace(/ß/g,'ss').replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue')).replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim();
  return [...new Set([a,b])];
}
const toks=s=>s.split(' ').filter(Boolean);
function candNames(p){
  const n=p.name;const out=[];
  for(const x of [n.alias,n.full,n.shortName,(n.first||'')+' '+(n.last||''),n.slugifiedShort&&n.slugifiedShort.replace(/-/g,' '),n.slugifiedFull&&n.slugifiedFull.replace(/-/g,' ')]) out.push(...forms(x));
  return [...new Set(out.filter(Boolean))];
}
function score(inName,p){
  const inF=forms(inName);const cn=candNames(p);
  if(inF.some(f=>cn.includes(f)))return {s:100,why:'exact'};
  // East-Asian family-name-first ordering / joined given names (e.g. Kim Min-jae vs Minjae Kim)
  const cnJoined=cn.map(c=>c.replace(/ /g,''));
  for(const f of inF){const t=toks(f);if(t.length>=2){const rot=t.slice(1).concat(t[0]).join('');if(cnJoined.includes(rot)||cnJoined.includes(t.join('')))return {s:95,why:'reordered'};}}
  // token logic
  let best={s:0,why:''};
  const lastForms=forms(p.name.last||'');const allTok=new Set(cn.flatMap(toks));
  for(const f of inF){
    const t=toks(f);
    // all input tokens contained in candidate tokens
    if(t.length>=2&&t.every(x=>allTok.has(x))) best=best.s<95?{s:95,why:'alltokens'}:best;
    // candidate alias/known-as tokens all contained in input
    for(const c of cn){const ct=toks(c);if(ct.length>=2&&ct.every(x=>t.includes(x)))best=best.s<92?{s:92,why:'cand-tokens-in-input'}:best;}
    // input is a single token name (mononym) equal to alias
    if(t.length===1&&cn.includes(t[0]))best=best.s<90?{s:90,why:'mononym'}:best;
    // last name match + first initial
    const lastIn=t[t.length-1];
    if(lastForms.some(l=>toks(l).includes(lastIn)||l.replace(/ /g,'')===t.slice(1).join(''))){
      const firstToks=cn.flatMap(toks);
      if(firstToks.includes(t[0]))best=best.s<85?{s:85,why:'first+last'}:best;
      else if(firstToks.some(x=>x[0]===t[0][0]))best=best.s<70?{s:70,why:'last+initial'}:best;
      else best=best.s<55?{s:55,why:'last-only'}:best;
    } else if(t.length>=2 && t.slice(1).some(x=>x.length>3&&allTok.has(x))){
      best=best.s<50?{s:50,why:'surname-token'}:best;
    }
  }
  return best;
}
const res={};
for(const pl of inp){
  const inSquad=league.filter(p=>p.squad===pl.squad).map(p=>({p,...score(pl.name,p)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s);
  const cross=league.filter(p=>p.squad!==pl.squad).map(p=>({p,...score(pl.name,p)})).filter(x=>x.s>=85).sort((a,b)=>b.s-a.s);
  res[pl.key]={pl,inSquad:inSquad.slice(0,4).map(x=>({id:x.p.id,name:x.p.name.alias||x.p.name.full,full:x.p.name.full,squad:x.p.squad,s:x.s,why:x.why})),cross:cross.slice(0,3).map(x=>({id:x.p.id,name:x.p.name.alias||x.p.name.full,full:x.p.name.full,squad:x.p.squad,s:x.s,why:x.why}))};
}
fs.writeFileSync(path.join(ROOT,'raw-bundesliga','match-candidates.json'),JSON.stringify(res,null,1));
// summary
const buckets={};
for(const [k,r] of Object.entries(res)){
  const top=r.inSquad[0];const second=r.inSquad[1];
  let b;
  if(top&&top.s>=85&&!(second&&second.s>=top.s))b='strong';
  else if(top&&top.s>=50)b='weak';
  else if(r.cross.length)b='cross';
  else b='none';
  if(top&&second&&second.s===top.s)b='tie';
  r.bucket=b;buckets[b]=(buckets[b]||0)+1;
}
console.log(buckets);
for(const [k,r] of Object.entries(res)) if(r.bucket!=='strong'||(r.inSquad[0]&&r.inSquad[0].why!=='exact'))
  console.log(r.bucket.padEnd(6),r.pl.name.padEnd(28),r.pl.squad.padEnd(14),r.pl.born,'|',r.inSquad.slice(0,2).map(x=>`${x.name} [${x.full}] ${x.s} ${x.why}`).join(' || '),'| X:',r.cross.map(x=>x.name+'@'+x.squad+' '+x.s).join(', '));
fs.writeFileSync(path.join(ROOT,'raw-bundesliga','match-candidates.json'),JSON.stringify(res,null,1));
