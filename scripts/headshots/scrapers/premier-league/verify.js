const fs=require('fs');const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const m=JSON.parse(fs.readFileSync('../manifest-premier-league.json'));const keys=Object.keys(m);
const must=keys.filter(k=>m[k].source!=='league'||m[k].size!=='500x500');
const rand=keys.filter(k=>!must.includes(k)).sort(()=>Math.random()-.5).slice(0,15);
(async()=>{let ok=0,n=0;for(const k of [...must,...rand]){const u=m[k].url;
 const a=await fetch(u,{headers:{'User-Agent':UA}});const b=Buffer.from(await a.arrayBuffer());
 const r2=await fetch(u,{headers:{'User-Agent':UA,Referer:'http://localhost:5173/'}});await r2.arrayBuffer();
 const r3=await fetch(u,{method:'HEAD'});
 const dim=b.slice(1,4).toString()==='PNG'?`${b.readUInt32BE(16)}x${b.readUInt32BE(20)}`:'?';
 const good=a.status===200&&/^image\//.test(a.headers.get('content-type'))&&r2.status===200&&r3.status===200;n++;if(good)ok++;
 console.log(good?'OK ':'BAD',a.status,a.headers.get('content-type'),dim,'refLocal',r2.status,'noUA',r3.status,k);await new Promise(r=>setTimeout(r,150))}
 console.log(ok+'/'+n)})();
