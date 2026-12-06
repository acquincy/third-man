const fs=require('fs');
const h=fs.readFileSync(process.argv[2],'utf8');
const m=h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
const d=JSON.parse(m[1]);
fs.writeFileSync(process.argv[3],JSON.stringify(d,null,1));
function walk(o,p,depth){ if(depth>6) return; if(Array.isArray(o)){console.log(p,'[array',o.length,']'); if(o[0]) walk(o[0],p+'[0]',depth+1); return;} if(o&&typeof o==='object'){for(const k of Object.keys(o)) walk(o[k],p+'.'+k,depth+1);} }
walk(d.props.pageProps,'pp',0);
