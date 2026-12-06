const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{for(const s of process.argv.slice(2)){const r=await fetch('https://www.laliga.com/jugador/'+s,{headers:{'User-Agent':UA}});const h=await r.text();const m=h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);let p=m&&JSON.parse(m[1]).props.pageProps.player;
if(!p){console.log(s,r.status,'no player');continue;}
console.log(s,'|',p.name,'|',p.nickname,'|',(p.date_of_birth||'').slice(0,10),'|',(p.squads||[]).map(q=>q.team.slug+' '+JSON.stringify(q.photos&&q.photos['001']&&q.photos['001'][Object.keys(q.photos['001']).find(k=>k.startsWith('512'))])).join(' ; '));await new Promise(r=>setTimeout(r,800));}})();
