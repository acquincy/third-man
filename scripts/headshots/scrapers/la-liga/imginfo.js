// usage: node imginfo.js url [referer]  -> status, type, dims, png colortype
const UA='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
(async()=>{for(const u0 of process.argv.slice(2)){const u=encodeURI(decodeURI(u0));const r=await fetch(u,{headers:{'User-Agent':UA}});const b=Buffer.from(await r.arrayBuffer());let dims='';
if(b[0]===0x89&&b[1]===0x50)dims=`png ${b.readUInt32BE(16)}x${b.readUInt32BE(20)} ct${b[25]}`;
else if(b.slice(0,4).toString()==='RIFF'){const c=b.slice(12,16).toString();if(c==='VP8X')dims=`webp ${1+b.readUIntLE(24,3)}x${1+b.readUIntLE(27,3)} alpha${(b[20]>>4)&1}`;else if(c==='VP8L'){const v=b.readUInt32LE(21);dims=`webpL ${(v&0x3FFF)+1}x${((v>>14)&0x3FFF)+1}`}else if(c==='VP8 ')dims=`webp ${b.readUInt16LE(26)&0x3fff}x${b.readUInt16LE(28)&0x3fff}`;}
else if(b[0]===0xFF&&b[1]===0xD8){let i=2;while(i<b.length){if(b[i]!==0xFF)break;const mk=b[i+1];const len=b.readUInt16BE(i+2);if(mk>=0xC0&&mk<=0xC3){dims=`jpg ${b.readUInt16BE(i+7)}x${b.readUInt16BE(i+5)}`;break;}i+=2+len;}}
console.log(r.status,r.headers.get('content-type'),b.length,dims,u);}})();
