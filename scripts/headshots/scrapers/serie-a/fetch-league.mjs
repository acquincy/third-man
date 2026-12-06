import fs from 'fs';
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const teams=process.argv.slice(2);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
for(const t of teams){
  const f=`raw-serie-a/squad-${t}.html`;
  if(fs.existsSync(f)) continue;
  const r=await fetch(`https://www.legaseriea.it/team/${t}/squad`,{headers:{'User-Agent':UA,'Accept':'text/html','Accept-Language':'it-IT,it;q=0.9,en;q=0.8'}});
  const txt=await r.text();
  console.log(t,r.status,txt.length);
  fs.writeFileSync(f,txt);
  await sleep(800);
}
