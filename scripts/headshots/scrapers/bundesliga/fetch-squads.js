// Fetch bundesliga.com squad pages, extract players from Angular ng-state transfer JSON.
const fs=require('fs');const path=require('path');
const OUT=path.resolve(__dirname,'..','raw-bundesliga');
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const clubs={'1-fc-koeln':'Köln','1-fc-union-berlin':'Union Berlin','1-fsv-mainz-05':'Mainz 05','bayer-04-leverkusen':'Leverkusen','borussia-dortmund':'Dortmund','borussia-moenchengladbach':'Gladbach','eintracht-frankfurt':'Frankfurt','fc-augsburg':'Augsburg','fc-bayern-muenchen':'Bayern Munich','fc-schalke-04':'Schalke 04','hamburger-sv':'Hamburger SV','rb-leipzig':'RB Leipzig','sc-paderborn-07':'Paderborn 07','sport-club-freiburg':'Freiburg','sv-elversberg':'Elversberg','sv-werder-bremen':'Werder Bremen','tsg-hoffenheim':'Hoffenheim','vfb-stuttgart':'Stuttgart'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const all=[];
  for(const [slug,squad] of Object.entries(clubs)){
    const f=path.join(OUT,'squad-'+slug+'.html');
    let h;
    if(fs.existsSync(f)) h=fs.readFileSync(f,'utf8');
    else{const r=await fetch(`https://www.bundesliga.com/en/bundesliga/clubs/${slug}/squad`,{headers:{'User-Agent':UA,'Accept-Language':'en'}});h=await r.text();fs.writeFileSync(f,h);console.log(slug,r.status,h.length);await sleep(700);}
    const m=h.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
    const j=JSON.parse(m[1]);
    let found=0;
    for(const v of Object.values(j)){
      const b=v&&v.b;if(!b||!b.players||typeof b.players!=='object'||Array.isArray(b.players))continue;
      const s=JSON.stringify(b);
      for(const [grp,arr] of Object.entries(b.players)){
        if(!Array.isArray(arr))continue;
        for(const p of arr){
          const circ=p.playerImages&&p.playerImages.FACE_CIRCLE;
          const clubId=circ?(circ.match(/dfl-clu-[0-9a-z]+/)||[])[0]:null;
          all.push({squad,clubSlug:slug,id:p.id,group:grp,shirt:p.shirtNumber,name:p.name,nat:p.nationality&&p.nationality.firstNationalityCode,images:p.playerImages,clubIdFromImg:clubId});found++;
        }
      }
    }
    console.log(squad,'players',found);
  }
  // dedupe by id+squad
  const seen=new Set();const ded=all.filter(p=>{const k=p.id+'|'+p.squad;if(seen.has(k))return false;seen.add(k);return true});
  fs.writeFileSync(path.join(OUT,'league-players.json'),JSON.stringify(ded,null,1));
  console.log('total',ded.length);
})();
