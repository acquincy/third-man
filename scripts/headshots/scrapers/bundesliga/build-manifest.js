// Build manifest-bundesliga.json + missing-bundesliga.json from resolved league picks plus manual extras.
const fs=require('fs');const path=require('path');
const ROOT=path.resolve(__dirname,'..');
const inp=JSON.parse(fs.readFileSync(path.join(ROOT,'players-bundesliga.json'),'utf8'));
const res=JSON.parse(fs.readFileSync(path.join(ROOT,'raw-bundesliga','resolved-league.json'),'utf8'));
const man={};
for(const p of res.picks){ if(p.head.status===200&&/^image\//.test(p.head.type)) man[p.key]={url:p.url,source:'league',matchedName:p.full===p.matchedName?p.matchedName:`${p.matchedName} (${p.full})`}; }
// Players absent from bundesliga.com squad lists but with a league player page (slug lookup) whose
// current-season (DFL-SEA-0001KA) portrait for the FBref club exists; birth year verified on the player page.
const extras={
 'conrad-harder--rb-leipzig':{url:'https://assets.bundesliga.com/player/dfl-obj-j01u8l-dfl-clu-000017-dfl-sea-0001ka.png',source:'league',matchedName:'Conrad Harder (Conrad Harder Weibel Schandorf)'},
 'arthur-vermeeren--rb-leipzig':{url:'https://assets.bundesliga.com/player/dfl-obj-j01tlq-dfl-clu-000017-dfl-sea-0001ka.png',source:'league',matchedName:'Arthur Vermeeren (Arthur Denis Vermeeren)'},
 'patrice-covic--werder-bremen':{url:'https://assets.bundesliga.com/player/dfl-obj-j01tkc-dfl-clu-00000e-dfl-sea-0001ka.png',source:'league',matchedName:'Patrice Čović'},
 'chema--stuttgart':{url:'https://assets.bundesliga.com/player/dfl-obj-j024fd-dfl-clu-00000d-dfl-sea-0001ka.png',source:'league',matchedName:'Chema (José María Andrés Baixauli)'},
 // No league portrait (404 for all variants); club site behind bot challenge -> Transfermarkt fallback (300x390 JPEG, not cut-out).
 'muhammed-batuhan-zor--hoffenheim':{url:'https://img.a.transfermarkt.technology/portrait/big/924089-1793033346.jpg',source:'fallback',matchedName:'Yasin Zor (Transfermarkt 924089, TSG Hoffenheim II, age 21)'},
 'jykese-fields--hoffenheim':{url:'https://img.a.transfermarkt.technology/portrait/big/1099437-1793042251.jpg',source:'fallback',matchedName:'Jykese Fields (Transfermarkt 1099437, TSG Hoffenheim II, age 19)'},
};
const keys=new Set(inp.map(p=>p.key));
for(const [k,v] of Object.entries(extras)){ if(!keys.has(k))throw new Error('bad key '+k); man[k]=v; }
const missing=inp.map(p=>p.key).filter(k=>!man[k]);
const ordered={};for(const p of inp)if(man[p.key])ordered[p.key]=man[p.key];
fs.writeFileSync(path.join(ROOT,'manifest-bundesliga.json'),JSON.stringify(ordered,null,2));
fs.writeFileSync(path.join(ROOT,'missing-bundesliga.json'),JSON.stringify(missing,null,2));
const by={};Object.values(ordered).forEach(v=>by[v.source]=(by[v.source]||0)+1);
console.log('total',inp.length,'mapped',Object.keys(ordered).length,by,'missing',missing);
