const fs=require('fs');const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const B='https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v1/competitions/8/seasons/2026/players';
const H={'User-Agent':UA,Origin:'https://www.premierleague.com',Referer:'https://www.premierleague.com/'};
(async()=>{let next=null,all=[];do{const u=B+'?_limit=100'+(next?'&_next='+next:'');const j=await(await fetch(u,{headers:H})).json();all.push(...j.data);next=j.pagination._next;console.log(all.length);await new Promise(r=>setTimeout(r,300))}while(next);
fs.writeFileSync('raw/pl-season-players.json',JSON.stringify(all,null,1));
const q=['Beto','Drameh','Millar','Moore','Sánchez','Tuterov','Woltemade','Betuncal','Sanchez'];
for(const p of all){const s=JSON.stringify(p.name);if(q.some(x=>s.includes(x)))console.log(JSON.stringify(p))}})();
