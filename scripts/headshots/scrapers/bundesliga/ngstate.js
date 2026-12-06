const fs=require('fs');const h=fs.readFileSync(process.argv[2],'utf8');
const m=h.match(/<script id="ng-state" type="application\/json">([\s\S]*?)<\/script>/);
const j=JSON.parse(m[1]);fs.writeFileSync(process.argv[3],JSON.stringify(j,null,1));
console.log(Object.keys(j).map(k=>k.slice(0,150)));
