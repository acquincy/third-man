// For season-registered players not in current squad lists, fetch details (birth date) for the ids given on argv
const fs=require('fs');const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const H={'User-Agent':UA,Origin:'https://www.premierleague.com',Referer:'https://www.premierleague.com/'};
const season=JSON.parse(fs.readFileSync('raw/pl-season-players.json'));
const out=fs.existsSync('raw/pl-extra.json')?JSON.parse(fs.readFileSync('raw/pl-extra.json')):[];
(async()=>{for(const id of process.argv.slice(2)){if(out.some(x=>x.id===id))continue;const s=season.find(x=>x.id.playerId===id);
 const j=await(await fetch(`https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v2/players/${id}`,{headers:H})).json();
 const latest=j[j.length-1];const birth=(j.find(x=>x.dates&&x.dates.birth)||{}).dates?.birth;
 const n=s?s.name:{};const rec={id,teamName:s?s.currentTeam.name:latest.team?.name,name:{display:n.knownName||`${n.firstName} ${n.lastName}`,first:n.firstName,last:n.lastName},dates:{birth},extra:true,latestName:latest.name};
 out.push(rec);console.log(JSON.stringify(rec));await new Promise(r=>setTimeout(r,300))}
 fs.writeFileSync('raw/pl-extra.json',JSON.stringify(out,null,1))})();
