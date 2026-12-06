const fs=require('fs');
const players=JSON.parse(fs.readFileSync('../players-premier-league.json'));
const pl=JSON.parse(fs.readFileSync('raw/pl-squads.json'));
const extra=fs.existsSync('raw/pl-extra.json')?JSON.parse(fs.readFileSync('raw/pl-extra.json')):[];
const overrides=fs.existsSync('overrides.json')?JSON.parse(fs.readFileSync('overrides.json')):{};
const squadMap={'Brighton':'Brighton and Hove Albion','Manchester Utd':'Manchester United','Newcastle':'Newcastle United','Nottingham':'Nottingham Forest','Tottenham':'Tottenham Hotspur'};
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/gi,'o').replace(/ß/g,'ss').replace(/æ/gi,'ae').replace(/[łŁ]/g,'l').replace(/[đĐ]/g,'d').replace(/ı/g,'i').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const toks=s=>norm(s).split(' ').filter(Boolean);
const all=[...pl,...extra];
const cands=all.map(p=>{const names=new Set([p.name.display,`${p.name.first||''} ${p.name.last||''}`]);
 const t=new Set();for(const n of names)toks(n).forEach(x=>t.add(x));
 return {p,id:String(p.id),team:p.teamName,by:(p.dates&&p.dates.birth||'').slice(0,4),names:[...names].map(norm),tok:t,last:norm(p.name.last||'')}});
function score(fb,c){const n=norm(fb.name),ft=toks(fb.name);
 if(c.names.includes(n))return 100;
 // all PL display tokens in fbref tokens or vice versa
 const dt=toks(c.p.name.display);const fset=new Set(ft);
 const plInFb=dt.every(x=>fset.has(x)), fbInPl=ft.every(x=>c.tok.has(x));
 if(plInFb&&dt.length>=1&&(dt.length>=2||ft.length>=1))return dt.length>=2?90:75;
 if(fbInPl)return 85;
 // compact (no spaces) compare
 const cn=n.replace(/ /g,'');if(c.names.some(x=>x.replace(/ /g,'')===cn))return 95;
 // last name equal + first initial
 const fl=ft[ft.length-1];const overlap=ft.filter(x=>c.tok.has(x)&&x.length>2).length;
 if(c.last&&ft.includes(c.last.split(' ').pop())&&ft[0][0]===(toks(c.p.name.display)[0]||'')[0])return 70;
 if(overlap>=1)return 40+overlap*5;
 return 0}
const manifest={},missing=[],review=[];
for(const fb of players){
 if(overrides[fb.key]!==undefined){const o=overrides[fb.key];if(o===null){missing.push(fb.key);continue}
  manifest[fb.key]=o;continue}
 const team=squadMap[fb.squad]||fb.squad;let best=[];
 for(const c of cands){let s=score(fb,c);if(!s)continue;const sameTeam=c.team===team;const yr=c.by===fb.born;
  if(c.by&&fb.born&&!yr)s-=40; else if(yr)s+=5; if(sameTeam)s+=10; best.push({s,c,sameTeam,yr})}
 best.sort((a,b)=>b.s-a.s);
 // dedupe same id
 const seen=new Set();best=best.filter(b=>!seen.has(b.c.id)&&seen.add(b.c.id));
 const top=best[0],second=best[1];
 const ok=top&&top.s>=80&&top.yr&&(!second||top.s-second.s>=15);
 if(ok){manifest[fb.key]={id:top.c.id,url:`https://resources.premierleague.com/premierleague25/photos/players/500x500/${top.c.id}.png`,source:'league',matchedName:top.c.p.name.display,matchedTeam:top.c.team,score:top.s,sameTeam:top.sameTeam};
  if(!top.sameTeam||top.s<100)review.push(`${fb.key} | ${fb.name} (${fb.born},${fb.squad}) -> ${top.c.p.name.display} (${top.c.by},${top.c.team}) s=${top.s}`);}
 else {missing.push(fb.key);review.push(`MISS ${fb.key} | ${fb.name} (${fb.born},${fb.squad}) :: `+best.slice(0,3).map(b=>`${b.c.p.name.display}(${b.c.by},${b.c.team})=${b.s}`).join('; '))}
}
// duplicate id check
const byId={};for(const[k,v]of Object.entries(manifest)){if(v.id){(byId[v.id]=byId[v.id]||[]).push(k)}}
for(const[id,ks]of Object.entries(byId))if(ks.length>1)review.push(`DUPID ${id}: ${ks.join(', ')}`);
fs.writeFileSync('match-manifest.json',JSON.stringify(manifest,null,1));fs.writeFileSync('match-missing.json',JSON.stringify(missing,null,1));
fs.writeFileSync('review.txt',review.join('\n'));
console.log('matched',Object.keys(manifest).length,'missing',missing.length);
