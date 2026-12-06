// usage: node pngdim.js url [url...]  -> prints dims, color type (6 = RGBA)
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{for(const u of process.argv.slice(2)){const r=await fetch(u,{headers:{'User-Agent':UA}});const b=Buffer.from(await r.arrayBuffer());
let info='';if(b.slice(1,4).toString()==='PNG'){info=`${b.readUInt32BE(16)}x${b.readUInt32BE(20)} ct=${b[25]}`}else info='nonpng '+b.slice(0,12).toString('hex');
console.log(r.status,r.headers.get('content-type'),b.length,info,u)}})();
