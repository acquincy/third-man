// node jfind.js file regex : find smallest JSON objects (from __NEXT_DATA__ or self.__next_f) whose string values match regex; print their compact JSON (truncated)
const h=require('fs').readFileSync(process.argv[2],'utf8');const re=new RegExp(process.argv[3],'i');
const m=h.match(/<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/);
if(!m){console.log('no NEXT_DATA');process.exit();}
const d=JSON.parse(m[1]);const hits=[];
function walk(o,path){if(o&&typeof o==='object'){let direct=false;for(const [k,v] of Object.entries(o)){if(typeof v==='string'&&re.test(v)&&!/\.(png|jpe?g|webp)/i.test(v))direct=true;}
 if(direct&&!Array.isArray(o)){hits.push([path,o]);} for(const [k,v] of Object.entries(o))walk(v,path+'.'+k);}}
walk(d,'');for(const [p,o] of hits.slice(0,+process.argv[4]||6))console.log(p,'\n',JSON.stringify(o).slice(0,+process.argv[5]||1500),'\n');
