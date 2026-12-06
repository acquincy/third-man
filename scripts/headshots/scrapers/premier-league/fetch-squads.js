const fs=require('fs');const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const B='https://sdp-prem-prod.premier-league-prod.pulselive.com/api';
const H={'User-Agent':UA,Origin:'https://www.premierleague.com',Referer:'https://www.premierleague.com/'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const teams=JSON.parse(fs.readFileSync('raw/teams.json')).data;const out=[];
for(const t of teams){const r=await fetch(`${B}/v2/competitions/8/seasons/2026/teams/${t.id}/squad`,{headers:H});const j=await r.json();
for(const p of j.players)out.push({...p,teamId:t.id,teamName:t.name});console.log(t.name,j.players.length,Object.keys(j).join(','));await sleep(250);}
fs.writeFileSync('raw/pl-squads.json',JSON.stringify(out,null,1));console.log('total',out.length);})();
