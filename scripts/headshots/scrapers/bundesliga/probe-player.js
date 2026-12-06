// Fetch bundesliga.com player page by slug; print id, birth, club, images, season clubs.
const fs=require('fs');const path=require('path');
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{for(const slug of process.argv.slice(2)){
  const r=await fetch('https://www.bundesliga.com/en/player/'+slug,{headers:{'User-Agent':UA}});const h=await r.text();
  const m=h.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
  let out={slug,status:r.status};
  if(m){const j=JSON.parse(m[1]);for(const v of Object.values(j)){if(v&&v.b&&v.b.birth&&v.b.names){out={...out,id:v.b.id,name:v.b.names.full,birth:v.b.birth.date,club:v.b.club,images:v.b.playerImages,seasons:Object.fromEntries(Object.entries(v.b.seasons||{}).map(([s,x])=>[s,Object.values(x.competitions||{}).map(c=>c.clubId)]))};break;}}}
  console.log(JSON.stringify(out));await new Promise(r=>setTimeout(r,600));
}})();
