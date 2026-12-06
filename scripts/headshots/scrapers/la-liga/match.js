const fs=require('fs');
const players=require('../players-la-liga.json');
const lineups=require('./raw/lineups.json');
const TEAM={'Málaga':'malaga-cf','Barcelona':'fc-barcelona','Celta Vigo':'rc-celta','Getafe':'getafe-cf','Elche':'elche-c-f','Racing Sant':'r-racing-club','Sevilla':'sevilla-fc','Villarreal':'villarreal-cf','Rayo Vallecano':'rayo-vallecano','Alavés':'d-alaves','Real Madrid':'real-madrid','Dep. A Coruña':'rc-deportivo','Levante':'levante-ud','Atlético Madrid':'atletico-de-madrid','Athletic Club':'athletic-club','Real Betis':'real-betis','Real Sociedad':'real-sociedad','Osasuna':'c-a-osasuna','Espanyol':'rcd-espanyol','Valencia':'valencia-cf'};
const norm=s=>(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/ø/g,'o').replace(/ß/g,'ss').replace(/ł/g,'l').replace(/đ/g,'d').replace(/ı/g,'i').toLowerCase().replace(/[^a-z0-9 ]+/g,' ').replace(/\s+/g,' ').trim();
const toks=s=>norm(s).split(' ').filter(Boolean);
// build person index: key = pid (from photo) or team+name
const persons={};
for(const [slug,m] of Object.entries(lineups)){ if(!m.players) continue;
  for(const p of m.players){
    const ph=p.photo||''; const mm=ph.match(/\/t(\d+)\/p(\d+)\//);
    const pid=mm?mm[2]:null, tid=mm?mm[1]:(ph.match(/\/t(\d+)\//)||[])[1];
    const id=pid?('p'+pid):('n:'+p.team+':'+p.person.name);
    const e=persons[id]||(persons[id]={id,pid,tids:new Set(),teams:new Set(),person:p.person,count:0,lastDate:''});
    e.teams.add(p.team); if(tid){ e.tids.add(tid); (e.tidByTeam=e.tidByTeam||{})[p.team]=tid; } e.count++;
    if(m.date>e.lastDate){e.lastDate=m.date;e.lastTeam=p.team;e.lastTid=tid;}
  }}
const plist=Object.values(persons);
console.error('persons',plist.length,'with pid',plist.filter(p=>p.pid).length);
function score(fb,pe){
  const P=pe.person; const forms=[P.name,P.nickname,(P.firstname||'')+' '+(P.lastname||'')].map(norm).filter(Boolean);
  const f=norm(fb);
  if(forms.includes(f)) return 100;
  const ft=toks(fb); const all=new Set([].concat(...forms.map(x=>x.split(' '))));
  const nick=toks(P.nickname), last=toks(P.lastname), first=toks(P.firstname);
  // all fbref tokens appear in person tokens
  if(ft.length>=2 && ft.every(t=>all.has(t))) return 90;
  // nickname fully contained in fbref tokens (e.g. nickname 'Pedri' vs fbref 'Pedri'; 'Vini Jr.')
  if(nick.length && nick.every(t=>ft.includes(t)) && nick.join('').length>=4) return nick.length>=2?85:70;
  // fbref single-token name equal to nickname token / lastname
  if(ft.length===1 && (nick.includes(ft[0])||first.includes(ft[0])||last.includes(ft[0]))) return 60;
  // surname overlap + first initial
  const lastHit=last.filter(t=>t.length>2&&ft.includes(t)).length;
  if(lastHit && first.length && ft[0] && first[0][0]===ft[0][0]) return 65+lastHit;
  if(lastHit) return 40+lastHit;
  const any=ft.filter(t=>t.length>2&&all.has(t)).length;
  return any?20+any:0;
}
const manifest={},missing=[],review=[];
const overrides=fs.existsSync('overrides.json')?require('./overrides.json'):{};
for(const pl of players){
  const team=TEAM[pl.squad];
  let cands, scope='squad';
  if(overrides[pl.key]!==undefined){ const o=overrides[pl.key]; if(o===null){missing.push(pl.key);continue;} const pe=persons[o]; cands=[{pe,s:999}]; }
  else{
  cands=plist.filter(p=>p.teams.has(team)).map(pe=>({pe,s:score(pl.name,pe)})).filter(x=>x.s>0).sort((a,b)=>b.s-a.s);
  if(!cands.length||cands[0].s<60){ const lg=plist.map(pe=>({pe,s:score(pl.name,pe)})).filter(x=>x.s>=85).sort((a,b)=>b.s-a.s); if(lg.length){cands=lg;scope='league';} }
  }
  const best=cands[0], second=cands[1];
  const ok=best && best.s>=60 && (!second||second.s<best.s) && (scope==='squad'||best.s>=85) && (scope==='squad' || !second || second.s<85);
  const info={key:pl.key,name:pl.name,squad:pl.squad,born:pl.born,scope,best:best&&{s:best.s,name:best.pe.person.name,nick:best.pe.person.nickname,id:best.pe.id,teams:[...best.pe.teams]},second:second&&{s:second.s,name:second.pe.person.name,nick:second.pe.person.nickname}};
  if(ok && best.pe.pid){ const pe=best.pe; const tid=(pe.tidByTeam&&pe.tidByTeam[team])||pe.lastTid; 
    manifest[pl.key]={pid:pe.pid,tid,matchedName:pe.person.name+(pe.person.nickname&&norm(pe.person.nickname)!==norm(pe.person.name)?` (${pe.person.nickname})`:''),score:best.s,scope,lastTeam:pe.lastTeam};
    if(best.s<85||scope==='league') review.push(info);
  } else { missing.push(pl.key); review.push({...info,unmatched:true,reason:best&&!best.pe.pid?'no photo id (default)':'no confident match'}); }
}
fs.writeFileSync('match-candidates.json',JSON.stringify(manifest,null,1));
fs.writeFileSync('match-review.json',JSON.stringify(review,null,1));
fs.writeFileSync('match-missing.json',JSON.stringify(missing,null,1));
console.log('matched',Object.keys(manifest).length,'missing',missing.length,'review',review.length);
